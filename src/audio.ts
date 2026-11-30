export class Sounds {
  enabled = true;
  private context?: AudioContext;
  unlock() { if (!this.enabled) return; this.context ??= new AudioContext(); void this.context.resume(); }
  play(kind: 'pop' | 'try' | 'win') {
    if (!this.enabled) return;
    this.unlock(); const c = this.context!;
    const notes = kind === 'win' ? [523, 659, 784] : kind === 'pop' ? [660, 880] : [330];
    notes.forEach((frequency, i) => {
      const osc = c.createOscillator(), gain = c.createGain(), start = c.currentTime + i * .09;
      osc.type = 'sine'; osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(.07, start + .015); gain.gain.exponentialRampToValueAtTime(.001, start + .18);
      osc.connect(gain); gain.connect(c.destination); osc.start(start); osc.stop(start + .2);
    });
  }
  suspend() { if (this.context) void this.context.suspend(); }
}
