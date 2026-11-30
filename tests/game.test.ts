import { describe, expect, it } from 'vitest';
import { GameSession, WORLD } from '../src/game';
import { makeQuestion, seededRandom } from '../src/questions';

const settings = {level: 1, pool: 'all' as const, input: 'choice' as const};
const advance = (g: GameSession, seconds: number) => {for (let i = 0; i < Math.ceil(seconds * 60); i++) g.advance(1 / 60);};
describe('question engine', () => {
  it('generates unique valid options including exactly one correct answer across 2000 questions', () => {
    const rng = seededRandom(12), seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const q = makeQuestion('all', rng); seen.add(q.id);
      expect(q.answer).toBe(q.a * q.b); expect(new Set(q.options).size).toBe(4);
      expect(q.options.filter(n => n === q.answer)).toHaveLength(1);
      expect(q.options.every(n => Number.isInteger(n) && n > 0)).toBe(true);
    }
    expect(seen.size).toBe(81);
  });
  it('restricts starter questions to 2 and 5 and reproduces a seed', () => {
    const r = seededRandom(7), s = seededRandom(7);
    for (let i = 0; i < 100; i++) { const q = makeQuestion('starter', r); expect([2, 5]).toContain(q.a); expect(q).toEqual(makeQuestion('starter', s)); }
  });
});
describe('game session', () => {
  it('introduces starter balls sooner and faster while preserving safe spawn geometry', () => {
    const g = new GameSession('challenge', settings, 22);
    expect(g.physics.getBubbles().every(b => b.vy > 100)).toBe(true);
    advance(g, 4.7); expect(g.bubbles.size).toBe(3);
    advance(g, .2); expect(g.bubbles.size).toBe(4);
    expect(g.spawnStatus.spawnProgress).toBeLessThan(.03);
    expect(g.physics.diagnostics().maxPenetration).toBeLessThan(.001);
    g.destroy();
  });
  it('only reports motion during actual play or practice growth feedback', () => {
    const g = new GameSession('practice', settings, 23);
    expect(g.motionActive).toBe(true);
    g.select([...g.bubbles.keys()][0]); expect(g.motionActive).toBe(false);
    g.answer(-1); expect(g.motionActive).toBe(true);
    g.pause(); expect(g.motionActive).toBe(false);
    g.resume(); expect(g.motionActive).toBe(true);
    advance(g, .8); expect(g.motionActive).toBe(false);
    g.answer(g.selected!.question.answer); expect(g.motionActive).toBe(true);
    g.finish(); expect(g.motionActive).toBe(false); g.destroy();
  });
  it('reports the next-ball timer and freezes it during pause or practice thinking', () => {
    const g = new GameSession('challenge', settings, 1); advance(g, 1);
    expect(g.spawnStatus.spawnRemaining).toBeCloseTo(g.config.interval - 1, 1);
    const before = g.spawnStatus; g.pause(); advance(g, 2); expect(g.spawnStatus).toEqual(before); g.destroy();
    const p = new GameSession('practice', settings, 2); p.select([...p.bubbles.keys()][0]);
    const remaining = p.spawnStatus.spawnRemaining; advance(p, 10);
    expect(p.spawnStatus.spawnState).toBe('thinking'); expect(p.spawnStatus.spawnRemaining).toBe(remaining); p.destroy();
  });
  it('removes the selected ID, scores once and rejects duplicate answers', () => {
    const g = new GameSession('challenge', settings, 11); const b = [...g.bubbles.values()][0];
    g.select(b.id); expect(g.answer(b.question.answer)?.correct).toBe(true);
    expect(g.bubbles.has(b.id)).toBe(false); expect(g.physics.getBubble(b.id)).toBeUndefined();
    expect(g.answer(b.question.answer)).toBeNull(); expect(g.score).toBe(10); expect(g.records).toHaveLength(1); g.destroy();
  });
  it('grows on wrong answer, preserves selected question and records retries separately', () => {
    const g = new GameSession('challenge', settings, 12); const b = [...g.bubbles.values()][0]; g.select(b.id);
    expect(g.answer(-1)?.correct).toBe(false); advance(g, .7);
    expect(g.physics.getBubble(b.id)!.radius).toBeGreaterThan(WORLD.radius);
    expect(g.selected?.id).toBe(b.id); expect(g.answer(b.question.answer)?.correct).toBe(true);
    expect(g.records.map(r => r.firstAttempt)).toEqual([true, false]); expect(g.incorrect).toBe(1); g.destroy();
  });
  it('pauses all timers and physics, without backfilling elapsed background time', () => {
    const g = new GameSession('challenge', settings, 13); advance(g, 1); g.pause();
    const before = g.physics.getBubbles(), elapsed = g.elapsed; advance(g, 20);
    expect(g.elapsed).toBe(elapsed); expect(g.physics.getBubbles()).toEqual(before);
    g.resume(); g.advance(1 / 60); expect(g.elapsed - elapsed).toBeLessThan(.02); g.destroy();
  });
  it('freezes pressure in practice while thinking and never ends at 60 seconds', () => {
    const g = new GameSession('practice', settings, 14); advance(g, 2); g.select([...g.bubbles.keys()][0]);
    const before = g.physics.getBubbles(), elapsed = g.elapsed; advance(g, 65);
    expect(g.status).toBe('playing'); expect(g.elapsed).toBe(elapsed); expect(g.physics.getBubbles()).toEqual(before); g.destroy();
  });
  it('wins a 60-second challenge when balls are cleared and freezes after result', () => {
    const g = new GameSession('challenge', settings, 15);
    for (let i = 0; i < 3700 && g.status === 'playing'; i++) {for (const b of g.bubbles.values()) {g.select(b.id); g.answer(b.question.answer);} g.advance(1 / 60);}
    expect(g.status).toBe('won'); const elapsed = g.elapsed, records = g.records.length;
    advance(g, 10); expect(g.elapsed).toBe(elapsed); expect(g.answer(1)).toBeNull(); expect(g.records).toHaveLength(records); g.destroy();
  });
  it('grows timed bubbles without an answer and obeys the configured maximum', () => {
    const g = new GameSession('challenge', settings, 16); const b = [...g.bubbles.values()][0]; b.special = true; b.growAt = .1;
    advance(g, 1); expect(g.physics.getBubble(b.id)!.radius).toBeGreaterThan(WORLD.radius);
    g.select(b.id); for (let i = 0; i < 20; i++) g.answer(-1); advance(g, 2);
    expect(g.physics.getBubble(b.id)!.radius).toBeLessThanOrEqual(WORLD.maxRadius); g.destroy();
  });
  it('recognizes a supported pile above the danger line but ignores free falling newborns', () => {
    const g = new GameSession('challenge', settings, 17); g.physics.clear(); g.bubbles.clear();
    for (let i = 0; i < 6; i++) {expect(g.spawn(400, WORLD.height - WORLD.radius - i * (WORLD.radius * 2 + .05))).toBe(true);}
    advance(g, .4); expect(g.status).toBe('playing');
    advance(g, 4); expect(g.status).toBe('lost'); g.destroy();
  });
  it('saves hint use without equating speed with correctness', () => {
    const g = new GameSession('practice', settings, 18), b = [...g.bubbles.values()][0];
    g.select(b.id); expect(g.hint()).toBe(b.question.hint); advance(g, 4); g.answer(b.question.answer);
    expect(g.records[0].hintUsed).toBe(true); expect(g.records[0].responseMs).toBeGreaterThan(3900); expect(g.score).toBe(10); g.destroy();
  });
  it('resets the danger clock after removing an unsafe pile', () => {
    const g = new GameSession('challenge', settings, 19); g.physics.clear(); g.bubbles.clear();
    for (let i=0;i<6;i++) g.spawn(400,WORLD.height-WORLD.radius-i*(WORLD.radius*2+.05));
    advance(g,3); expect(g.danger).toBeGreaterThan(2); expect(g.status).toBe('playing');
    g.physics.clear();g.bubbles.clear(); advance(g,.1); expect(g.danger).toBe(0);
    for (let i=0;i<6;i++) g.spawn(400,WORLD.height-WORLD.radius-i*(WORLD.radius*2+.05));
    advance(g,2); expect(g.status).toBe('playing'); expect(g.danger).toBeLessThan(2); g.destroy();
  });
});
