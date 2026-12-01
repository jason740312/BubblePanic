import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameSession, WORLD } from '../src/game';
import { BUBBLE_INFO, chooseEndlessKind, endlessConfig, endlessWaveSize, unlockedKinds, type BubbleKind } from '../src/endless';
import { seededRandom } from '../src/questions';

const settings = {level: 5, pool: 'starter' as const, input: 'choice' as const};
const sessions: GameSession[] = [];
function empty(seed = 123) {
  const g = new GameSession('endless', settings, seed);
  g.physics.clear(); g.bubbles.clear(); sessions.push(g); return g;
}
function add(g: GameSession, kind: BubbleKind = 'normal', x = 400, y = 300) {
  expect(g.spawn(x, y, kind)).toBe(true);
  return [...g.bubbles.values()].at(-1)!;
}
function answer(g: GameSession, id: number) {
  expect(g.select(id)).toBe(true); return g.answer(g.selected!.question.answer)!;
}
function advance(g: GameSession, seconds: number) {
  for (let tick = 0; tick < Math.round(seconds * 120); tick++) g.advance(1 / 120);
}
function clear(g: GameSession) { g.physics.clear(); g.bubbles.clear(); g.selectedId = null; }
afterEach(() => {for (const g of sessions.splice(0)) g.destroy(); vi.restoreAllMocks();});

