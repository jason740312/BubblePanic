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
});
