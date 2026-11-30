import Matter from 'matter-js';

const { Bodies, Body, Composite, Engine, Sleeping } = Matter;
const FIXED_STEP = 1 / 120;
const CONTACT_GAP = 0.015;
const EPSILON = 0.00001;

export interface CircleState {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** Velocity in logical pixels per second. */
  vx: number;
  vy: number;
  /** Connected to the floor through contacts below this ball. */
  supported: boolean;
}

interface Ball {
  id: number;
  body: Matter.Body;
  radius: number;
  targetRadius: number;
}

/** A fixed-step, open-top container with exact circular render boundaries. */
export class PhysicsWorld {
  readonly width: number;
  readonly height: number;
  private readonly engine: Matter.Engine;
  private readonly balls = new Map<number, Ball>();
  private accumulator = 0;
  private initialSpeed = 100;

  constructor(width = 800, height = 720) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new Error('PhysicsWorld requires positive finite dimensions.');
    }
    this.width = width;
    this.height = height;
    this.engine = Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
      enableSleeping: true,
      positionIterations: 10,
      velocityIterations: 8,
    });
    // The top is intentionally open: a full pile can rise across the danger line.
    const wallOptions = { isStatic: true, friction: 0.18, restitution: 0 };
    Composite.add(this.engine.world, [
      Bodies.rectangle(width / 2, height + 50, width + 400, 100, wallOptions),
      Bodies.rectangle(-50, height / 2 - 2000, 100, height + 5000, wallOptions),
      Bodies.rectangle(width + 50, height / 2 - 2000, 100, height + 5000, wallOptions),
    ]);
  }

  /** Difficulty affects newly spawned balls, never gravity in an existing pile. */
  setFallSpeedMultiplier(multiplier: number): void {
    this.initialSpeed = 100 * Math.min(3, Math.max(0.25, multiplier || 1));
  }

  addBubble(id: number, x: number, y: number, radius: number, speedMultiplier = 1): boolean {
    if (this.balls.has(id) || ![id, x, y, radius, speedMultiplier].every(Number.isFinite)
      || radius <= 0 || radius * 2 > this.width
      || x - radius < 0 || x + radius > this.width || y + radius > this.height) return false;
    if (!this.fits(x, y, radius)) return false;
    const body = Bodies.circle(x, y, radius, {
      friction: 0.14,
      frictionStatic: 0.35,
      frictionAir: 0.008,
      restitution: 0.05,
      slop: 0.005,
      density: 0.001,
      sleepThreshold: 45,
      label: `bubble-${id}`,
    }, 64);
    Body.setVelocity(body, { x: 0, y: this.initialSpeed * Math.max(.25, Math.min(3, speedMultiplier)) / 60 });
    this.balls.set(id, { id, body, radius, targetRadius: radius });
    Composite.add(this.engine.world, body);
    return true;
  }

  removeBubble(id: number): void {
    const ball = this.balls.get(id);
    if (!ball) return;
    Composite.remove(this.engine.world, ball.body);
    this.balls.delete(id);
    // Removal invalidates support even when a neighbour was previously asleep.
    for (const other of this.balls.values()) Sleeping.set(other.body, false);
  }

  growBubble(id: number, targetRadius: number): void {
    const ball = this.balls.get(id);
    if (!ball || !Number.isFinite(targetRadius)) return;
    ball.targetRadius = Math.max(ball.targetRadius, Math.min(targetRadius, this.width / 2 - CONTACT_GAP));
    for (const other of this.balls.values()) Sleeping.set(other.body, false);
  }

  /** Shrinking is gradual too, so released support falls under gravity. */
  shrinkBubble(id: number, targetRadius: number): void {
    const ball = this.balls.get(id);
    if (!ball || !Number.isFinite(targetRadius) || targetRadius <= 0) return;
    ball.targetRadius = Math.min(ball.radius, targetRadius);
    for (const other of this.balls.values()) Sleeping.set(other.body, false);
  }

  /** Replace one ball only when two nearby, fully visible circles fit safely. */
  splitBubble(id: number, firstId: number, secondId: number, radius: number): boolean {
    return this.splitBubbleInto(id, [firstId, secondId], radius);
  }

  /** Replace a parent atomically; crowded splits wait without disturbing it. */
  splitBubbleInto(id: number, childIds: readonly number[], radius: number): boolean {
    const parent = this.balls.get(id);
    if (!parent || !Number.isFinite(id) || !Number.isFinite(radius) || radius <= 0
      || (childIds.length !== 2 && childIds.length !== 3) || new Set(childIds).size !== childIds.length
      || childIds.some(childId => !Number.isFinite(childId) || this.balls.has(childId))) return false;
    const angles = childIds.length === 2
      ? [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2]
      : Array.from({length: 8}, (_, index) => index * Math.PI / 12);
    const offset = childIds.length === 2 ? radius + CONTACT_GAP : (2 * radius + 2 * CONTACT_GAP) / Math.sqrt(3);
    for (const angle of angles) {
      const offsets = childIds.length === 2
        ? [-1, 1].map(sign => ({x: sign * Math.cos(angle) * offset, y: sign * Math.sin(angle) * offset}))
        : childIds.map((_, index) => {
          const direction = angle + index * 2 * Math.PI / childIds.length;
          return {x: Math.cos(direction) * offset, y: Math.sin(direction) * offset};
        });
      const minX = radius - Math.min(...offsets.map(p => p.x));
      const maxX = this.width - radius - Math.max(...offsets.map(p => p.x));
      const minY = radius - Math.min(...offsets.map(p => p.y));
      const maxY = this.height - radius - Math.max(...offsets.map(p => p.y));
      if (minX > maxX || minY > maxY) continue;
      const x = Math.max(minX, Math.min(maxX, parent.body.position.x));
      const y = Math.max(minY, Math.min(maxY, parent.body.position.y));
      // Do not rescue a blocked parent by relocating its children across the board.
      if (Math.hypot(x - parent.body.position.x, y - parent.body.position.y) > radius + CONTACT_GAP) continue;
      const positions = offsets.map(p => ({x: x + p.x, y: y + p.y}));
      if (!positions.every((p, index) => p.x >= radius && p.x <= this.width - radius
        && p.y >= radius && p.y <= this.height - radius && this.fits(p.x, p.y, radius, id)
        && positions.slice(index + 1).every(other => Math.hypot(p.x - other.x, p.y - other.y) >= 2 * radius + CONTACT_GAP))) continue;
      const velocity = Body.getVelocity(parent.body);
      const originalBalls = [...this.balls.entries()];
      // Detach without waking neighbours until every child has been installed.
      Composite.remove(this.engine.world, parent.body);
      this.balls.delete(id);
      let complete = false;
      try {
        complete = childIds.every((childId, index) => this.addBubble(childId, positions[index].x, positions[index].y, radius));
        if (complete) for (const childId of childIds) Body.setVelocity(this.balls.get(childId)!.body, velocity);
      } catch {
        complete = false;
      }
      if (!complete) {
        for (const childId of childIds) {
          const child = this.balls.get(childId);
          if (child) Composite.remove(this.engine.world, child.body);
        }
        this.balls.clear();
        for (const [originalId, ball] of originalBalls) this.balls.set(originalId, ball);
        Composite.add(this.engine.world, parent.body);
        return false;
      }
      for (const ball of this.balls.values()) Sleeping.set(ball.body, false);
      return true;
    }
    return false;
  }

  step(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    // Discard long background gaps instead of simulating a burst on return.
    this.accumulator += Math.min(dtSeconds, 0.1);
    while (this.accumulator + EPSILON >= FIXED_STEP) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_STEP);
      this.fixedStep();
    }
  }

  private fixedStep(): void {
    const balls = [...this.balls.values()];
    for (const ball of balls) {
      if (ball.targetRadius !== ball.radius) {
        // A ten-pixel size change takes about a quarter of a second.
        const radius = ball.targetRadius > ball.radius
          ? Math.min(ball.targetRadius, ball.radius + 42 * FIXED_STEP)
          : Math.max(ball.targetRadius, ball.radius - 42 * FIXED_STEP);
        const factor = radius / ball.radius;
        Body.scale(ball.body, factor, factor);
        ball.radius = radius;
      }
      const velocity = Body.getVelocity(ball.body);
      // At 120 Hz this cap prevents a body crossing another body in one step.
      const limit = Math.min(14, ball.radius * 0.45);
      const speed = Math.hypot(velocity.x, velocity.y);
      if (speed > limit) Body.setVelocity(ball.body, { x: velocity.x * limit / speed, y: velocity.y * limit / speed });
    }
    Engine.update(this.engine, FIXED_STEP * 1000);
    this.separateCircles(balls);
  }

  private separateCircles(balls: Ball[]): void {
    // Matter approximates circles using polygons. These constraints use the
    // *actual drawn radius* and also resolve progressive inflation contacts.
    for (let iteration = 0; iteration < 24; iteration++) {
      let largest = 0;
      for (const ball of balls) this.contain(ball);
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          const dx = b.body.position.x - a.body.position.x;
          const dy = b.body.position.y - a.body.position.y;
          const required = a.radius + b.radius + CONTACT_GAP;
          if (Math.abs(dx) >= required || Math.abs(dy) >= required) continue;
          const distance = Math.hypot(dx, dy);
          const overlap = required - distance;
          if (overlap <= EPSILON) continue;
          if (overlap > 0.1 && (a.body.isSleeping || b.body.isSleeping)) {
            Sleeping.set(a.body, false);
            Sleeping.set(b.body, false);
          }
          largest = Math.max(largest, overlap);
          const nx = distance > EPSILON ? dx / distance : 1;
          const ny = distance > EPSILON ? dy / distance : 0;
          const inverseMass = a.body.inverseMass + b.body.inverseMass;
          const aShare = a.body.inverseMass / inverseMass;
          const bShare = b.body.inverseMass / inverseMass;
          Body.setPosition(a.body, {
            x: a.body.position.x - nx * overlap * aShare,
            y: a.body.position.y - ny * overlap * aShare,
          });
          Body.setPosition(b.body, {
            x: b.body.position.x + nx * overlap * bShare,
            y: b.body.position.y + ny * overlap * bShare,
          });
          const av = Body.getVelocity(a.body);
          const bv = Body.getVelocity(b.body);
          const closingSpeed = (bv.x - av.x) * nx + (bv.y - av.y) * ny;
          if (closingSpeed < 0) {
            // Remove only closing normal velocity; retain tangential rolling.
            Body.setVelocity(a.body, { x: av.x + closingSpeed * nx * aShare, y: av.y + closingSpeed * ny * aShare });
            Body.setVelocity(b.body, { x: bv.x - closingSpeed * nx * bShare, y: bv.y - closingSpeed * ny * bShare });
          }
        }
      }
      if (largest < 0.0001) break;
    }
    for (const ball of balls) this.contain(ball);
    // Dense simultaneous growth may converge slowly. Because the top is open,
    // finishing from bottom to top can remove the final residual exactly without
    // hiding overlap, shrinking a ball, or teleporting a ball through the floor.
    const placed: Ball[] = [];
    for (const ball of [...balls].sort((a, b) => b.body.position.y - a.body.position.y || a.id - b.id)) {
      let y = ball.body.position.y;
      let changed = false;
      for (let pass = 0; pass <= placed.length; pass++) {
        let moved = false;
        for (const below of placed) {
          const dx = ball.body.position.x - below.body.position.x;
          const dy = y - below.body.position.y;
          const distance = ball.radius + below.radius;
          if (Math.abs(dx) >= distance || dx * dx + dy * dy >= distance * distance - EPSILON) continue;
          y = below.body.position.y - Math.sqrt(Math.max(0, (distance + CONTACT_GAP) ** 2 - dx * dx));
          moved = true;
          changed = true;
        }
        if (!moved) break;
      }
      if (changed) Body.setPosition(ball.body, { x: ball.body.position.x, y });
      placed.push(ball);
    }
  }

  private contain(ball: Ball): void {
    const { body, radius } = ball;
    const x = Math.max(radius, Math.min(this.width - radius, body.position.x));
    const y = Math.min(this.height - radius, body.position.y);
    if (x !== body.position.x || y !== body.position.y) Body.setPosition(body, { x, y });
    const velocity = Body.getVelocity(body);
    let vx = velocity.x;
    let vy = velocity.y;
    if ((x <= radius + EPSILON && vx < 0) || (x >= this.width - radius - EPSILON && vx > 0)) vx = 0;
    if (y >= this.height - radius - EPSILON && vy > 0) {
      vy = 0;
      vx *= 0.97;
    }
    if (vx !== velocity.x || vy !== velocity.y) Body.setVelocity(body, { x: vx, y: vy });
  }

  getBubbles(): CircleState[] {
    const balls = [...this.balls.values()];
    const supported = new Set<number>();
    // Sort by height so only contacts physically below can carry support.
    for (const ball of [...balls].sort((a, b) => b.body.position.y - a.body.position.y)) {
      if (this.height - (ball.body.position.y + ball.radius) < 0.75) {
        supported.add(ball.id);
        continue;
      }
      for (const below of balls) {
        if (!supported.has(below.id) || below.body.position.y <= ball.body.position.y + 0.01) continue;
        if (Math.hypot(ball.body.position.x - below.body.position.x, ball.body.position.y - below.body.position.y)
          <= ball.radius + below.radius + 0.75) {
          supported.add(ball.id);
          break;
        }
      }
    }
    return balls.map(ball => {
      const velocity = Body.getVelocity(ball.body);
      return {
        id: ball.id, x: ball.body.position.x, y: ball.body.position.y,
        radius: ball.radius, vx: velocity.x * 60, vy: velocity.y * 60,
        supported: supported.has(ball.id),
      };
    });
  }

  getBubble(id: number): CircleState | undefined {
    return this.getBubbles().find(ball => ball.id === id);
  }

  /** A visible part of the circle must lie inside the canvas hit area. */
  isPickable(id: number): boolean {
    const ball = this.balls.get(id);
    if (!ball) return false;
    const {x, y} = ball.body.position;
    const dx = x - Math.max(0, Math.min(this.width, x));
    const dy = y - Math.max(0, Math.min(this.height, y));
    return dx * dx + dy * dy < ball.radius * ball.radius;
  }

  pick(x: number, y: number): number | null {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > this.width || y < 0 || y > this.height) return null;
    for (const ball of [...this.balls.values()].reverse()) {
      if ((x - ball.body.position.x) ** 2 + (y - ball.body.position.y) ** 2 <= ball.radius ** 2) return ball.id;
    }
    return null;
  }

  findSpawnPosition(radius: number, rng: () => number): number | null {
    if (!Number.isFinite(radius) || radius <= 0 || radius * 2 > this.width || radius * 2 + 4 > this.height) return null;
    const y = radius + 4;
    const span = this.width - radius * 2;
    for (let attempt = 0; attempt < 16; attempt++) {
      const x = radius + Math.max(0, Math.min(1, rng())) * span;
      if (this.fits(x, y, radius)) return x;
    }
    // A deterministic scan prevents random bad luck being mistaken for full.
    const positions = Math.max(2, Math.ceil(span / Math.max(1, radius / 3)));
    for (let i = 0; i <= positions; i++) {
      const x = radius + span * i / positions;
      if (this.fits(x, y, radius)) return x;
    }
    return null;
  }

  private fits(x: number, y: number, radius: number, ignoreId?: number): boolean {
    for (const ball of this.balls.values()) {
      if (ball.id === ignoreId) continue;
      if (Math.hypot(x - ball.body.position.x, y - ball.body.position.y) < radius + ball.radius + CONTACT_GAP) return false;
    }
    return true;
  }

  diagnostics(): { maxPenetration: number; boundsViolation: number } {
    const balls = [...this.balls.values()];
    let maxPenetration = 0;
    let boundsViolation = 0;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      boundsViolation = Math.max(boundsViolation, a.radius - a.body.position.x,
        a.body.position.x + a.radius - this.width, a.body.position.y + a.radius - this.height);
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        maxPenetration = Math.max(maxPenetration, a.radius + b.radius
          - Math.hypot(a.body.position.x - b.body.position.x, a.body.position.y - b.body.position.y));
      }
    }
    return { maxPenetration, boundsViolation };
  }

  clear(): void {
    for (const ball of this.balls.values()) Composite.remove(this.engine.world, ball.body);
    this.balls.clear();
    this.accumulator = 0;
    Engine.clear(this.engine);
  }

  destroy(): void {
    this.clear();
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
  }
}
