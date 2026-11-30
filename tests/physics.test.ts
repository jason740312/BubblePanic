import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics';

const advance = (world: PhysicsWorld, seconds: number) => {
  for (let i = 0; i < Math.ceil(seconds * 120); i++) world.step(1 / 120);
};
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const checkGeometry = (world: PhysicsWorld) => {
  const diagnostic = world.diagnostics();
  expect(diagnostic.maxPenetration).toBeLessThan(0.001);
  expect(diagnostic.boundsViolation).toBeLessThan(0.001);
  for (const ball of world.getBubbles()) expect([ball.x, ball.y, ball.radius, ball.vx, ball.vy].every(Number.isFinite)).toBe(true);
};

describe('true-circle physical boundaries', () => {
  it('rejects overlapping and out-of-bounds generation without changing the world', () => {
    const world = new PhysicsWorld(400, 500);
    expect(world.addBubble(1, 100, 100, 50)).toBe(true);
    expect(world.addBubble(2, 150, 100, 50)).toBe(false);
    expect(world.addBubble(3, 20, 100, 50)).toBe(false);
    expect(world.addBubble(4, 350, 470, 50)).toBe(false);
    expect(world.getBubbles()).toHaveLength(1);
    expect(world.pick(110, 110)).toBe(1);
    expect(world.pick(200, 200)).toBeNull();
    world.destroy();
  });

  it('falls naturally when the bottom support is removed', () => {
    const world = new PhysicsWorld(400, 600);
    expect(world.addBubble(1, 200, 540, 60)).toBe(true);
    expect(world.addBubble(2, 200, 419, 60)).toBe(true);
    advance(world, 2);
    const before = world.getBubble(2)!;
    expect(before.supported).toBe(true);
    world.removeBubble(1);
    expect(world.getBubble(2)!.supported).toBe(false);
    advance(world, 0.12);
    expect(world.getBubble(2)!.y).toBeGreaterThan(before.y + 2);
    advance(world, 2);
    expect(world.getBubble(2)!.y).toBeCloseTo(540, 1);
    checkGeometry(world);
    world.destroy();
  });

  it('rearranges the upper stack after middle removal while keeping the lower ball', () => {
    const world = new PhysicsWorld(400, 700);
    world.addBubble(1, 200, 640, 60);
    world.addBubble(2, 200, 519, 60);
    world.addBubble(3, 200, 398, 60);
    advance(world, 2);
    const before = world.getBubble(3)!.y;
    world.removeBubble(2);
    advance(world, 2);
    expect(world.getBubble(3)!.y).toBeGreaterThan(before + 80);
    expect(world.getBubble(1)!.y).toBeCloseTo(640, 1);
    expect(world.getBubble(3)!.supported).toBe(true);
    checkGeometry(world);
    world.destroy();
  });

  it('preserves an unrelated supported ball instead of dropping every upper object', () => {
    const world = new PhysicsWorld(600, 600);
    world.addBubble(1, 100, 540, 60);
    world.addBubble(2, 100, 419, 60);
    world.addBubble(3, 450, 540, 60);
    advance(world, 2);
    const right = world.getBubble(3)!;
    world.removeBubble(1);
    advance(world, 1);
    expect(world.getBubble(3)!.x).toBeCloseTo(right.x, 1);
    expect(world.getBubble(3)!.y).toBeCloseTo(right.y, 1);
    expect(world.getBubble(2)!.y).toBeGreaterThan(500);
    checkGeometry(world);
    world.destroy();
  });

  it('recognizes remaining diagonal support after one of two base balls disappears', () => {
    const world = new PhysicsWorld(400, 600);
    world.addBubble(1, 139, 540, 60);
    world.addBubble(2, 261, 540, 60);
    world.addBubble(3, 200, 435, 60);
    advance(world, 2);
    expect(world.getBubble(3)!.supported).toBe(true);
    const before = world.getBubble(3)!.y;
    world.removeBubble(1);
    // It is still touching the second base; support is not an assigned row ID.
    expect(world.getBubble(3)!.supported).toBe(true);
    expect(world.getBubble(3)!.y).toBe(before);
    advance(world, 3);
    expect(world.getBubble(3)!.y).toBeGreaterThan(before + 50);
    checkGeometry(world);
    world.destroy();
  });

  it('grows progressively against a wall and neighbours with no overlapping frame', () => {
    const world = new PhysicsWorld(400, 600);
    world.addBubble(1, 50, 550, 50);
    world.addBubble(2, 151, 550, 50);
    world.addBubble(3, 100, 460, 50);
    advance(world, 2);
    world.growBubble(1, 90);
    world.growBubble(2, 80);
    world.growBubble(3, 75);
    world.step(1 / 120);
    expect(world.getBubble(1)!.radius).toBeGreaterThan(50);
    expect(world.getBubble(1)!.radius).toBeLessThan(51);
    for (let i = 0; i < 480; i++) {
      world.step(1 / 120);
      checkGeometry(world);
    }
    expect(world.getBubble(1)!.radius).toBeCloseTo(90, 6);
    world.destroy();
  });

  it('finds safe spawn positions and returns null when the top is blocked', () => {
    const world = new PhysicsWorld(300, 500);
    const rng = seeded(27);
    for (let i = 0; i < 3; i++) {
      const x = 50 + i * 100;
      expect(world.addBubble(i, x, 54, 49)).toBe(true);
    }
    expect(world.findSpawnPosition(49, rng)).toBeNull();
    world.removeBubble(1);
    const x = world.findSpawnPosition(49, rng);
    expect(x).not.toBeNull();
    expect(world.addBubble(10, x!, 53, 49)).toBe(true);
    checkGeometry(world);
    world.destroy();
  });

  it('gives matching results for 60 Hz and 120 Hz caller clocks', () => {
    const a = new PhysicsWorld(400, 600);
    const b = new PhysicsWorld(400, 600);
    for (const world of [a, b]) {
      world.addBubble(1, 150, 60, 50);
      world.addBubble(2, 260, 70, 50);
    }
    for (let i = 0; i < 180; i++) a.step(1 / 60);
    for (let i = 0; i < 360; i++) b.step(1 / 120);
    const snapshots = (world: PhysicsWorld) => world.getBubbles().map(({ x, y, radius }) => ({ x, y, radius }));
    expect(snapshots(a)).toEqual(snapshots(b));
    a.destroy(); b.destroy();
  });

  it('keeps a seeded 80-ball stress scene separated during growth and removals', () => {
    const world = new PhysicsWorld(800, 720);
    const rng = seeded(812);
    let id = 1;
    for (let row = 0; row < 10; row++) {
      for (let col = 0; col < 8; col++) {
        expect(world.addBubble(id++, 50 + col * 98, 660 - row * 70, 29)).toBe(true);
      }
    }
    for (let frame = 0; frame < 1200; frame++) {
      if (frame % 150 === 0) {
        const balls = world.getBubbles();
        const selected = balls[Math.floor(rng() * balls.length)];
        world.growBubble(selected.id, Math.min(65, selected.radius * 1.3));
      }
      if (frame === 500 || frame === 800) {
        const lowest = world.getBubbles().sort((a, b) => b.y - a.y)[0];
        world.removeBubble(lowest.id);
      }
      world.step(1 / 120);
      const diagnostic = world.diagnostics();
      expect(diagnostic.maxPenetration).toBeLessThan(0.001);
      expect(diagnostic.boundsViolation).toBeLessThan(0.001);
      if (frame % 10 === 0) checkGeometry(world);
    }
    expect(world.getBubbles()).toHaveLength(78);
    checkGeometry(world);
    world.clear();
    expect(world.getBubbles()).toHaveLength(0);
    expect(world.addBubble(1, 400, 50, 40)).toBe(true);
    world.destroy();
  }, 30000); // Geometry regression, not a benchmark; allow shared CI/emulator CPU load.
});