describe('endless progression and waves', () => {
  it('introduces the next endless ball at four seconds while timed and practice initial speeds stay unchanged', () => {
    const endless = new GameSession('endless', {...settings, level: 1}, 41);
    const challenge = new GameSession('challenge', {...settings, level: 1}, 41);
    const practice = new GameSession('practice', {...settings, level: 1}, 41);
    sessions.push(endless, challenge, practice);
    expect(endless.physics.getBubbles().every(b => Math.abs(b.vy - 150) < .001)).toBe(true);
    expect(challenge.physics.getBubbles().every(b => Math.abs(b.vy - 120) < .001)).toBe(true);
    expect(practice.physics.getBubbles().every(b => Math.abs(b.vy - 120) < .001)).toBe(true);

    advance(endless,3.99); advance(challenge,3.99);
    expect(endless.bubbles.size).toBe(3); expect(challenge.bubbles.size).toBe(3);
    advance(endless,.03); advance(challenge,.03);
    expect(endless.bubbles.size).toBe(4); expect(challenge.bubbles.size).toBe(3);
    expect([...endless.bubbles.values()].at(-1)!.born).toBeCloseTo(4,1);
    advance(challenge,.8); expect(challenge.bubbles.size).toBe(4);
    expect(endless.physics.diagnostics().maxPenetration).toBeLessThan(.001);
    expect(endless.physics.diagnostics().boundsViolation).toBeLessThan(.001);
  });

  it('survives ten minutes of real spawning and answers with consistent identities and safe geometry', () => {
    // No forced spawns, counter edits or board clearing: only normal player actions.
    const g = new GameSession('endless', settings, 20261130);
    sessions.push(g);
    const retired = new Set<number>();
    let previousIds = new Set(g.bubbles.keys()), attempts = 0;
    const stepsPerSecond = 120, seconds = 600;
    for (let step = 0; step < seconds * stepsPerSecond; step++) {
      // Occasionally think for twelve seconds so timers, piles and support loss
      // interact. Otherwise answer at a realistic 0.8-second cadence, with retries.
      const thinking = step % (120 * stepsPerSecond) >= 108 * stepsPerSecond;
      if (!thinking && step % 96 === 0) {
        const candidates = g.physics.getBubbles().filter(body => g.physics.isPickable(body.id))
          .sort((a,b) => b.y - a.y || a.id - b.id);
        const chosen = candidates[0];
        if (chosen && g.select(chosen.id)) {
          attempts++;
          g.answer(attempts % 17 === 0 ? -1 : g.selected!.question.answer);
        }
      }
      g.advance(1 / stepsPerSecond);
      const bodies = g.physics.getBubbles(), currentIds = new Set(g.bubbles.keys());
      const fail = (message: string) => { throw new Error(`${message} at ${(step / stepsPerSecond).toFixed(3)}s, Lv.${g.level}`); };
      if (bodies.length !== currentIds.size || bodies.some(body => !currentIds.has(body.id))) fail('Physics/game identities differ');
      for (const id of previousIds) if (!currentIds.has(id)) retired.add(id);
      for (const id of currentIds) if (retired.has(id)) fail('A removed ID was reused');
      previousIds = currentIds;
      if (g.selectedId !== null && !currentIds.has(g.selectedId)) fail('Selection references a removed bubble');
      const geometry = g.physics.diagnostics();
      if (geometry.maxPenetration > .001 || geometry.boundsViolation > .001) fail('Overlap or wall penetration');
      if (!Number.isFinite(g.elapsed) || !Number.isFinite(g.score)
        || bodies.some(b => ![b.x,b.y,b.radius,b.vx,b.vy].every(Number.isFinite))) fail('Non-finite game or physics state');
      for (const kind of ['boss','split'] as const) {
        if ([...g.bubbles.values()].filter(b => b.kind === kind).length > 1) fail(`Multiple ${kind} balls`);
      }
      if (g.status !== 'playing') fail('Endless session stopped before ten minutes');
    }
    expect(g.elapsed).toBeCloseTo(seconds, 4);
    expect(g.level).toBeGreaterThanOrEqual(10);
    expect(g.correct).toBeGreaterThanOrEqual(90);
    expect(g.incorrect).toBeGreaterThan(0);
    expect(g.records).toHaveLength(g.correct + g.incorrect);
    expect(g.score).toBeGreaterThanOrEqual(g.correct * 10);
  }, 20000);

  it('starts at level one regardless of challenge speed and levels after ten actual correct answers', () => {
    const g = empty(); expect(g.level).toBe(1); expect(g.config.interval).toBe(4);
    const first = add(g); g.select(first.id);
    for (let retry = 0; retry < 4; retry++) g.answer(-1);
    expect(g.levelProgress).toBe(0);
    answer(g, first.id);
    for (let n = 1; n < 9; n++) answer(g, add(g).id);
    expect(g.level).toBe(1); expect(g.levelProgress).toBe(9);
    const result = answer(g, add(g).id);
    expect(result.levelUp).toEqual({level: 2, unlocked: []});
    expect(g.level).toBe(2); expect(g.levelProgress).toBe(0);
    expect(g.settings.pool).toBe('starter'); expect(g.score).toBe(100);
  });

  it('preserves countdown proportion on a level-up and reports both newly unlocked kinds', () => {
    const g = empty(); g.correct = 9;
    const b = add(g); advance(g, 1);
    const progress = g.spawnStatus.spawnProgress;
    answer(g, b.id);
    expect(g.spawnStatus.spawnProgress).toBeCloseTo(progress, 6);
    g.correct = 19;
    const result = answer(g, add(g, 'normal', 400, 300).id);
    expect(result.levelUp).toEqual({level: 3, unlocked: ['freeze', 'grow']});
  });

  it.each([9, 10, 19, 20, 29, 39, 49, 59])('preserves the current countdown proportion when leaving level %i', level => {
    const g = empty(); g.correct = level * 10 - 1;
    const bubble = add(g); advance(g, 1);
    const before = g.spawnStatus;
    answer(g, bubble.id);
    expect(g.level).toBe(level + 1);
    expect(g.spawnStatus.spawnProgress).toBeCloseTo(before.spawnProgress, 8);
    expect(g.spawnStatus.spawnRemaining / before.spawnRemaining)
      .toBeCloseTo(endlessConfig(level + 1).interval / endlessConfig(level).interval, 8);
  });

  it('uses the agreed interval steps, cumulative unlocks, wave patterns and pressure cap', () => {
    expect([1,2,3,4,5,6,7,8,9].map(n => endlessConfig(n).interval))
      .toEqual([4,3.8,3.8,3.8,3.8,3.6,3.6,3.6,3.6]);
    for (const [first, interval] of [[10,3.24],[20,2.916],[30,2.6244],[40,2.36196],[50,2.2],[990,2.2]]) {
      for (let level = first; level < first + 10; level++) expect(endlessConfig(level).interval).toBeCloseTo(interval, 10);
    }
    expect(endlessConfig(1000).interval).toBe(2.2);
    expect([1,2,3,4].map(n => endlessWaveSize(4,n))).toEqual([1,1,1,2]);
    expect([1,2,3,4].map(n => endlessWaveSize(8,n))).toEqual([1,2,1,2]);
    expect([1,2,3,4].map(n => endlessWaveSize(10,n))).toEqual([2,2,2,2]);
    expect(unlockedKinds(2)).toEqual([]);
    expect(unlockedKinds(3)).toEqual(['freeze','grow']);
    expect(unlockedKinds(7)).toEqual(['freeze','grow','shrink','fast','bomb','split']);
    expect(unlockedKinds(9)).toHaveLength(8);
    expect([3,5,7,9].map(n => endlessConfig(n).special)).toEqual([.2,.24,.28,.32]);
  });

  it('spaces a two-ball wave by 0.3 seconds and freezes both countdowns while paused', () => {
    const g = empty(); g.correct = 90;
    advance(g, 3.25);
    expect(g.bubbles.size).toBe(1); expect(g.spawnStatus.spawnCount).toBe(1);
    advance(g, .2); expect(g.bubbles.size).toBe(1);
    g.pause(); const state = g.spawnStatus, bodies = g.physics.getBubbles();
    advance(g, 2); expect(g.spawnStatus).toEqual(state); expect(g.physics.getBubbles()).toEqual(bodies);
    g.resume(); advance(g, .11);
    expect(g.bubbles.size).toBe(2);
    const balls = [...g.bubbles.values()];
    expect(balls[1].born - balls[0].born).toBeCloseTo(.3, 2);
    expect(g.physics.diagnostics().maxPenetration).toBeLessThan(.001);
    expect(balls.filter(b => BUBBLE_INFO[b.kind].role === 'hazard').length).toBeLessThanOrEqual(1);
  });

  it('does not accumulate failed waves or backfill a burst when an entrance clears', () => {
    const g = empty(); g.correct = 90;
    const blocked = vi.spyOn(g.physics, 'findSpawnPosition').mockReturnValue(null);
    advance(g, 3.7); expect(g.bubbles.size).toBe(0); expect(g.spawnStatus.spawnState).toBe('blocked');
    blocked.mockRestore(); advance(g, .5);
    expect(g.bubbles.size).toBe(0); expect(g.spawnStatus.spawnState).toBe('countdown');
    advance(g, 3.4);
    expect(g.bubbles.size).toBe(2);
  });

  it('continues past sixty seconds and still loses to a sustained unsafe pile', () => {
    const g = empty();
    for (let n = 0; n < 61 * 60; n++) {clear(g); g.advance(1 / 60);}
    expect(g.elapsed).toBeGreaterThan(60); expect(g.remaining).toBe(Infinity); expect(g.status).toBe('playing');
    clear(g);
    for (let n = 0; n < 6; n++) add(g, 'normal', 400, WORLD.height - WORLD.radius - n * (WORLD.radius * 2 + .05));
    advance(g, 4); expect(g.status).toBe('lost');
    const before = g.physics.getBubbles(); advance(g, 2); expect(g.physics.getBubbles()).toEqual(before);
  });
});

