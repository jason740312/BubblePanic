import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, WORLD, type Bubble, type Mode } from '../src/game';
import type { BubbleKind } from '../src/endless';

const sessions: GameSession[] = [];
function empty(mode: Mode = 'endless', level = 10) {
  const game = new GameSession(mode, {level: 1, pool: 'starter', input: 'choice'}, 742);
  game.physics.clear(); game.bubbles.clear(); game.correct = (level - 1) * 10;
  sessions.push(game); return game;
}
function add(game: GameSession, kind: BubbleKind = 'normal', x = 400, y = 300) {
  expect(game.spawn(x, y, kind)).toBe(true);
  return [...game.bubbles.values()].at(-1)!;
}
function wrong(game: GameSession, bubble: Bubble, times = 1) {
  expect(game.select(bubble.id)).toBe(true);
  for (let attempt = 0; attempt < times; attempt++) expect(game.answer(-1)?.correct).toBe(false);
}
function advance(game: GameSession, seconds: number) {
  for (let tick = 0; tick < Math.round(seconds * 120); tick++) game.advance(1 / 120);
}
function expectSafeGeometry(game: GameSession) {
  expect(game.physics.getBubbles().map(b => b.id).sort((a,b) => a-b)).toEqual([...game.bubbles.keys()].sort((a,b) => a-b));
  expect(game.physics.diagnostics().maxPenetration).toBeLessThan(.001);
  expect(game.physics.diagnostics().boundsViolation).toBeLessThan(.001);
}
afterEach(() => {for (const game of sessions.splice(0)) game.destroy(); vi.restoreAllMocks();});

describe('third wrong answer in endless level ten and above', () => {
  it.each([['endless',9], ['challenge',10], ['practice',10]] as const)('retains ordinary growth in %s at level %i', (mode, level) => {
    const game = empty(mode, level), bubble = add(game);
    wrong(game, bubble, 3);
    expect(bubble.targetRadius).toBeCloseTo(103.68, 6);
    expect(game.bubbles.has(bubble.id)).toBe(true);
    expect(game.mistakeState()).toBe('none');
    expect(game.consumeSplitBursts()).toEqual([]);
  });

  it('counts mistakes per ball across selections, grows twice, then replaces only that ball with three protected children', () => {
    const game = empty(), mother = add(game), other = add(game, 'normal', 660, 500);
    wrong(game, mother);
    expect(mother.targetRadius).toBeCloseTo(72, 6); expect(game.mistakeState()).toBe('none');
    wrong(game, other); wrong(game, mother);
    expect(mother.targetRadius).toBeCloseTo(86.4, 6); expect(game.mistakeState()).toBe('warning');
    expect(mother.hintUsed).toBe(false);
    const body = game.physics.getBubble(mother.id)!;
    const result = game.answer(-1)!;
    expect(result.removed).toEqual([]); expect(result.effect).toBeUndefined(); expect(result.levelUp).toBeUndefined();
    expect(game.bubbles.has(mother.id)).toBe(false); expect(game.bubbles.has(other.id)).toBe(true);
    expect(game.selectedId).toBeNull(); expect(game.mistakeState()).toBe('none');
    const children = [...game.bubbles.values()].filter(b => b.id !== other.id);
    expect(children).toHaveLength(3);
    for (const child of children) {
      expect(child.kind).toBe('normal'); expect(child.mistakeSplitImmune).toBe(true);
      expect(child.pendingMistakeSplit).toBe(false); expect(child.attempts).toBe(0);
      expect(child.question.answer).toBe(child.question.a * child.question.b);
      expect(game.physics.getBubble(child.id)!.radius).toBe(WORLD.radius);
      expect(game.mistakeState(child)).toBe('protected');
    }
    expect(game.consumeSplitBursts()).toEqual([{id: mother.id, x: body.x, y: body.y}]);
    expect(game.consumeSplitBursts()).toEqual([]);
    expect(game.correct).toBe(90); expect(game.score).toBe(0); expect(game.incorrect).toBe(4);
    expect(game.records.map(record => record.firstAttempt)).toEqual([true,true,false,false]);
    expect(game.records.every(record => !record.correct && !record.hintUsed)).toBe(true);
    expectSafeGeometry(game); advance(game, .4); expectSafeGeometry(game);
  });

  it.each(['freeze','shrink','bomb','gold','grow','fast','split','boss'] as const)('replaces %s without triggering its effect or creating extra learning records', kind => {
    const game = empty(), mother = add(game, kind), neighbour = add(game, 'normal', 660, 500);
    wrong(game, mother, 3);
    expect(game.bubbles.has(mother.id)).toBe(false); expect(game.bubbles.has(neighbour.id)).toBe(true);
    expect(game.bubbles.size).toBe(4); expect(game.freezeRemaining).toBe(0);
    expect(game.score).toBe(0); expect(game.correct).toBe(90); expect(game.incorrect).toBe(3);
    expect(game.records).toHaveLength(3); expect(game.records.every(record => record.questionId === mother.question.id)).toBe(true);
    expect(game.consumeSplitBursts()).toHaveLength(1); expectSafeGeometry(game);
  });

  it('keeps protected children growing to the normal cap without recursively splitting them', () => {
    const game = empty(), mother = add(game); wrong(game, mother, 3);
    const children = [...game.bubbles.values()]; game.consumeSplitBursts();
    wrong(game, children[0], 8);
    expect(children[0].targetRadius).toBe(WORLD.maxRadius);
    expect(game.mistakeState()).toBe('protected'); expect(game.bubbles.size).toBe(3);
    expect(game.consumeSplitBursts()).toEqual([]); expect(game.incorrect).toBe(11);
    advance(game, 2); expectSafeGeometry(game);
    expect(game.answer(children[0].question.answer)?.correct).toBe(true);
    expect(game.correct).toBe(91); expect(game.score).toBe(10); expect(game.records).toHaveLength(12);
  });

  it('leaves timed two-way split children eligible for the three-mistake rule', () => {
    const game = empty(), mother = add(game, 'split'); mother.splitAt = .01;
    advance(game, .02);
    const children = [...game.bubbles.values()]; expect(children).toHaveLength(2);
    expect(children.every(child => !child.mistakeSplitImmune)).toBe(true);
    expect(game.consumeSplitBursts()).toEqual([]);
    game.select(children[1].id); game.answer(children[1].question.answer);
    wrong(game, children[0], 3);
    expect(game.bubbles.has(children[0].id)).toBe(false); expect(game.bubbles.size).toBe(3);
    expect(game.consumeSplitBursts()).toHaveLength(1); expectSafeGeometry(game);
  });
});

