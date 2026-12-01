import { PhysicsWorld } from './physics';
import { makeQuestion, seededRandom, type Learning, type Pool, type Question } from './questions';
import { BUBBLE_INFO, chooseEndlessKind, endlessConfig, endlessLevel, endlessWaveSize, newlyUnlockedKinds, unlockedKinds, type BubbleKind } from './endless';

export type Mode = 'challenge' | 'practice' | 'endless';
export type Status = 'playing' | 'paused' | 'won' | 'lost' | 'finished';
export type MistakeState = 'none' | 'warning' | 'pending' | 'protected';
export interface Settings { level: number; pool: Pool; input: 'choice' | 'number' }
export interface Bubble { id: number; question: Question; special: boolean; kind: BubbleKind; stagesRemaining: number; born: number; growAt: number; splitAt: number; targetRadius: number; attempts: number; hintUsed: boolean; color: number; pendingMistakeSplit: boolean; mistakeSplitRetryAt: number; mistakeSplitImmune: boolean; earlyBonusUntil?: number }
export interface AnswerRecord { questionId: string; correct: boolean; firstAttempt: boolean; responseMs: number; hintUsed: boolean }
export interface RemovedBubble { id: number; x: number; y: number }
export interface AnswerResult { correct: boolean; id: number; x: number; y: number; record: AnswerRecord; removed: RemovedBubble[]; doublePoints?: boolean; effect?: BubbleKind; levelUp?: {level: number; unlocked: BubbleKind[]} }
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
  freezeRemaining = 0;
  private nextId = 1;
  private accumulator = 0;
  private spawnClock = 0;
  private answerClock = 0;
  private blockedClock = 0;
  private practiceFeedback = 0;
  private dangerActive = false;
  private waveNumber = 0;
  private wave: {remaining: number; delay: number; hazardUsed: boolean; early: boolean} | null = null;
  private splitBursts: RemovedBubble[] = [];
  private readonly baseConfig: typeof LEVELS[number];

  constructor(readonly mode: Mode, readonly settings: Settings, seed = Date.now(), readonly learning: Learning = {}) {
    this.random = seededRandom(seed);
    this.baseConfig = LEVELS[Math.max(0, Math.min(4, Math.floor(settings.level || 1) - 1))];
    this.physics.setFallSpeedMultiplier(this.config.speed);
    this.spawn(180, 170); this.spawn(400, 290); this.spawn(620, 130);
  }
  get level() { return this.mode === 'endless' ? endlessLevel(this.correct) : Math.max(1, Math.min(5, Math.floor(this.settings.level || 1))); }
  get levelProgress() { return this.correct % 10; }
  get unlockedKinds() { return this.mode === 'endless' ? unlockedKinds(this.level) : []; }
  get config() { return this.mode === 'endless' ? endlessConfig(this.level) : this.baseConfig; }
  get remaining() { return this.mode === 'endless' ? Infinity : Math.max(0, WORLD.duration - this.elapsed); }
  /** Whether the physical scene is advancing, including brief wrong-answer growth. */
  get motionActive() { return this.status === 'playing' && !(this.mode === 'practice' && this.selected && this.practiceFeedback <= 0); }
  get spawnStatus(): {spawnRemaining: number; spawnProgress: number; spawnState: 'countdown' | 'thinking' | 'enough' | 'blocked' | 'frozen'; spawnCount: number; freezeRemaining: number; canDropEarly: boolean} {
    const interval = this.mode === 'practice' ? 2 : this.config.interval;
    const spawnRemaining = this.wave ? this.wave.delay : Math.max(0, interval - this.spawnClock);
    const spawnProgress = this.wave ? 1 - this.wave.delay / .3 : Math.max(0, Math.min(1, this.spawnClock / interval));
    const spawnState = this.freezeRemaining > 0 ? 'frozen'
      : this.mode === 'practice' && this.selected ? 'thinking'
      : this.mode === 'practice' && this.bubbles.size >= 4 ? 'enough'
      : this.blockedClock > 0 ? 'blocked' : 'countdown';
    const spawnCount = this.mode === 'endless' ? this.wave?.remaining ?? endlessWaveSize(this.level, this.waveNumber + 1) : 1;
    return {spawnRemaining, spawnProgress, spawnState, spawnCount, freezeRemaining: this.freezeRemaining, canDropEarly: this.canDropEarly};
  }
  get canDropEarly() {
    return this.mode === 'endless' && this.status === 'playing' && !this.wave
      && this.freezeRemaining === 0 && this.spawnClock + 1e-9 >= this.config.interval / 2
      && this.physics.findSpawnPosition(WORLD.radius, () => .5) !== null;
  }
  dropEarly(): boolean {
    return this.canDropEarly && this.startEndlessWave(true);
  }
  bonusSeconds(bubble: Bubble): number {
    // Infinity marks an early ball that has not entered the pickable area yet.
    const until = bubble.earlyBonusUntil;
    return until === undefined || until === Infinity ? 0 : Math.max(0, until - this.elapsed);
  }
  get selected() { return this.selectedId === null ? undefined : this.bubbles.get(this.selectedId); }
  mistakeState(bubble: Bubble | undefined = this.selected): MistakeState {
    if (!bubble) return 'none';
    if (bubble.pendingMistakeSplit) return 'pending';
    if (bubble.mistakeSplitImmune) return 'protected';
    return this.mode === 'endless' && this.level >= 10 && bubble.attempts >= 2 ? 'warning' : 'none';
  }
  consumeSplitBursts(): RemovedBubble[] {
    const bursts = this.splitBursts;
    this.splitBursts = [];
    return bursts;
  }
  spawn(x?: number, y = WORLD.radius + 4, kind?: BubbleKind): boolean {
    const position = x ?? this.physics.findSpawnPosition(WORLD.radius, this.random);
    if (position === null) return false;
    const chosen = kind ?? (this.mode === 'endless'
      ? chooseEndlessKind(this.level, this.random, [...this.bubbles.values()].map(b => b.kind), !this.wave?.hazardUsed)
      : this.mode === 'challenge' && this.random() < this.config.special ? 'grow' : 'normal');
    if ((chosen === 'split' || chosen === 'boss') && [...this.bubbles.values()].some(b => b.kind === chosen)) return false;
    const id = this.nextId;
    if (!this.physics.addBubble(id, position, y, WORLD.radius, chosen === 'fast' ? 1.6 : 1)) return false;
    this.nextId++;
    const bubble = this.makeBubble(id, chosen);
    if (this.wave?.early && chosen === 'normal') {
      bubble.earlyBonusUntil = this.physics.isPickable(id) ? this.elapsed + 10 : Infinity;
    }
    this.bubbles.set(id, bubble);
    if (this.wave && BUBBLE_INFO[chosen].role === 'hazard') this.wave.hazardUsed = true;
    return true;
  }
  private makeBubble(id: number, kind: BubbleKind): Bubble {
    return {id, question: makeQuestion(this.settings.pool, this.random, this.learning), special: kind === 'grow', kind, stagesRemaining: kind === 'boss' ? 2 : 1, born: this.elapsed, growAt: this.elapsed + 6, splitAt: this.elapsed + 8, targetRadius: WORLD.radius, attempts: 0, hintUsed: false, color: Math.floor(this.random() * 5), pendingMistakeSplit: false, mistakeSplitRetryAt: 0, mistakeSplitImmune: false};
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
  answer(value: number): AnswerResult | null {
    const bubble = this.selected;
    if (this.status !== 'playing' || !bubble || !Number.isInteger(value)) return null;
    const body = this.physics.getBubble(bubble.id);
    if (!body) return null;
    const correct = value === bubble.question.answer, previousLevel = this.level;
    const record: AnswerRecord = {questionId: bubble.question.id, correct, firstAttempt: bubble.attempts === 0, responseMs: Math.round(this.answerClock * 1000), hintUsed: bubble.hintUsed};
    this.records.push(record); bubble.attempts++; this.answerClock = 0;
    const result: AnswerResult = {correct, id: bubble.id, x: body.x, y: body.y, record, removed: []};
    if (correct) {
      bubble.pendingMistakeSplit = false; bubble.mistakeSplitRetryAt = 0;
      if (this.bonusSeconds(bubble) > 1e-9) result.doublePoints = true;
      this.correct++; this.combo++; this.score += result.doublePoints ? 20 : bubble.kind === 'gold' ? 30 : 10;
      if (bubble.kind === 'boss' && bubble.stagesRemaining > 1) {
        bubble.stagesRemaining--;
        bubble.question = this.nextBossQuestion(bubble.question);
        bubble.attempts = 0; bubble.hintUsed = false;
        result.effect = 'boss';
      } else {
        this.removeBubble(bubble.id, result.removed);
        if (BUBBLE_INFO[bubble.kind].role === 'benefit') {
          result.effect = bubble.kind;
          this.applyBenefit(bubble.kind, body.x, body.y, result.removed);
        }
      }
      if (this.mode === 'practice' && this.bubbles.size < 3) this.spawnClock = 2;
      if (this.mode === 'endless' && this.level > previousLevel) {
        result.levelUp = {level: this.level, unlocked: newlyUnlockedKinds(this.level)};
        // Keep the current countdown proportion when difficulty shortens it.
        this.spawnClock *= this.config.interval / endlessConfig(previousLevel).interval;
      }
    } else {
      this.incorrect++; this.combo = 0;
      if (!bubble.pendingMistakeSplit) {
        if (this.mode === 'endless' && this.level >= 10 && bubble.attempts >= 3 && !bubble.mistakeSplitImmune) {
          bubble.pendingMistakeSplit = true;
          this.tryMistakeSplit(bubble);
        } else {
          bubble.targetRadius = Math.min(WORLD.maxRadius, Math.max(body.radius, bubble.targetRadius) * 1.2);
          this.physics.growBubble(bubble.id, bubble.targetRadius);
        }
      }
      this.practiceFeedback = .65;
    }
    return result;
  }
  private tryMistakeSplit(bubble: Bubble) {
    const body = this.physics.getBubble(bubble.id);
    const childIds = [this.nextId, this.nextId + 1, this.nextId + 2];
    if (!body || !this.physics.splitBubbleInto(bubble.id, childIds, WORLD.radius)) {
      bubble.mistakeSplitRetryAt = this.elapsed + .5;
      return;
    }
    this.nextId += childIds.length;
    this.bubbles.delete(bubble.id);
    if (this.selectedId === bubble.id) this.selectedId = null;
    for (const id of childIds) {
      const child = this.makeBubble(id, 'normal');
      child.mistakeSplitImmune = true;
      this.bubbles.set(id, child);
    }
    this.splitBursts.push({id: bubble.id, x: body.x, y: body.y});
  }
  private nextBossQuestion(previous: Question): Question {
    for (let attempt = 0; attempt < 16; attempt++) {
      const next = makeQuestion(this.settings.pool, this.random, this.learning);
      if (next.id !== previous.id) return next;
    }
    // Even a degenerate RNG must produce a different, valid in-pool question.
    const a = previous.a, b = previous.b % 9 + 1, answer = a * b;
    const options = [...new Set([answer, answer + 1, answer + a, Math.max(1, answer - 1), answer + 2, answer + 3, answer + 4])].slice(0, 4);
    return {id: `mul:${a}:${b}`, a, b, answer, prompt: `${a} × ${b}`, options, hint: b <= 5 ? `把 ${b} 個 ${a} 加起來：${Array(b).fill(a).join('＋')}` : `先算 ${a} × ${b - 1}，再加一個 ${a}。`};
  }
  private removeBubble(id: number, removed?: RemovedBubble[]) {
    const body = this.physics.getBubble(id);
    if (body) removed?.push({id, x: body.x, y: body.y});
    this.physics.removeBubble(id); this.bubbles.delete(id);
    if (this.selectedId === id) this.selectedId = null;
  }
  private applyBenefit(kind: BubbleKind, x: number, y: number, removed: RemovedBubble[]) {
    if (kind === 'freeze') {this.freezeRemaining = 6; this.blockedClock = 0;}
    if (kind === 'shrink') for (const other of this.bubbles.values()) {
      other.targetRadius = WORLD.radius;
      this.physics.shrinkBubble(other.id, WORLD.radius);
    }
    if (kind === 'bomb') {
      const nearby = this.physics.getBubbles().filter(other => this.bubbles.get(other.id)?.kind !== 'boss' && Math.hypot(other.x - x, other.y - y) <= 180)
        .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y) || a.id - b.id).slice(0, 3);
      for (const other of nearby) this.removeBubble(other.id, removed);
    }
  }
  pause() { if (this.status === 'playing') { this.status = 'paused'; this.accumulator = 0; } }
  resume() { if (this.status === 'paused') { this.status = 'playing'; this.accumulator = 0; } }
  finish() { if (this.status === 'playing' || this.status === 'paused') this.status = 'finished'; }
  advance(delta: number) {
    if (this.status !== 'playing' || !Number.isFinite(delta) || delta <= 0) return;
    this.autoSelectOnlyBubble();
    const dt = Math.min(delta, .1);
    if (this.selected) this.answerClock += dt;
    if (this.mode === 'practice' && this.selected && this.practiceFeedback <= 0) return;
    this.accumulator += dt;
    while (this.accumulator >= 1 / 120 && this.status === 'playing') {
      this.accumulator -= 1 / 120;
      this.tick(1 / 120);
      if (this.mode === 'practice' && this.selected && this.practiceFeedback <= 0) {this.accumulator = 0; break;}
    }
  }
  private tick(dt: number) {
    this.practiceFeedback = Math.max(0, this.practiceFeedback - dt);
    this.physics.step(dt);
    this.autoSelectOnlyBubble();
    const freeze = this.mode === 'practice' && this.selected;
    if (!freeze) {
      this.elapsed += dt;
      if (this.mode === 'endless') this.advanceEndlessSpawn(dt);
      else {
        if (this.mode === 'challenge' || this.bubbles.size < 4) this.spawnClock += dt;
        const interval = this.mode === 'practice' ? 2 : this.config.interval;
        if (this.spawnClock >= interval && (this.mode === 'challenge' || this.bubbles.size < 4)) {
          if (this.spawn()) { this.spawnClock = 0; this.blockedClock = 0; }
          else this.blockedClock += dt;
        }
      }
      for (const bubble of [...this.bubbles.values()]) {
        if (bubble.earlyBonusUntil === Infinity && this.physics.isPickable(bubble.id)) {
          bubble.earlyBonusUntil = this.elapsed + 10;
        }
        if (bubble.pendingMistakeSplit) {
          if (this.elapsed >= bubble.mistakeSplitRetryAt) this.tryMistakeSplit(bubble);
          continue;
        }
        if (bubble.special && this.elapsed >= bubble.growAt) {
          const radius = this.physics.getBubble(bubble.id)?.radius ?? bubble.targetRadius;
          bubble.targetRadius = Math.min(WORLD.maxRadius, Math.max(radius, bubble.targetRadius) * 1.23);
          bubble.growAt += 6;
          this.physics.growBubble(bubble.id, bubble.targetRadius);
        }
        if (bubble.kind === 'split' && this.elapsed >= bubble.splitAt) {
          const first = this.nextId, second = first + 1;
          if (this.physics.splitBubble(bubble.id, first, second, WORLD.radius)) {
            this.nextId += 2; this.bubbles.delete(bubble.id);
            if (this.selectedId === bubble.id) this.selectedId = null;
            this.bubbles.set(first, this.makeBubble(first, 'normal'));
            this.bubbles.set(second, this.makeBubble(second, 'normal'));
          } else bubble.splitAt = this.elapsed + .5;
        }
      }
    }
    if (this.mode !== 'practice') {
      const top = Math.min(Infinity, ...this.physics.getBubbles()
        .filter(b => b.supported && this.elapsed - (this.bubbles.get(b.id)?.born ?? this.elapsed) > .65)
        .map(b => b.y - b.radius));
      if (this.blockedClock > 0 || top < WORLD.dangerY) this.dangerActive = true;
      else if (top >= WORLD.dangerY + 8) this.dangerActive = false;
      this.danger = this.dangerActive ? this.danger + dt : 0;
      if (this.danger >= WORLD.dangerSeconds) this.status = 'lost';
      else if (this.mode === 'challenge' && this.elapsed >= WORLD.duration) this.status = 'won';
    }
  }
  private advanceEndlessSpawn(dt: number) {
    // Blockage is a current geometry condition, not a debt of missed waves.
    if (this.blockedClock > 0 && this.physics.findSpawnPosition(WORLD.radius, () => .5) !== null) this.blockedClock = 0;
    if (this.freezeRemaining > 0) {this.freezeRemaining = Math.max(0, this.freezeRemaining - dt); return;}
    this.spawnClock += dt;
    if (!this.wave) {
      if (this.spawnClock >= this.config.interval) this.startEndlessWave(false, dt);
      return;
    }
    this.wave.delay = Math.max(0, this.wave.delay - dt);
    if (this.wave.delay === 0) this.emitEndlessBall(dt);
  }
  private startEndlessWave(early: boolean, blockedTime = 0): boolean {
    this.wave = {remaining: endlessWaveSize(this.level, this.waveNumber + 1), delay: 0, hazardUsed: false, early};
    const spawned = this.emitEndlessBall(blockedTime);
    if (spawned || !early) {
      this.spawnClock = 0;
      this.waveNumber++;
    }
    return spawned;
  }
  private emitEndlessBall(blockedTime: number): boolean {
    const wave = this.wave!;
    if (!this.spawn()) {
      this.blockedClock += blockedTime;
      this.wave = null; // No accumulating retry queue or burst when space returns.
      return false;
    }
    this.blockedClock = 0;
    wave.remaining--;
    if (wave.remaining <= 0) this.wave = null;
    else wave.delay = .3;
    return true;
  }
  private autoSelectOnlyBubble() {
    if (this.status !== 'playing' || this.selectedId !== null || this.bubbles.size !== 1) return;
    const id = this.bubbles.keys().next().value!;
    if (this.physics.isPickable(id)) this.select(id);
  }
  destroy() { this.physics.destroy(); this.bubbles.clear(); this.wave = null; this.splitBursts = []; this.status = 'finished'; }
}
