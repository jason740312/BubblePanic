import { beforeEach, describe, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string,string>());
vi.mock('@capacitor/preferences', () => ({ Preferences: {get: async ({key}: {key: string}) => ({value: memory.get(key) ?? null}), set: async ({key,value}: {key: string;value: string}) => {memory.set(key,value);} }}));
import { ProfileStore, type SavedSession } from '../src/storage';
const settings = {level: 1, pool: 'starter' as const, input: 'choice' as const};
const result = (id: string, score: number, patch: Partial<SavedSession> = {}): SavedSession => ({id, score, correct: score / 10, incorrect: 1, time: '2026-11-30T06:00:00Z', status: 'won', mode: 'challenge', name: '小高手', settings, ...patch});
beforeEach(() => memory.clear());
describe('local records and leaderboard', () => {
  it('keeps top ten per exact game configuration and excludes practice/abandoned sessions', async () => {
    const s = new ProfileStore();
    for (let n = 1; n <= 15; n++) await s.result(result(String(n), n * 10));
    await s.result(result('practice', 999, {mode: 'practice'}));
    await s.result(result('unfinished', 999, {status: 'finished'}));
    await s.result(result('other', 999, {settings: {...settings, level: 2}}));
    expect(s.leaders(settings)).toHaveLength(10);
    expect(s.leaders(settings).map(r => r.score)).toEqual([150,140,130,120,110,100,90,80,70,60]);
    expect(s.leaders({...settings, level: 2})[0].score).toBe(999);
  });
  it('survives a reload and deduplicates a result ID', async () => {
    const s = new ProfileStore(); await s.result(result('one', 20)); await s.result(result('one', 20));
    const loaded = new ProfileStore(); await loaded.load();
    expect(loaded.leaders(settings)).toHaveLength(1); expect(loaded.data.sessions).toHaveLength(1);
  });
  it('preserves first-attempt learning and all queued writes', async () => {
    const s = new ProfileStore();
    await Promise.all([s.record({questionId:'mul:2:5',correct:false,firstAttempt:true,responseMs:5000,hintUsed:false}), s.record({questionId:'mul:2:5',correct:true,firstAttempt:false,responseMs:3000,hintUsed:true})]);
    const loaded = new ProfileStore(); await loaded.load();
    expect(loaded.data.learning['mul:2:5']).toEqual({attempts:2,correct:1,firstAttempts:1,firstCorrect:0,responseMs:8000,hints:1});
  });
  it('migrates existing v1 profiles without a leaderboard', async () => {
    memory.set('bubble-panic.profile.v1',JSON.stringify({version:1,settings,sound:false,learning:{},sessions:[]}));
    const s = new ProfileStore(); await s.load(); expect(s.leaders(settings)).toEqual([]); expect(s.data.sound).toBe(false);
  });
  it('recovers from invalid saved JSON', async () => {memory.set('bubble-panic.profile.v1','{'); const s = new ProfileStore(); await s.load(); expect(s.data.settings.level).toBe(1);});
  it('sanitizes malformed nested records and fractional levels', async () => {
    memory.set('bubble-panic.profile.v1',JSON.stringify({version:1,settings:{...settings,level:2.5},learning:{'mul:2:5':null,'mul:3:2':{attempts:2,correct:999}},sessions:[null,{},'bad'],leaderboard:[null,{mode:'challenge',status:'won'}]}));
    const s = new ProfileStore(); await s.load(); expect(s.data.settings.level).toBe(2);
    expect(s.data.learning['mul:2:5']).toBeUndefined(); expect(s.data.learning['mul:3:2'].correct).toBe(2);
    expect(s.data.sessions).toEqual([]); expect(s.leaders(settings)).toEqual([]);
  });

  it('separates endless boards by question pool and input while ignoring timed difficulty', async () => {
    const s = new ProfileStore();
    await s.result(result('timed', 900));
    await s.result(result('endless-level-one', 100, {mode:'endless', status:'lost', correct:10}));
    await s.result(result('endless-level-five', 110, {mode:'endless', status:'lost', correct:11, settings:{...settings,level:5}}));
    await s.result(result('endless-all', 200, {mode:'endless', status:'lost', settings:{...settings,pool:'all'}}));
    await s.result(result('endless-number', 300, {mode:'endless', status:'lost', settings:{...settings,input:'number'}}));

    expect(s.leaders(settings).map(r => r.id)).toEqual(['timed']);
    expect(s.leaders(settings, 'endless').map(r => r.id)).toEqual(['endless-level-five','endless-level-one']);
    expect(s.leaders({...settings,level:5}, 'endless')).toEqual(s.leaders(settings, 'endless'));
    expect(s.leaders({...settings,pool:'all'}, 'endless').map(r => r.id)).toEqual(['endless-all']);
    expect(s.leaders({...settings,input:'number'}, 'endless').map(r => r.id)).toEqual(['endless-number']);
    expect(s.leaders(settings, 'endless').every(r => r.settings?.level === 1)).toBe(true);
  });

  it('ranks actual endless answers before bonus points and uses score, mistakes and time for ties', async () => {
    const s = new ProfileStore();
    const endless = {mode:'endless' as const, status:'lost'};
    await s.result(result('gold', 900, {...endless,correct:19,level:999}));
    await s.result(result('level-up', 200, {...endless,correct:20}));
    await s.result(result('more-answers', 210, {...endless,correct:21}));
    await s.result(result('bonus', 230, {...endless,correct:21,incorrect:3}));
    await s.result(result('fewer-mistakes', 230, {...endless,correct:21,incorrect:1,time:'2026-11-30T08:00:00Z'}));
    await s.result(result('earlier', 230, {...endless,correct:21,incorrect:1,time:'2026-11-30T07:00:00Z'}));

    expect(s.leaders(settings, 'endless').map(r => r.id)).toEqual(['earlier','fewer-mistakes','bonus','more-answers','level-up','gold']);
    expect(s.leaders(settings, 'endless').find(r => r.id === 'gold')?.level).toBe(2);
    expect(s.leaders(settings, 'endless')[0].level).toBe(3);
  });

  it('ranks an explicit endless completion but excludes abandonment and impossible wins', async () => {
    const s = new ProfileStore();
    await s.result(result('done', 100, {mode:'endless',status:'finished',completed:true,elapsed:63.9}));
    await s.result(result('lost', 90, {mode:'endless',status:'lost'}));
    await s.result(result('abandoned', 999, {mode:'endless',status:'finished'}));
    await s.result(result('abandoned-false', 999, {mode:'endless',status:'finished',completed:false}));
    await s.result(result('won', 999, {mode:'endless',status:'won',completed:true}));
    const loaded = new ProfileStore(); await loaded.load();

    expect(loaded.leaders(settings, 'endless').map(r => r.id)).toEqual(['done','lost']);
    expect(loaded.leaders(settings, 'endless')[0]).toMatchObject({completed:true,elapsed:63,level:2});
    expect(loaded.data.sessions).toHaveLength(5);
    expect(loaded.data.learning).toEqual({});
  });

  it('keeps a separate top ten endless board and deduplicates ranked IDs beyond recent history', async () => {
    const s = new ProfileStore();
    await s.result(result('timed', 500));
    for (let n = 1; n <= 15; n++) await s.result(result(`endless-${n}`, n * 10, {mode:'endless',status:'lost'}));
    for (let n = 0; n < 35; n++) await s.result(result(`practice-${n}`, 0, {mode:'practice',status:'finished'}));
    await s.result(result('endless-15', 9999, {mode:'endless',status:'lost',correct:999}));
    const loaded = new ProfileStore(); await loaded.load();

    expect(loaded.leaders(settings).map(r => r.id)).toEqual(['timed']);
    expect(loaded.leaders(settings, 'endless').map(r => r.correct)).toEqual([15,14,13,12,11,10,9,8,7,6]);
    expect(loaded.leaders(settings, 'endless')[0].score).toBe(150);
    expect(loaded.data.sessions).toHaveLength(30);
  });

  it('preserves all twenty legacy boards and learning while adding four endless boards', async () => {
    const oldBoards: SavedSession[] = [];
    for (const pool of ['starter','all'] as const) for (const input of ['choice','number'] as const) {
      for (let level = 1; level <= 5; level++) for (let place = 1; place <= 10; place++) {
        oldBoards.push(result(`old-${pool}-${input}-${level}-${place}`, place * 10, {settings:{level,pool,input}}));
      }
    }
    const learning = {'mul:2:5':{attempts:3,correct:2,firstAttempts:2,firstCorrect:1,responseMs:12000,hints:1}};
    memory.set('bubble-panic.profile.v1', JSON.stringify({version:1,settings,sound:false,playerName:'原有玩家',learning,sessions:[oldBoards[0]],leaderboard:oldBoards}));
    const s = new ProfileStore(); await s.load();
    for (const pool of ['starter','all'] as const) for (const input of ['choice','number'] as const) {
      for (let place = 1; place <= 10; place++) {
        await s.result(result(`new-${pool}-${input}-${place}`, place * 10, {mode:'endless',status:'lost',settings:{level:5,pool,input}}));
      }
    }
    const loaded = new ProfileStore(); await loaded.load();

    expect(loaded.data.leaderboard).toHaveLength(240);
    expect(loaded.data.learning).toEqual(learning);
    expect(loaded.data.playerName).toBe('原有玩家'); expect(loaded.data.sound).toBe(false);
    for (const pool of ['starter','all'] as const) for (const input of ['choice','number'] as const) {
      expect(loaded.leaders({level:1,pool,input}, 'endless')).toHaveLength(10);
      for (let level = 1; level <= 5; level++) expect(loaded.leaders({level,pool,input})).toHaveLength(10);
    }
  });

  it('normalizes saved endless levels from answers and requires a boolean completion flag', async () => {
    const forged = result('forged', 30, {mode:'endless',status:'lost',correct:3,level:999,elapsed:-10});
    const stringFlag = {...result('string-flag', 100, {mode:'endless',status:'finished'}),completed:'true'};
    memory.set('bubble-panic.profile.v1',JSON.stringify({version:1,settings,learning:{},sessions:[forged,stringFlag],leaderboard:[forged,forged,stringFlag]}));
    const s = new ProfileStore(); await s.load();

    expect(s.leaders(settings, 'endless')).toHaveLength(1);
    expect(s.leaders(settings, 'endless')[0]).toMatchObject({level:1,correct:3,elapsed:0,completed:false});
    expect(s.data.sessions[1].completed).toBe(false);
  });
});

it('finds saved high scores across settings and recovers completed legacy history without prescribing its settings', async () => {
  const old = result('legacy', 300, {settings: undefined});
  const other = result('other', 200, {settings: {...settings, pool: 'all', input: 'number', level: 4}});
  const current = result('current', 50);
  const endless = result('endless', 100, {mode: 'endless', status: 'lost'});
  const abandoned = result('abandoned', 999, {mode: 'endless', status: 'finished', settings: undefined});
  memory.set('bubble-panic.profile.v1', JSON.stringify({
    version: 1, settings, sessions: [old, other, current, endless, abandoned], leaderboard: [other, endless],
  }));
  const store = new ProfileStore();
  await store.load();
  expect(store.leaders(null).map(s => s.id)).toEqual(['legacy', 'other', 'current']);
  expect(store.leaders(settings).map(s => s.id)).toEqual(['current']);
  expect(store.leaders(null, 'endless').map(s => s.id)).toEqual(['endless']);
  await store.save();
  const reloaded = new ProfileStore();
  await reloaded.load();
  expect(reloaded.leaders(null).map(s => s.id)).toEqual(['legacy', 'other', 'current']);
});
