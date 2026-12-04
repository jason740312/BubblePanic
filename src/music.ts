export type MusicLoader = () => Promise<ArrayBuffer>;
const loadBundledMusic: MusicLoader = async () => {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/zoomie-pizzicato-loop.ogg`);
  if (!response.ok) throw new Error('Background music is unavailable');
  return response.arrayBuffer();
};

/** One decoded buffer and one sample-accurate looping source, with resumable offset. */
export class LoopMusic {
  private context?: AudioContext;
  private gain?: GainNode;
  private source?: AudioBufferSourceNode;
  private buffer?: AudioBuffer;
  private data?: Promise<ArrayBuffer | undefined>;
  private decoding?: Promise<void>;
  private wanted = false;
  private offset = 0;
  private startedAt = 0;
  private readonly volume = .115;

  constructor(private readonly load: MusicLoader = loadBundledMusic) {}

  /** Fetch without a gesture; if a context is attached, also await its decode. */
  preload(): Promise<void> { return this.bytes().then(() => {this.prepare(); return this.decoding;}); }

  attach(context: AudioContext, destination: AudioNode) {
    if (this.context !== context) {
      this.pauseSource(); this.gain?.disconnect();
      this.context = context; this.buffer = undefined; this.decoding = undefined;
      this.gain = context.createGain(); this.gain.gain.value = 0;
      this.gain.connect(destination);
    }
    this.prepare();
  }

  setPlaying(wanted: boolean) {
    this.wanted = wanted;
    if (!wanted) this.pauseSource();
    else {this.prepare(); this.startIfReady();}
  }

  /** Call after a gesture-driven AudioContext.resume resolves. */
  sync() { this.startIfReady(); }

  stop() { this.wanted = false; this.pauseSource(); this.offset = 0; }

  duck(kind: 'pop' | 'win') {
    const c = this.context, gain = this.gain?.gain;
    if (!this.source || !c || !gain) return;
    const now = c.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(this.volume * .28, now, .012);
    gain.setTargetAtTime(this.volume, now + (kind === 'pop' ? .2 : .45), .16);
  }

  private bytes(): Promise<ArrayBuffer | undefined> {
    return this.data ??= this.load().catch(() => {this.data = undefined; return undefined;});
  }

  private prepare() {
    const c = this.context;
    if (!c || this.buffer || this.decoding) return;
    this.decoding = this.bytes().then(async data => {
      if (!data || this.context !== c) return;
      const buffer = await c.decodeAudioData(data.slice(0));
      if (this.context !== c || !Number.isFinite(buffer.duration) || buffer.duration <= 0) return;
      this.buffer = buffer;
      this.startIfReady();
    }).catch(() => {
      // Missing/unsupported audio must never block the offline game.
    }).finally(() => {if (this.context === c) this.decoding = undefined;});
  }

  private startIfReady() {
    const c = this.context, gain = this.gain, buffer = this.buffer;
    if (!this.wanted || !c || c.state !== 'running' || !gain || !buffer || this.source) return;
    this.offset %= buffer.duration;
    const source = c.createBufferSource(); source.buffer = buffer;
    source.loop = true; source.loopStart = 0; source.loopEnd = buffer.duration;
    source.connect(gain);
    gain.gain.cancelScheduledValues(c.currentTime);
    gain.gain.setValueAtTime(0, c.currentTime);
    gain.gain.setTargetAtTime(this.volume, c.currentTime, .06);
    this.startedAt = c.currentTime; this.source = source;
    source.start(c.currentTime, this.offset);
  }

  private pauseSource() {
    if (!this.source) return;
    const source = this.source;
    if (this.context && this.buffer) {
      this.offset = (this.offset + Math.max(0, this.context.currentTime - this.startedAt)) % this.buffer.duration;
    }
    this.source = undefined;
    source.stop(); source.disconnect();
    if (this.context && this.gain) {
      this.gain.gain.cancelScheduledValues(this.context.currentTime);
      this.gain.gain.setValueAtTime(0, this.context.currentTime);
    }
  }
}
