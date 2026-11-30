import { PhysicsWorld } from './physics';
import { makeQuestion, seededRandom, type Learning, type Pool, type Question } from './questions';

export type Mode = 'challenge' | 'practice';
export type Status = 'playing' | 'paused' | 'won' | 'lost' | 'finished';
export interface Settings { level: number; pool: Pool; input: 'choice' | 'number' }
export interface Bubble { id: number; question: Question; special: boolean; born: number; growAt: number; targetRadius: number; attempts: number; hintUsed: boolean; color: number }
export interface AnswerRecord { questionId: string; correct: boolean; firstAttempt: boolean; responseMs: number; hintUsed: boolean }
export const LEVELS = [
  {interval: 4.8, speed: 1.2, special: 0}, {interval: 4.5, speed: 1.2, special: 0},
  {interval: 3.7, speed: 1.4, special: .10}, {interval: 2.8, speed: 1.6, special: .15},
  {interval: 2.1, speed: 1.8, special: .20},
];
export const WORLD = {width: 800, height: 720, dangerY: 92, radius: 60, maxRadius: 110, duration: 60, dangerSeconds: 3};

export class GameSession {
  readonly physics = new PhysicsWorld(WORLD.width, WORLD.height);
  readonly bubbles = new Map<number, Bubble>();
  readonly records: AnswerRecord[] = [];
  readonly random: () => number;
  status: Status = 'playing';
  elapsed = 0;
  score = 0;
  correct = 0;
  incorrect = 0;
  danger = 0;
  selectedId: number | null = null;
  combo = 0;
  private nextId = 1;
  private accumulator = 0;
  private spawnClock = 0;
  private answerClock = 0;
  private blockedClock = 0;
  private practiceFeedback = 0;
  private dangerActive = false;
  readonly config: typeof LEVELS[number];

