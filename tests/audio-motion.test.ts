import { describe, expect, it } from 'vitest';
import { MotionAudioTracker } from '../src/motion-audio';
import { PhysicsWorld, type CircleState } from '../src/physics';

const quiet = {fall: 0, roll: 0, grow: 0, land: 0};
const ball = (overrides: Partial<CircleState> = {}): CircleState => ({id: 1, x: 100, y: 100, radius: 50, vx: 0, vy: 0, supported: false, ...overrides});
const dt = 1 / 60;

describe('motion audio from real bubble movement', () => {
  it('hears an actual fall and one landing, then leaves the resting pile silent', () => {
    const world = new PhysicsWorld(400, 600), tracker = new MotionAudioTracker();
    world.addBubble(1, 200, 70, 50);
    let fall = 0, landings = 0;
    for (let i = 0; i < 240; i++) {
      world.step(dt); const levels = tracker.update(world.getBubbles(), dt, true);
      fall = Math.max(fall, levels.fall); if (levels.land > 0) landings++;
      if (i > 180) expect(levels).toEqual(quiet);
    }
    expect(fall).toBeGreaterThan(.3); expect(landings).toBe(1); world.destroy();
  });

  it('detects rolling and renewed falling when one diagonal support is removed', () => {
    const world = new PhysicsWorld(400, 600), tracker = new MotionAudioTracker();
    world.addBubble(1, 139, 540, 60); world.addBubble(2, 261, 540, 60); world.addBubble(3, 200, 435, 60);
    for (let i = 0; i < 180; i++) {world.step(dt); tracker.update(world.getBubbles(), dt, true);}
    world.removeBubble(1);
    let roll = 0, fall = 0;
    for (let i = 0; i < 240; i++) {
      world.step(dt); const levels = tracker.update(world.getBubbles(), dt, true);
      roll = Math.max(roll, levels.roll); fall = Math.max(fall, levels.fall);
    }
    expect(roll).toBeGreaterThan(.02); expect(fall).toBeGreaterThan(0); world.destroy();
  });

  it('tracks progressive inflation and stops when the radius stops growing', () => {
    const world = new PhysicsWorld(400, 600), tracker = new MotionAudioTracker();
    world.addBubble(1, 200, 550, 50);
    for (let i = 0; i < 120; i++) {world.step(dt); tracker.update(world.getBubbles(), dt, true);}
    world.growBubble(1, 75);
    world.step(dt); expect(tracker.update(world.getBubbles(), dt, true).grow).toBeGreaterThan(.9);
    for (let i = 0; i < 120; i++) {world.step(dt); tracker.update(world.getBubbles(), dt, true);}
    world.growBubble(1, 75); world.step(dt);
    expect(tracker.update(world.getBubbles(), dt, true).grow).toBe(0);
    world.destroy();
  });

  it('ignores stale velocities in frozen frames and discards motion history on pause or reset', () => {
    const tracker = new MotionAudioTracker();
    const before = ball({vy: 500}); tracker.update([before], dt, true);
    expect(tracker.update([before], dt, true)).toEqual(quiet);
    expect(tracker.update([ball({y: 110, vy: 500})], dt, true).fall).toBeGreaterThan(0);
    expect(tracker.update([ball({y: 120, vy: 500})], dt, false)).toEqual(quiet);
    expect(tracker.update([ball({y: 550, supported: true})], dt, true)).toEqual(quiet);
    tracker.reset(); expect(tracker.update([ball({radius: 100, supported: true})], dt, true)).toEqual(quiet);
  });

  it('merges simultaneous contacts and rate limits nearby landings', () => {
    const tracker = new MotionAudioTracker();
    tracker.update([ball({vy: 600}), ball({id: 2, vy: 500})], dt, true);
    expect(tracker.update([ball({supported: true}), ball({id: 2, vy: 500, y: 108})], dt, true).land).toBeGreaterThan(0);
    expect(tracker.update([ball({supported: true}), ball({id: 2, supported: true, y: 550})], dt, true).land).toBe(0);
    expect(tracker.update([], 5, true)).toEqual(quiet);
  });
});