describe('deferred three-way splits', () => {
  it('waits for real physical clearance and splits after the neighbouring ball is answered', () => {
    const game = empty(), original = add(game, 'split'); original.splitAt = .01;
    advance(game, .02);
    const [mother, neighbour] = [...game.bubbles.values()];
    wrong(game, mother, 3);
    expect(game.mistakeState()).toBe('pending'); expect(game.bubbles.size).toBe(2);
    expect(game.consumeSplitBursts()).toEqual([]); expectSafeGeometry(game);
    game.select(neighbour.id); game.answer(neighbour.question.answer);
    advance(game, .6);
    expect(game.bubbles.has(mother.id)).toBe(false); expect(game.bubbles.size).toBe(3);
    expect(game.consumeSplitBursts()).toHaveLength(1); expectSafeGeometry(game);
    expect(game.correct).toBe(91); expect(game.score).toBe(10); expect(game.records).toHaveLength(4);
  });

  it('retains the mother, retries at half-second intervals, and freezes the retry clock on pause', () => {
    const game = empty(), mother = add(game);
    const split = vi.spyOn(game.physics, 'splitBubbleInto').mockReturnValue(false);
    wrong(game, mother, 3);
    expect(game.mistakeState()).toBe('pending'); expect(game.bubbles.size).toBe(1);
    expect(mother.mistakeSplitRetryAt).toBe(.5); expect(game.consumeSplitBursts()).toEqual([]);
    wrong(game, mother, 2);
    expect(mother.targetRadius).toBeCloseTo(86.4, 6); expect(split).toHaveBeenCalledTimes(1);
    advance(game, .49); expect(split).toHaveBeenCalledTimes(1);
    const before = game.elapsed, body = game.physics.getBubble(mother.id);
    game.pause(); advance(game, 5);
    expect(game.elapsed).toBe(before); expect(game.physics.getBubble(mother.id)).toEqual(body);
    expect(split).toHaveBeenCalledTimes(1); game.resume();
    advance(game, .02); expect(split).toHaveBeenCalledTimes(2);
    split.mockRestore(); advance(game, .51);
    expect(game.bubbles.has(mother.id)).toBe(false); expect(game.bubbles.size).toBe(3);
    expect(game.consumeSplitBursts()).toHaveLength(1); expect(game.consumeSplitBursts()).toEqual([]);
    expect(game.records).toHaveLength(5); expectSafeGeometry(game);
  });

  it.each(['grow','split'] as const)('suspends the %s timer while pending, while ice only pauses new spawns', kind => {
    const game = empty(), mother = add(game, kind);
    mother.growAt = .01; mother.splitAt = .01;
    const triple = vi.spyOn(game.physics, 'splitBubbleInto').mockReturnValue(false);
    const pair = vi.spyOn(game.physics, 'splitBubble');
    wrong(game, mother, 3); game.freezeRemaining = 6;
    advance(game, 1.1);
    expect(game.mistakeState()).toBe('pending'); expect(mother.targetRadius).toBeCloseTo(86.4, 6);
    expect(mother.growAt).toBe(.01); expect(mother.splitAt).toBe(.01);
    expect(pair).not.toHaveBeenCalled(); expect(triple).toHaveBeenCalledTimes(3);
    expect(game.bubbles.has(mother.id)).toBe(true); expect(game.bubbles.size).toBe(1);
    expect(game.freezeRemaining).toBeLessThan(6); expect(game.freezeRemaining).toBeGreaterThan(4);
    expectSafeGeometry(game);
  });

  it.each(['normal','freeze','gold','split'] as const)('lets a correct answer cancel pending %s with its usual reward', kind => {
    const game = empty(), mother = add(game, kind);
    const split = vi.spyOn(game.physics, 'splitBubbleInto').mockReturnValue(false);
    wrong(game, mother, 3);
    const result = game.answer(mother.question.answer)!;
    expect(result.removed.map(bubble => bubble.id)).toEqual([mother.id]);
    expect(game.score).toBe(kind === 'gold' ? 30 : 10); expect(game.correct).toBe(91);
    expect(game.freezeRemaining).toBe(kind === 'freeze' ? 6 : 0);
    advance(game, .6);
    expect(split).toHaveBeenCalledTimes(1); expect(game.consumeSplitBursts()).toEqual([]);
    expect(game.bubbles.size).toBe(0); expect(game.records).toHaveLength(4);
  });

  it('cancels a pending boss split on the first correct answer and starts a fresh mistake count for its new question', () => {
    const game = empty(), boss = add(game, 'boss'), firstQuestion = boss.question.id;
    const split = vi.spyOn(game.physics, 'splitBubbleInto').mockReturnValue(false);
    wrong(game, boss, 3); game.hint();
    const result = game.answer(boss.question.answer)!;
    expect(result.removed).toEqual([]); expect(result.effect).toBe('boss');
    expect(game.selectedId).toBe(boss.id); expect(boss.stagesRemaining).toBe(1);
    expect(boss.question.id).not.toBe(firstQuestion); expect(boss.attempts).toBe(0);
    expect(boss.pendingMistakeSplit).toBe(false); expect(boss.mistakeSplitRetryAt).toBe(0);
    expect(boss.hintUsed).toBe(false); expect(game.mistakeState()).toBe('none');
    advance(game, .6); expect(split).toHaveBeenCalledTimes(1); split.mockRestore();
    wrong(game, boss, 2); expect(game.mistakeState()).toBe('warning');
    wrong(game, boss);
    expect(game.bubbles.has(boss.id)).toBe(false); expect(game.bubbles.size).toBe(3);
    expect(game.correct).toBe(91); expect(game.score).toBe(10); expect(game.records).toHaveLength(7);
    expect(game.records[4].firstAttempt).toBe(true); expect(game.records[4].hintUsed).toBe(false);
    expect(game.consumeSplitBursts()).toHaveLength(1); expectSafeGeometry(game);
  });

  it('discards unconsumed bursts when the session is destroyed', () => {
    const game = empty(), mother = add(game); wrong(game, mother, 3);
    game.destroy(); expect(game.consumeSplitBursts()).toEqual([]);
  });
});