describe('special bubble distribution and effects', () => {
  it('shares one bounded probability budget and retains every unlocked type', () => {
    const rng = seededRandom(12345), counts = new Map<BubbleKind,number>();
    for (let n = 0; n < 30000; n++) {
      const kind = chooseEndlessKind(9,rng,[]); counts.set(kind,(counts.get(kind) ?? 0)+1);
    }
    const totalSpecial = 30000 - counts.get('normal')!;
    const benefits = [...counts].filter(([kind]) => BUBBLE_INFO[kind].role === 'benefit').reduce((sum,[,n]) => sum+n,0);
    expect(totalSpecial / 30000).toBeCloseTo(.32, 1);
    expect(benefits / totalSpecial).toBeCloseTo(.6, 1);
    expect([...counts.keys()].sort()).toEqual(['normal',...unlockedKinds(9)].sort());
    for (let n = 0; n < 1000; n++) expect(chooseEndlessKind(1,rng,[])).toBe('normal');
  });

  it('excludes another hazard in the same wave and existing split or boss kinds', () => {
    const rng = seededRandom(91);
    for (let n = 0; n < 5000; n++) {
      expect(BUBBLE_INFO[chooseEndlessKind(9,rng,[],false)].role).not.toBe('hazard');
      expect(['split','boss']).not.toContain(chooseEndlessKind(9,rng,['split','boss']));
    }
    const g = empty(); add(g,'split',180); add(g,'boss',620);
    expect(g.spawn(400,300,'split')).toBe(false); expect(g.spawn(400,300,'boss')).toBe(false);
  });

  it('freezes new spawns for six seconds, refreshes rather than stacks, and leaves physics active', () => {
    const g = empty(); g.correct = 20;
    const normal = add(g,'normal',180,200), ice = add(g,'freeze',620,200);
    advance(g, .1); const beforeCountdown = g.spawnStatus.spawnRemaining;
    answer(g,ice.id); const beforeY = g.physics.getBubble(normal.id)!.y;
    expect(g.freezeRemaining).toBe(6); expect(g.spawnStatus.spawnState).toBe('frozen');
    advance(g, 2); expect(g.bubbles.size).toBe(1);
    expect(g.physics.getBubble(normal.id)!.y).toBeGreaterThan(beforeY);
    expect(g.spawnStatus.spawnRemaining).toBeCloseTo(beforeCountdown,6);
    const secondIce = add(g,'freeze',620,200); answer(g,secondIce.id);
    expect(g.freezeRemaining).toBe(6);
    g.pause(); advance(g,2); expect(g.freezeRemaining).toBe(6); g.resume();
    advance(g,6.1); expect(g.bubbles.size).toBe(1);
    advance(g,4.2); expect(g.bubbles.size).toBe(2);
  });

  it('shrinks grown neighbours smoothly and a wrong answer during shrink starts growing again', () => {
    const g = empty(); const large = add(g,'normal',180,450);
    g.select(large.id); g.answer(-1); advance(g,.5);
    expect(g.physics.getBubble(large.id)!.radius).toBeCloseTo(72,2);
    answer(g,add(g,'shrink',620,450).id);
    expect(g.physics.getBubble(large.id)!.radius).toBeGreaterThan(60);
    advance(g,.1); const shrinkingRadius = g.physics.getBubble(large.id)!.radius;
    expect(shrinkingRadius).toBeLessThan(72);
    g.select(large.id); g.answer(-1); advance(g,.1);
    expect(g.physics.getBubble(large.id)!.radius).toBeGreaterThan(shrinkingRadius);
    answer(g,add(g,'shrink',620,450).id); advance(g,1);
    expect(g.physics.getBubble(large.id)!.radius).toBeCloseTo(60,2);
    expect(g.physics.diagnostics().maxPenetration).toBeLessThan(.001);
  });

  it('freezes a pending second ball without stopping timed growth or creating a catch-up burst', () => {
    const g = empty(); g.correct = 90;
    advance(g,3.25); expect(g.bubbles.size).toBe(1);
    const pendingDelay = g.spawnStatus.spawnRemaining;
    const grow = add(g,'grow',180,350); grow.growAt = g.elapsed + .1;
    answer(g,add(g,'freeze',620,350).id);
    advance(g,1);
    expect(g.spawnStatus.spawnRemaining).toBeCloseTo(pendingDelay,6);
    expect(g.physics.getBubble(grow.id)!.radius).toBeGreaterThan(60);
    expect(g.bubbles.size).toBe(2);
    advance(g,5.1); expect(g.bubbles.size).toBe(2);
    advance(g,.3); expect(g.bubbles.size).toBe(3);
  });

  it('timed growth during shrinking reverses toward a larger radius', () => {
    const g = empty(), grow = add(g,'grow',180,450);
    grow.targetRadius = 90; g.physics.growBubble(grow.id,90); advance(g,1);
    answer(g,add(g,'shrink',620,450).id); advance(g,.1);
    const radius = g.physics.getBubble(grow.id)!.radius;
    grow.growAt = g.elapsed + .01; advance(g,.1);
    expect(g.physics.getBubble(grow.id)!.radius).toBeGreaterThan(radius);
    expect(grow.targetRadius).toBeGreaterThan(radius);
  });

  it('bombs remove at most three nearby non-boss balls without triggering them or recording their answers', () => {
    const g = empty(); g.correct = 19;
    const bomb = add(g,'bomb',400,360);
    const gold = add(g,'gold',260,360), ice = add(g,'freeze',540,360), shrink = add(g,'shrink',400,220);
    const boss = add(g,'boss',400,500), distant = add(g,'normal',100,600), fourthNearby = add(g,'normal',527,233);
    const result = answer(g,bomb.id);
    expect(result.removed.map(b=>b.id).sort((a,b)=>a-b)).toEqual([bomb.id,gold.id,ice.id,shrink.id].sort((a,b)=>a-b));
    expect([...g.bubbles.keys()].sort((a,b)=>a-b)).toEqual([boss.id,distant.id,fourthNearby.id]);
    expect(g.correct).toBe(20); expect(g.score).toBe(10); expect(g.records).toHaveLength(1);
    expect(g.freezeRemaining).toBe(0); expect(result.levelUp?.level).toBe(3);
  });

  it('gold awards thirty points but advances learning and level progress by one', () => {
    const g = empty(); const result = answer(g,add(g,'gold').id);
    expect(result.effect).toBe('gold'); expect(g.score).toBe(30);
    expect(g.correct).toBe(1); expect(g.levelProgress).toBe(1); expect(g.records).toHaveLength(1);
  });

  it('boss keeps its ID for two distinct questions, resetting attempts and hint state per question', () => {
    const g = empty(), boss = add(g,'boss'), firstQuestion = boss.question;
    g.select(boss.id); g.hint(); g.answer(-1); advance(g,.2);
    const first = answer(g,boss.id);
    expect(first.removed).toEqual([]); expect(first.effect).toBe('boss');
    expect(g.selectedId).toBe(boss.id); expect(boss.stagesRemaining).toBe(1);
    expect(boss.question.id).not.toBe(firstQuestion.id); expect([2,5]).toContain(boss.question.a);
    expect(boss.attempts).toBe(0); expect(boss.hintUsed).toBe(false);
    advance(g,.3); const second = answer(g,boss.id);
    expect(second.removed.map(b=>b.id)).toEqual([boss.id]); expect(g.bubbles.size).toBe(0);
    expect(g.records.map(r=>r.firstAttempt)).toEqual([true,false,true]);
    expect(g.records[1].hintUsed).toBe(true); expect(g.records[2].hintUsed).toBe(false);
    expect(g.records[2].responseMs).toBeLessThan(400); expect(g.correct).toBe(2); expect(g.score).toBe(20);
  });

  it('keeps the faster endless base speed at later levels and applies the fast-ball multiplier on top', () => {
    const g = empty(), normal = add(g,'normal',180), fast = add(g,'fast',620);
    expect(g.physics.getBubble(normal.id)!.vy).toBeCloseTo(150,6);
    expect(g.physics.getBubble(fast.id)!.vy).toBeCloseTo(240,6);
    expect(g.physics.getBubble(fast.id)!.vy / g.physics.getBubble(normal.id)!.vy).toBeCloseTo(1.6,6);
    clear(g); g.correct = 240;
    const laterNormal = add(g,'normal',180), laterFast = add(g,'fast',620);
    expect(g.config.speed).toBe(1.5);
    expect(g.physics.getBubble(laterNormal.id)!.vy).toBeCloseTo(150,6);
    expect(g.physics.getBubble(laterFast.id)!.vy).toBeCloseTo(240,6);
  });

  it('a split replaces its selected parent with two ordinary, non-overlapping new questions exactly once', () => {
    const g = empty(), split = add(g,'split',400,300); g.select(split.id); split.splitAt = .05;
    advance(g,.1);
    expect(g.bubbles.size).toBe(2); expect(g.bubbles.has(split.id)).toBe(false); expect(g.selectedId).toBeNull();
    expect([...g.bubbles.values()].every(b=>b.kind==='normal' && b.question.answer === b.question.a * b.question.b)).toBe(true);
    expect(g.records).toHaveLength(0); expect(g.correct).toBe(0);
    expect(g.physics.diagnostics().maxPenetration).toBeLessThan(.001);
    const children = [...g.bubbles.keys()];
    advance(g,1); expect([...g.bubbles.keys()]).toEqual(children);
  });

  it('retains a split parent when no legal pair exists and retries after space is available', () => {
    const g = empty(), split = add(g,'split'); split.splitAt = .05;
    const blocked = vi.spyOn(g.physics,'splitBubble').mockReturnValue(false);
    advance(g,.1); expect(g.bubbles.has(split.id)).toBe(true); expect(g.bubbles.size).toBe(1);
    blocked.mockRestore(); advance(g,.6);
    expect(g.bubbles.has(split.id)).toBe(false); expect(g.bubbles.size).toBe(2);
    expect(g.physics.diagnostics().maxPenetration).toBeLessThan(.001);
  });
});
