import { describe, expect, it, vi } from 'vitest';
import { PhysicsWorld } from '../src/physics';

const safe = (world: PhysicsWorld) => {
  expect(world.diagnostics().maxPenetration).toBeLessThan(.001);
  expect(world.diagnostics().boundsViolation).toBeLessThan(.001);
  for (const ball of world.getBubbles()) {
    expect([ball.x, ball.y, ball.radius, ball.vx, ball.vy].every(Number.isFinite)).toBe(true);
    expect(ball.y - ball.radius).toBeGreaterThanOrEqual(-.001);
  }
};
const advance = (world: PhysicsWorld, seconds: number) => {
  for (let step = 0; step < seconds * 120; step++) {
    world.step(1 / 120);
    safe(world);
  }
};

describe('atomic three-ball splits', () => {
  it.each([
    ['center', 250, 300], ['left wall', 60, 300], ['right wall', 440, 300],
    ['floor', 250, 640], ['top edge', 250, 60], ['bottom corner', 80, 620],
  ] as const)('fits three visible children near the %s without a distant relocation', (_label, x, y) => {
    const world = new PhysicsWorld(500, 700);
    expect(world.addBubble(1, x, y, 60)).toBe(true);
    const before = world.getBubble(1)!;
    expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(true);
    expect(world.getBubble(1)).toBeUndefined();
    const children = world.getBubbles();
    expect(children.map(ball => ball.id)).toEqual([2, 3, 4]);
    const centroid = children.reduce((sum, ball) => ({x: sum.x + ball.x / 3, y: sum.y + ball.y / 3}), {x: 0, y: 0});
    expect(Math.hypot(centroid.x - x, centroid.y - y)).toBeLessThanOrEqual(60.016);
    for (let i = 0; i < children.length; i++) {
      expect(children[i].vx).toBeCloseTo(before.vx, 8);
      expect(children[i].vy).toBeCloseTo(before.vy, 8);
      for (let j = i + 1; j < children.length; j++) {
        expect(Math.hypot(children[i].x - children[j].x, children[i].y - children[j].y)).toBeCloseTo(120.03, 6);
      }
    }
    safe(world);
    advance(world, 3);
    world.destroy();
  });

  it('preserves every body while crowded and succeeds only after space is released', () => {
    const world = new PhysicsWorld(500, 700);
    world.setFallSpeedMultiplier(1.7);
    expect(world.addBubble(1, 250, 350, 60)).toBe(true);
    world.growBubble(1, 70);
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      expect(world.addBubble(10 + i, 250 + 119 * Math.cos(angle), 350 + 119 * Math.sin(angle), 5)).toBe(true);
    }
    const before = world.getBubbles();
    expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(false);
    expect(world.getBubbles()).toEqual(before);
    for (let i = 0; i < 12; i++) world.removeBubble(10 + i);
    world.step(1 / 120);
    expect(world.getBubble(1)!.radius).toBeCloseTo(60.35, 8);
    const velocity = world.getBubble(1)!;
    expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(true);
    expect(world.getBubbles()).toHaveLength(3);
    for (const child of world.getBubbles()) expect(child.vy).toBeCloseTo(velocity.vy, 8);
    advance(world, 2);
    world.destroy();
  });

  it.each([
    [], [2], [2, 3, 4, 5], [2, 2, 3], [1, 2, 3], [2, 3, 10],
    [NaN, 2, 3], [2, Infinity, 3], [2, 3, -Infinity],
  ])('rejects invalid child IDs %j without changing the parent', (...ids) => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(1, 250, 300, 60);
    world.addBubble(10, 60, 600, 60);
    world.growBubble(1, 75);
    const before = world.getBubbles();
    expect(world.splitBubbleInto(1, ids, 60)).toBe(false);
    expect(world.getBubbles()).toEqual(before);
    world.step(1 / 120);
    expect(world.getBubble(1)!.radius).toBeCloseTo(60.35, 8);
    world.destroy();
  });

  it.each([0, -1, NaN, Infinity, 300])('rejects impossible radius %s without removing anything', radius => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(1, 250, 300, 60);
    const before = world.getBubbles();
    expect(world.splitBubbleInto(1, [2, 3, 4], radius)).toBe(false);
    expect(world.getBubbles()).toEqual(before);
    world.destroy();
  });

  it.each([[2, false], [3, false], [4, false], [2, true], [3, true], [4, true]] as const)(
    'rolls back all children if child %s fails (throw=%s), retaining motion and pending growth', (failId, throws) => {
      const world = new PhysicsWorld(500, 700);
      world.setFallSpeedMultiplier(1.7);
      world.addBubble(10, 60, 620, 60);
      world.addBubble(1, 250, 300, 60);
      world.growBubble(1, 75);
      const before = world.getBubbles();
      const original = world.addBubble.bind(world);
      const add = vi.spyOn(world, 'addBubble').mockImplementation((...args) => {
        const result = original(...args);
        if (args[0] === failId) {
          if (throws) throw new Error('simulated insertion failure');
          return false;
        }
        return result;
      });
      expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(false);
      expect(world.getBubbles()).toEqual(before);
      add.mockRestore();
      world.step(1 / 120);
      expect(world.getBubble(1)!.radius).toBeCloseTo(60.35, 8);
      expect(world.getBubbles()).toHaveLength(2);
      safe(world);
      expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(true);
      advance(world, 2);
      world.destroy();
    },
  );

  it('recomputes support and wakes the upper ball after its sleeping support splits', () => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(1, 250, 610, 90);
    world.addBubble(10, 250, 459, 60);
    advance(world, 3);
    const before = world.getBubble(10)!;
    expect(before.supported).toBe(true);
    expect(world.splitBubbleInto(1, [2, 3, 4], 30)).toBe(true);
    expect(world.getBubble(10)!.supported).toBe(false);
    expect(world.getBubble(10)!.y).toBe(before.y);
    advance(world, .2);
    expect(world.getBubble(10)!.y).toBeGreaterThan(before.y + 5);
    advance(world, 3);
    expect(world.getBubble(10)!.supported).toBe(true);
    world.destroy();
  });

  it('preserves horizontal rolling velocity as well as downward motion', () => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(10, 250, 640, 60);
    world.addBubble(1, 330, 530, 60);
    advance(world, .3);
    const before = world.getBubble(1)!;
    expect(Math.abs(before.vx)).toBeGreaterThan(1);
    expect(Math.abs(before.vy)).toBeGreaterThan(1);
    expect(world.splitBubbleInto(1, [2, 3, 4], 20)).toBe(true);
    for (const id of [2, 3, 4]) {
      expect(world.getBubble(id)!.vx).toBeCloseTo(before.vx, 8);
      expect(world.getBubble(id)!.vy).toBeCloseTo(before.vy, 8);
    }
    advance(world, 2);
    world.destroy();
  });

  it.each([[250, -80], [60, 640]])('does not rescue a blocked parent at %s,%s by moving too far', (x, y) => {
    const world = new PhysicsWorld(500, 700);
    expect(world.addBubble(1, x, y, 60)).toBe(true);
    const before = world.getBubbles();
    expect(world.splitBubbleInto(1, [2, 3, 4], 60)).toBe(false);
    expect(world.getBubbles()).toEqual(before);
    world.destroy();
  });
});
