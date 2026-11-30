import { describe, expect, it } from 'vitest';
import { PhysicsWorld } from '../src/physics';

const advance = (world: PhysicsWorld, seconds: number) => {
  for (let i = 0; i < seconds * 120; i++) {
    world.step(1 / 120);
    expect(world.diagnostics().maxPenetration).toBeLessThan(.001);
    expect(world.diagnostics().boundsViolation).toBeLessThan(.001);
  }
};

describe('special-ball physics', () => {
  it('shrinks support gradually and lets the upper ball settle naturally without overlap', () => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(1, 250, 610, 90);
    world.addBubble(2, 250, 459, 60);
    advance(world, 2);
    const above = world.getBubble(2)!;
    expect(above.supported).toBe(true);
    world.shrinkBubble(1, 60);
    world.step(1 / 120);
    expect(world.getBubble(1)!.radius).toBeLessThan(90);
    expect(world.getBubble(1)!.radius).toBeGreaterThan(89);
    advance(world, 3);
    expect(world.getBubble(1)!.radius).toBe(60);
    expect(world.getBubble(2)!.y).toBeGreaterThan(above.y + 50);
    expect(world.getBubble(2)!.supported).toBe(true);
    world.destroy();
  });

  it('replaces a ball near a wall with two separated, visible children and preserves motion', () => {
    const world = new PhysicsWorld(500, 700);
    world.addBubble(1, 60, 300, 60);
    const before = world.getBubble(1)!;
    expect(world.splitBubble(1, 2, 3, 60)).toBe(true);
    expect(world.getBubble(1)).toBeUndefined();
    const children = world.getBubbles();
    expect(children).toHaveLength(2);
    for (const b of children) {
      expect(b.y - b.radius).toBeGreaterThanOrEqual(0);
      expect(b.vy).toBe(before.vy);
    }
    expect(world.diagnostics().maxPenetration).toBe(0);
    advance(world, 3);
    world.destroy();
  });

  it('leaves a blocked parent unchanged, then can split after nearby space is released', () => {
    const world = new PhysicsWorld(250, 250);
    world.addBubble(1, 125, 125, 60);
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      expect(world.addBubble(10 + i, 125 + 119 * Math.cos(angle), 125 + 119 * Math.sin(angle), 5)).toBe(true);
    }
    const before = world.getBubbles();
    expect(world.splitBubble(1, 2, 3, 60)).toBe(false);
    expect(world.getBubbles()).toEqual(before);
    for (let i = 0; i < 12; i++) world.removeBubble(10 + i);
    expect(world.splitBubble(1, 2, 3, 60)).toBe(true);
    advance(world, 1);
    world.destroy();
  });

  it('gives a fast ball a higher initial speed without changing other bodies or collision safety', () => {
    const world = new PhysicsWorld(500, 700);
    world.setFallSpeedMultiplier(1.2);
    world.addBubble(1, 125, 80, 60);
    world.addBubble(2, 375, 80, 60, 1.6);
    expect(world.getBubble(1)!.vy).toBeCloseTo(120);
    expect(world.getBubble(2)!.vy).toBeCloseTo(192);
    advance(world, 3);
    expect(world.getBubbles().every(b => b.supported)).toBe(true);
    world.destroy();
  });
});
