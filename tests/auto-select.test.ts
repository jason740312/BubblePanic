import { afterEach, describe, expect, it } from 'vitest';
import { GameSession, type Mode, type Status } from '../src/game';

const settings = {level: 1, pool: 'all' as const, input: 'choice' as const};
const sessions: GameSession[] = [];
const emptyGame = (mode: Mode = 'challenge') => {
  const game = new GameSession(mode, settings, 42);
  game.physics.clear(); game.bubbles.clear();
  sessions.push(game);
  return game;
};
const add = (game: GameSession, x = 400, y = 200) => {
  expect(game.spawn(x, y)).toBe(true);
  return [...game.bubbles.values()].at(-1)!;
};
const advanceFrames = (game: GameSession, frames: number) => {
  for (let frame = 0; frame < frames; frame++) game.advance(1 / 60);
};
afterEach(() => {for (const game of sessions.splice(0)) game.destroy();});

describe('automatic selection of the last playable bubble', () => {
  it('selects the remaining falling ball after an answer without answering it or changing the score', () => {
    const game = emptyGame();
    const first = add(game, 180, 200), last = add(game, 620, 200);
    game.select(first.id);
    expect(game.answer(first.question.answer)?.correct).toBe(true);
    expect(game.selectedId).toBeNull();

    game.advance(1 / 60);

    expect(game.selectedId).toBe(last.id);
    expect(game.physics.getBubble(last.id)!.supported).toBe(false);
    expect(game.bubbles.size).toBe(1);
    expect(game.score).toBe(10);
    expect(game.records).toHaveLength(1);
  });

  it.each([0, 2])('does not choose when the board has %i balls', count => {
    const game = emptyGame();
    for (let index = 0; index < count; index++) add(game, 180 + index * 400);
    game.advance(1 / 60);
    expect(game.selectedId).toBeNull();
    expect(game.bubbles.size).toBe(count);
  });

  it('waits for a ball outside the canvas to expose a clickable part as it falls in', () => {
    const game = emptyGame(), ball = add(game, 400, -200);
    game.advance(.05);
    expect(game.selectedId).toBeNull();
    expect(game.physics.isPickable(ball.id)).toBe(false);
    expect(game.physics.pick(400, -190)).toBeNull();

    for (let frame = 0; frame < 120 && game.selectedId === null; frame++) game.advance(1 / 120);

    const body = game.physics.getBubble(ball.id)!;
    expect(game.selectedId).toBe(ball.id);
    expect(body.y).toBeLessThan(0);
    expect(body.y + body.radius).toBeGreaterThan(0);
    expect(game.physics.pick(body.x, (body.y + body.radius) / 2)).toBe(ball.id);
  });

  it.each([[-61, false], [-60, false], [-59, true]] as const)(
    'requires a visible area at y=%i, rather than mere contact with the canvas edge', (y, expected) => {
      const game = emptyGame(), ball = add(game, 400, y);
      // Less than one physics step isolates the geometry from movement into view.
      game.advance(1 / 240);
      expect(game.physics.isPickable(ball.id)).toBe(expected);
      expect(game.selectedId).toBe(expected ? ball.id : null);
    },
  );

  it('leaves a paused lone ball untouched and selects it after resuming', () => {
    const game = emptyGame(), ball = add(game);
    game.pause();
    const before = game.physics.getBubbles();
    advanceFrames(game, 120);
    expect(game.selectedId).toBeNull();
    expect(game.physics.getBubbles()).toEqual(before);

    game.resume(); game.advance(1 / 60);
    expect(game.selectedId).toBe(ball.id);
  });

  it.each(['won', 'lost', 'finished'] as const)('does not select after the session is %s', (status: Status) => {
    const game = emptyGame(); add(game);
    game.status = status;
    const before = game.physics.getBubbles();
    advanceFrames(game, 60);
    expect(game.selectedId).toBeNull();
    expect(game.physics.getBubbles()).toEqual(before);
  });

  it('selects before a due practice refill and freezes the scene while the child thinks', () => {
    const game = emptyGame('practice');
    const first = add(game, 180), last = add(game, 620);
    game.select(first.id); game.answer(first.question.answer);
    expect(game.spawnStatus.spawnRemaining).toBe(0);
    const before = game.physics.getBubbles(), elapsed = game.elapsed;

    game.advance(.1); advanceFrames(game, 180);

    expect(game.selectedId).toBe(last.id);
    expect(game.bubbles.size).toBe(1);
    expect(game.motionActive).toBe(false);
    expect(game.physics.getBubbles()).toEqual(before);
    expect(game.elapsed).toBe(elapsed);
    expect(game.spawnStatus.spawnState).toBe('thinking');

    game.answer(last.question.answer);
    expect(game.bubbles.size).toBe(0);
    game.advance(1 / 60);
    expect(game.bubbles.size).toBe(1);
    expect(game.selected).toBeDefined();
    expect(game.selectedId).not.toBe(last.id);
  });

  it('preserves hints and accumulated answer time across repeated updates and a wrong-answer retry', () => {
    const game = emptyGame('practice'), ball = add(game);
    game.advance(1 / 60);
    expect(game.selectedId).toBe(ball.id);
    expect(game.hint()).toBe(ball.question.hint);

    advanceFrames(game, 120);
    const wrong = game.answer(-1)!;
    expect(wrong.record.hintUsed).toBe(true);
    expect(wrong.record.firstAttempt).toBe(true);
    expect(wrong.record.responseMs).toBeGreaterThanOrEqual(2000);
    expect(game.selectedId).toBe(ball.id);

    advanceFrames(game, 60);
    const correct = game.answer(ball.question.answer)!;
    expect(correct.correct).toBe(true);
    expect(correct.record.hintUsed).toBe(true);
    expect(correct.record.firstAttempt).toBe(false);
    expect(correct.record.responseMs).toBeGreaterThanOrEqual(990);
    expect(game.correct).toBe(1);
    expect(game.incorrect).toBe(1);
  });
});
