import type { CircleState } from './physics';
import { MotionAudioTracker } from './motion-audio';
import { LoopMusic, type MusicLoader } from './music';

type Source = OscillatorNode | AudioBufferSourceNode;
type Voice = { sources: Source[]; nodes: AudioNode[]; gain: GainNode; filter?: BiquadFilterNode; tone?: OscillatorNode; motionSample?: boolean };
type MotionKind = 'fall' | 'roll' | 'grow';

type Effect = 'pop' | 'fall' | 'grow' | 'glint';
type EffectLoader = (effect: Effect) => Promise<ArrayBuffer>;
const EFFECTS: Effect[] = ['pop', 'fall', 'grow', 'glint'];
const loadBundledEffect: EffectLoader = async effect => {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/casper-${effect}.ogg`);
  if (!response.ok) throw new Error('Sound effect unavailable');
  return response.arrayBuffer();
};

/** Offline samples and synthesized fallbacks share the same master and limiter. */
export class Sounds {
  enabled = true;
  private context?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private tracker = new MotionAudioTracker();
  private motion = new Map<MotionKind, Voice>();
  private cues = new Set<Voice>();
  private growthTime = 0;
  private effects = new Map<Effect, AudioBuffer>();
  private sampledMotion = new Set<MotionKind>();
  private gameplayActive = false;
  private music: LoopMusic;

  constructor(private readonly createContext: () => AudioContext = () => new AudioContext(), loadMusic?: MusicLoader, private readonly loadEffect: EffectLoader = loadBundledEffect) {
    this.music = new LoopMusic(loadMusic);
  }

  preloadMusic() { return this.music.preload(); }
  setGameplayActive(active: boolean) {
    this.gameplayActive = active;
    this.music.setPlaying(active && this.enabled);
  }
  stopMusic() { this.gameplayActive = false; this.music.stop(); }

  /** Call from a user gesture only. A denied/missing audio device never stops play. */
  unlock() {
    if (!this.enabled) return;
    try {
      if (!this.context || this.context.state === 'closed') {
        const c = this.context = this.createContext();
        const master = this.master = c.createGain();
        master.gain.value = 1.05;
        const limiter = c.createDynamicsCompressor();
        limiter.threshold.value = -14; limiter.knee.value = 12; limiter.ratio.value = 12;
        limiter.attack.value = .003; limiter.release.value = .15;
        master.connect(limiter); limiter.connect(c.destination);
        this.music.attach(c, limiter);
        this.prepareEffects(c);
        this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
        const data = this.noise.getChannelData(0);
        // Reusable deterministic noise keeps all effects bundled and offline.
        let seed = 183;
        for (let i = 0; i < data.length; i++) {seed = (1664525 * seed + 1013904223) >>> 0; data[i] = seed / 2147483648 - 1;}
      }
      this.music.setPlaying(this.gameplayActive && this.enabled);
      // Queue resume even while a prior suspend is settling, so a quick toggle
      // cannot leave a playing game with an accidentally suspended context.
      void this.context.resume().then(() => this.music.sync()).catch(() => {});
      if (this.context.state === 'running') this.music.sync();
    } catch { /* Audio is optional; the game remains usable without it. */ }
  }

  play(kind: 'pop' | 'try' | 'win' | 'bonus') {
    const c = this.context;
    if (!this.enabled || !c || c.state !== 'running') return;
    if (kind === 'pop' || kind === 'bonus') {
      this.music.duck('pop');
      if (!this.sampleCue('pop', .31)) {
        this.tone(740, 135, .145, .24);
        this.noiseCue(1450, 400, .035, .07);
      }
      if (kind === 'bonus' && !this.sampleCue('glint', .12, .06)) this.tone(784, 880, .15, .065, .06);
    } else if (kind === 'try') {
      this.tone(260, 220, .10, .035);
    } else {
      this.music.duck('win');
      [523, 659, 784].forEach((frequency, index) => this.tone(frequency, frequency, .18, .075, index * .09));
    }
  }

  updateMotion(balls: CircleState[], dt: number, active: boolean) {
    const c = this.context;
    const audible = active && this.enabled && c?.state === 'running';
    const levels = this.tracker.update(balls, dt, !!audible);
    if (!audible) { this.stopMotion(); return; }
    if (levels.land > 0) this.tone(260 + levels.land * 110, 100, .11, .035 + levels.land * .055);
    this.growthTime = levels.grow > 0 ? this.growthTime + dt : 0;
    this.motionVoice('fall', levels.fall);
    this.motionVoice('roll', levels.roll);
    this.motionVoice('grow', levels.grow);
  }

  /** New rounds/results/home discard motion history without cutting a pop/win cue. */
  resetMotion() { this.tracker.reset(); this.stopMotion(); }

  suspend() {
    this.music.setPlaying(false);
    this.resetMotion();
    // Stopping scheduled cues prevents old notes from replaying after a pause.
    for (const cue of [...this.cues]) this.dispose(cue);
    if (this.context?.state === 'running') void this.context.suspend().catch(() => {});
  }

  private motionVoice(kind: MotionKind, amount: number) {
    let voice = this.motion.get(kind);
    if (amount <= .008) {
      this.sampledMotion.delete(kind);
      if (voice) {this.dispose(voice); this.motion.delete(kind);}
      return;
    }
    if (this.sampledMotion.has(kind)) return;
    const c = this.context!;
    if (!voice && kind !== 'roll' && this.sampleCue(kind, (kind === 'fall' ? .115 : .15) * Math.max(.5, amount), 0, true)) {
      this.sampledMotion.add(kind);
      return;
    }
    if (!voice) {
      const gain = c.createGain(), filter = c.createBiquadFilter();
      const source = c.createBufferSource(); source.buffer = this.noise!; source.loop = true;
      filter.type = kind === 'roll' ? 'lowpass' : 'bandpass';
      filter.Q.value = kind === 'grow' ? 1.1 : .6;
      source.connect(filter); filter.connect(gain); gain.connect(this.master!); gain.gain.value = 0;
      voice = {sources: [source], nodes: [source, filter, gain], gain, filter};
      if (kind === 'grow') {
        const tone = c.createOscillator(), toneGain = c.createGain();
        tone.type = 'sine'; toneGain.gain.value = .45;
        tone.connect(toneGain); toneGain.connect(gain); tone.start();
        voice.sources.push(tone); voice.nodes.push(tone, toneGain); voice.tone = tone;
      }
      source.start(); this.motion.set(kind, voice);
    }
    const volume = kind === 'fall' ? .055 : kind === 'roll' ? .085 : .07;
    voice.gain.gain.setTargetAtTime(volume * amount, c.currentTime, .025);
    const frequency = kind === 'fall' ? 650 + 650 * amount : kind === 'roll' ? 180 + 180 * amount : 420 + Math.min(1.5, this.growthTime) * 300;
    voice.filter!.frequency.setTargetAtTime(frequency, c.currentTime, .035);
    voice.tone?.frequency.setTargetAtTime(180 + Math.min(1.5, this.growthTime) * 170, c.currentTime, .035);
  }

  private prepareEffects(context: AudioContext) {
    this.effects.clear();
    for (const effect of EFFECTS) {
      void Promise.resolve().then(() => this.loadEffect(effect)).then(bytes => context.decodeAudioData(bytes))
        .then(buffer => {
          if (this.context === context && buffer.duration > 0) this.effects.set(effect, buffer);
        }).catch(() => { /* The synthesized cues remain available. */ });
    }
  }

  private sampleCue(effect: Effect, volume: number, delay = 0, motionSample = false): boolean {
    const buffer = this.effects.get(effect);
    if (!buffer) return false;
    const c = this.context!;
    const source = c.createBufferSource(), gain = c.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain); gain.connect(this.master!);
    const voice = {sources: [source], nodes: [source, gain], gain, motionSample};
    this.cues.add(voice);
    source.onended = () => this.dispose(voice, false);
    source.start(c.currentTime + delay);
    return true;
  }

  private tone(from: number, to: number, duration: number, volume: number, delay = 0, type: OscillatorType = 'sine') {
    const c = this.context!, start = c.currentTime + delay;
    const source = c.createOscillator(), gain = c.createGain();
    source.type = type; source.frequency.setValueAtTime(from, start); source.frequency.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(volume, start + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(gain); gain.connect(this.master!);
    const voice = {sources: [source], nodes: [source, gain], gain};
    this.cues.add(voice); source.onended = () => this.dispose(voice, false);
    source.start(start); source.stop(start + duration + .01);
  }

  private noiseCue(from: number, to: number, duration: number, volume: number) {
    const c = this.context!, start = c.currentTime;
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = this.noise!; filter.type = 'bandpass'; filter.Q.value = .8;
    filter.frequency.setValueAtTime(from, start); filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(volume, start); gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(filter); filter.connect(gain); gain.connect(this.master!);
    const voice = {sources: [source], nodes: [source, filter, gain], gain};
    this.cues.add(voice); source.onended = () => this.dispose(voice, false);
    source.start(start); source.stop(start + duration);
  }

  private stopMotion() {
    for (const voice of this.motion.values()) this.dispose(voice);
    this.motion.clear(); this.growthTime = 0;
    if (this.sampledMotion.size || this.cues.size) {
      for (const cue of this.cues) if (cue.motionSample) this.dispose(cue);
    }
    this.sampledMotion.clear();
  }

  private dispose(voice: Voice, stop = true) {
    for (const source of voice.sources) {
      source.onended = null;
      if (stop) {try {source.stop();} catch { /* Already ended. */ }}
    }
    for (const node of voice.nodes) node.disconnect();
    this.cues.delete(voice);
  }
}