  constructor(readonly mode: Mode, readonly settings: Settings, seed = Date.now(), readonly learning: Learning = {}) {
    this.random = seededRandom(seed);
    this.config = LEVELS[Math.max(0, Math.min(4, Math.floor(settings.level || 1) - 1))];
    this.physics.setFallSpeedMultiplier(this.config.speed);
    this.spawn(180, 170); this.spawn(400, 290); this.spawn(620, 130);
  }
  get remaining() { return Math.max(0, WORLD.duration - this.elapsed); }
  /** Whether the physical scene is advancing, including brief wrong-answer growth. */
  get motionActive() { return this.status === 'playing' && !(this.mode === 'practice' && this.selected && this.practiceFeedback <= 0); }
  get spawnStatus(): {spawnRemaining: number; spawnProgress: number; spawnState: 'countdown' | 'thinking' | 'enough' | 'blocked'} {
    const interval = this.mode === 'practice' ? 2 : this.config.interval;
    const spawnRemaining = Math.max(0, interval - this.spawnClock);
    const spawnProgress = Math.max(0, Math.min(1, this.spawnClock / interval));
    const spawnState = this.mode === 'practice' && this.selected ? 'thinking'
      : this.mode === 'practice' && this.bubbles.size >= 4 ? 'enough'
      : this.blockedClock > 0 ? 'blocked' : 'countdown';
    return {spawnRemaining, spawnProgress, spawnState};
  }
  get selected() { return this.selectedId === null ? undefined : this.bubbles.get(this.selectedId); }
  spawn(x?: number, y = WORLD.radius + 4): boolean {
    const position = x ?? this.physics.findSpawnPosition(WORLD.radius, this.random);
    if (position === null) return false;
    const id = this.nextId;
    if (!this.physics.addBubble(id, position, y, WORLD.radius)) return false;
    this.nextId++;
    const special = this.mode === 'challenge' && this.random() < this.config.special;
    this.bubbles.set(id, {id, question: makeQuestion(this.settings.pool, this.random, this.learning), special, born: this.elapsed, growAt: this.elapsed + 6, targetRadius: WORLD.radius, attempts: 0, hintUsed: false, color: Math.floor(this.random() * 5)});
    return true;
  }
  select(id: number): boolean {
    if (this.status !== 'playing' || !this.bubbles.has(id)) return false;
    if (this.selectedId !== id) this.answerClock = 0;
    this.selectedId = id;
    return true;
  }
  hint(): string | null {
    if (this.status !== 'playing' || !this.selected) return null;
    this.selected.hintUsed = true;
    return this.selected.question.hint;
  }
  answer(value: number): {correct: boolean; id: number; x: number; y: number; record: AnswerRecord} | null {
    const bubble = this.selected;
    if (this.status !== 'playing' || !bubble || !Number.isInteger(value)) return null;
    const body = this.physics.getBubble(bubble.id);
    if (!body) return null;
    const correct = value === bubble.question.answer;
    const record: AnswerRecord = {questionId: bubble.question.id, correct, firstAttempt: bubble.attempts === 0, responseMs: Math.round(this.answerClock * 1000), hintUsed: bubble.hintUsed};
    this.records.push(record); bubble.attempts++; this.answerClock = 0;
    if (correct) {
      this.correct++; this.combo++; this.score += 10;
      this.physics.removeBubble(bubble.id); this.bubbles.delete(bubble.id); this.selectedId = null;
      if (this.mode === 'practice' && this.bubbles.size < 3) this.spawnClock = 2;
    } else {
      this.incorrect++; this.combo = 0;
      bubble.targetRadius = Math.min(WORLD.maxRadius, bubble.targetRadius * 1.2);
      this.physics.growBubble(bubble.id, bubble.targetRadius);
      this.practiceFeedback = .65;
    }
    return {correct, id: bubble.id, x: body.x, y: body.y, record};
  }
  pause() { if (this.status === 'playing') { this.status = 'paused'; this.accumulator = 0; } }
  resume() { if (this.status === 'paused') { this.status = 'playing'; this.accumulator = 0; } }
  finish() { if (this.status === 'playing' || this.status === 'paused') this.status = 'finished'; }
  advance(delta: number) {
    if (this.status !== 'playing' || delta <= 0) return;
    // Select before a practice refill can replace the last-ball opportunity.
    this.autoSelectOnlyBubble();
    const dt = Math.min(delta, .1);
    if (this.selected) this.answerClock += dt;
    if (this.mode === 'practice' && this.selected && this.practiceFeedback <= 0) return;
    this.accumulator += dt;
    while (this.accumulator >= 1 / 120 && this.status === 'playing') {
      this.accumulator -= 1 / 120;
      this.tick(1 / 120);
    }
  }
  private tick(dt: number) {
    this.practiceFeedback = Math.max(0, this.practiceFeedback - dt);
    this.physics.step(dt);
    this.autoSelectOnlyBubble();
    const freeze = this.mode === 'practice' && this.selected;
    if (!freeze) {
      this.elapsed += dt;
      if (this.mode === 'challenge' || this.bubbles.size < 4) this.spawnClock += dt;
      const interval = this.mode === 'practice' ? 2 : this.config.interval;
      if (this.spawnClock >= interval && (this.mode === 'challenge' || this.bubbles.size < 4)) {
        if (this.spawn()) { this.spawnClock = 0; this.blockedClock = 0; }
        else this.blockedClock += dt;
      }
      for (const bubble of this.bubbles.values()) {
        if (bubble.special && this.elapsed >= bubble.growAt) {
          bubble.targetRadius = Math.min(WORLD.maxRadius, bubble.targetRadius * 1.23);
          bubble.growAt += 6;
          this.physics.growBubble(bubble.id, bubble.targetRadius);
        }
      }
    }
    if (this.mode === 'challenge') {
      const top = Math.min(Infinity, ...this.physics.getBubbles()
        .filter(b => b.supported && this.elapsed - (this.bubbles.get(b.id)?.born ?? this.elapsed) > .65)
        .map(b => b.y - b.radius));
      if (this.blockedClock > 0 || top < WORLD.dangerY) this.dangerActive = true;
      else if (top >= WORLD.dangerY + 8) this.dangerActive = false;
      // The eight-pixel hysteresis band avoids collision jitter. A genuinely safe
      // pile resets the timer, so separate danger episodes never accumulate.
      this.danger = this.dangerActive ? this.danger + dt : 0;
      if (this.danger >= WORLD.dangerSeconds) this.status = 'lost';
      else if (this.elapsed >= WORLD.duration) this.status = 'won';
    }
  }
  private autoSelectOnlyBubble() {
    if (this.status !== 'playing' || this.selectedId !== null || this.bubbles.size !== 1) return;
    const id = this.bubbles.keys().next().value!;
    if (this.physics.isPickable(id)) this.select(id);
  }
  destroy() { this.physics.destroy(); this.bubbles.clear(); this.status = 'finished'; }
}
