import {afterEach, describe, expect, it, vi} from 'vitest';
import {GameSession, type Mode} from '../src/game';

const sessions: GameSession[] = [];
function start(mode: Mode = 'endless', seed = 42) {
  const game = new GameSession(mode, {level: 1, pool: 'starter', input: 'choice'}, seed);
  sessions.push(game);
  return game;
}
function step(game: GameSession, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 120); i++) game.advance(1 / 120);
}
afterEach(() => {
  for (const game of sessions.splice(0)) game.destroy();
  vi.restoreAllMocks();
});

describe('early drops', () => {
  it('opens at halfway, emits only the next wave and resets the countdown', () => {
    const game = start();
    step(game, 2 - 1 / 120);
    expect(game.dropEarly()).toBe(false);
    step(game, 1 / 120);
    expect(game.spawnStatus.canDropEarly).toBe(true);
    expect(game.dropEarly()).toBe(true);
    expect(game.spawnStatus.spawnRemaining).toBe(4);
    expect(game.dropEarly()).toBe(false);
    const balls = [...game.bubbles.values()];
    expect(balls).toHaveLength(4);
    expect(balls.map(b => game.bonusSeconds(b))).toEqual([0, 0, 0, 10]);
    expect(game.physics.diagnostics().maxPenetration).toBeLessThan(.001);
    step(game, 4 + 1 / 120);
    expect(game.bubbles.size).toBe(5);
    expect(game.bonusSeconds([...game.bubbles.values()].at(-1)!)).toBe(0);
    game.select(balls[3].id);
    expect(game.answer(balls[3].question.answer)?.doublePoints).toBe(true);
    expect([game.score, game.correct, game.records.length]).toEqual([20, 1, 1]);
  });

  it('starts each timer at pickability and expires after ten unpaused seconds', () => {
    const game = start();
    step(game, 2);
    const pickable = vi.spyOn(game.physics, 'isPickable').mockReturnValue(false);
    expect(game.dropEarly()).toBe(true);
    const ball = [...game.bubbles.values()].at(-1)!;
    step(game, .8);
    expect(game.bonusSeconds(ball)).toBe(0);
    pickable.mockRestore();
    step(game, 1 / 120);
    expect(game.bonusSeconds(ball)).toBeCloseTo(10);
    game.pause();
    step(game, 12);
    expect(game.bonusSeconds(ball)).toBeCloseTo(10);
    game.resume();
    step(game, 10);
    expect(game.bonusSeconds(ball)).toBeCloseTo(0, 8);
    game.select(ball.id);
    expect(game.answer(ball.question.answer)?.doublePoints).toBeUndefined();
    expect(game.score).toBe(10);
  });

  it('does not spend the next wave when paused, frozen or blocked', () => {
    const game = start();
    step(game, 2);
    game.pause();
    expect(game.dropEarly()).toBe(false);
    game.resume();
    game.freezeRemaining = 1;
    expect(game.dropEarly()).toBe(false);
    game.freezeRemaining = 0;
    const position = vi.spyOn(game.physics, 'findSpawnPosition').mockReturnValue(null);
    expect(game.spawnStatus.canDropEarly).toBe(false);
    expect(game.dropEarly()).toBe(false);
    expect(game.spawnStatus.spawnRemaining).toBeCloseTo(2);
    position.mockRestore();
    expect(game.dropEarly()).toBe(true);
  });

  it('keeps the second ball in the early wave and only marks ordinary balls', () => {
    const game = start();
    game.correct = 90;
    // Make this deterministic without changing the wave scheduler.
    const spawn = game.spawn.bind(game);
    vi.spyOn(game, 'spawn').mockImplementation(() =>
      spawn(undefined, undefined, game.bubbles.size === 3 ? 'gold' : 'normal'));
    step(game, 1.625);
    expect(game.dropEarly()).toBe(true);
    expect(game.spawnStatus.spawnCount).toBe(1);
    expect(game.dropEarly()).toBe(false);
    const gold = [...game.bubbles.values()].at(-1)!;
    expect(gold.kind).toBe('gold');
    expect(game.bonusSeconds(gold)).toBe(0);
    step(game, .31);
    const normal = [...game.bubbles.values()].at(-1)!;
    expect(normal.id).not.toBe(gold.id);
    expect(game.bonusSeconds(normal)).toBeGreaterThan(9.9);
    game.select(gold.id);
    expect(game.answer(gold.question.answer)?.doublePoints).toBeUndefined();
    expect(game.score).toBe(30);
  });

  it.each(['challenge', 'practice'] as const)('stays unavailable in %s', mode => {
    const game = start(mode);
    step(game, 3);
    expect(game.spawnStatus.canDropEarly).toBe(false);
    expect(game.dropEarly()).toBe(false);
  });
});
