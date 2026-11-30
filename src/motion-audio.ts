import type { CircleState } from './physics';

export interface MotionLevels {
  fall: number;
  roll: number;
  grow: number;
  /** A single, rate-limited contact cue; zero means no new landing. */
  land: number;
}
type TrackedBall = { ball: CircleState; fallingSpeed: number };
const quiet = (): MotionLevels => ({fall: 0, roll: 0, grow: 0, land: 0});
const level = (value: number, threshold: number, range: number) => Math.max(0, Math.min(1, (value - threshold) / range));

/** Reads actual movement, so sleeping bodies and frozen practice frames are silent. */
export class MotionAudioTracker {
  private previous = new Map<number, TrackedBall>();
  private landingCooldown = 0;

  reset() { this.previous.clear(); this.landingCooldown = 0; }

  update(balls: readonly CircleState[], dt: number, active: boolean): MotionLevels {
    if (!active || !Number.isFinite(dt) || dt <= 0 || dt > .25) { this.reset(); return quiet(); }
    this.landingCooldown = Math.max(0, this.landingCooldown - dt);
    const levels = quiet(), next = new Map<number, TrackedBall>();
    for (const ball of balls) {
      const previous = this.previous.get(ball.id);
      let fallingSpeed = !ball.supported ? Math.max(0, ball.vy, previous?.fallingSpeed ?? 0) : 0;
      if (previous) {
        const dx = Math.abs(ball.x - previous.ball.x) / dt;
        const dy = (ball.y - previous.ball.y) / dt;
        const growth = (ball.radius - previous.ball.radius) / dt;
        if (!ball.supported) levels.fall = Math.max(levels.fall, level(Math.min(dy, Math.max(0, ball.vy)), 35, 450));
        if (ball.supported && previous.ball.supported) levels.roll = Math.max(levels.roll, level(Math.min(dx, Math.abs(ball.vx)), 6, 110));
        levels.grow = Math.max(levels.grow, level(growth, 1, 35));
        if (ball.supported && !previous.ball.supported && this.landingCooldown <= 0) {
          levels.land = Math.max(levels.land, level(previous.fallingSpeed, 55, 500));
        }
        if (!ball.supported && previous.ball.supported) fallingSpeed = Math.max(0, ball.vy);
      }
      next.set(ball.id, {ball: {...ball}, fallingSpeed});
    }
    this.previous = next;
    if (levels.land > 0) this.landingCooldown = .16;
    return levels;
  }
}
