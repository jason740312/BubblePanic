import { describe, expect, it, vi } from 'vitest';
import { Sounds } from '../src/audio';
import type { CircleState } from '../src/physics';

// Observe native-node ownership and scheduling. Signal output needs a real
// browser AudioContext; this test double does not claim to measure sound quality.
class Param {
  value = 0;
  setValueAtTime = vi.fn(); linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn(); setTargetAtTime = vi.fn();
  cancelScheduledValues = vi.fn();
}
class Node {
  gain = new Param(); frequency = new Param(); Q = new Param();
  threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param();
  connect = vi.fn(); disconnect = vi.fn(); start = vi.fn(); stop = vi.fn();
  onended: (() => void) | null = null;
}
class Context {
  state = 'suspended'; currentTime = 0; sampleRate = 44100; destination = new Node();
  sources: Node[] = [];
  resume = vi.fn(async () => {this.state = 'running';});
  suspend = vi.fn(async () => {this.state = 'suspended';});
  createGain = () => new Node(); createBiquadFilter = () => new Node(); createDynamicsCompressor = () => new Node();
  createBuffer = () => ({getChannelData: () => new Float32Array(44100)});
  decodeAudioData = vi.fn(async () => ({duration: 10}));
  createOscillator = () => {const n = new Node(); this.sources.push(n); return n;};
  createBufferSource = () => {const n = new Node(); this.sources.push(n); return n;};
}
const ball = (y: number): CircleState => ({id: 1, x: 100, y, radius: 50, vx: 0, vy: 300, supported: false});
const setup = () => {const context = new Context(); return {context, sounds: new Sounds(() => context as unknown as AudioContext, async () => new ArrayBuffer(8))};};

describe('sound lifecycle', () => {
  it('uses one sound toggle for music and effects, keeping the music position across mute', async () => {
    const {context, sounds} = setup(); sounds.setGameplayActive(true); sounds.unlock(); await sounds.preloadMusic();
    const first = context.sources[0]; expect(first.start).toHaveBeenCalledWith(0, 0);
    context.currentTime = 3.5; sounds.enabled = false; sounds.suspend();
    expect(first.stop).toHaveBeenCalledOnce();
    context.currentTime = 20; sounds.enabled = true; sounds.unlock(); await Promise.resolve();
    expect(context.sources).toHaveLength(2); expect(context.sources[1].start).toHaveBeenCalledWith(20, 3.5);
    sounds.stopMusic(); sounds.unlock(); await Promise.resolve();
    expect(context.sources).toHaveLength(2); expect(context.sources[1].disconnect).toHaveBeenCalledOnce();
  });
  it('does not unlock from animation frames; stopping motion preserves the answer pop', () => {
    const {context, sounds} = setup();
    sounds.updateMotion([ball(100)], 1 / 60, true); sounds.play('pop');
    expect(context.resume).not.toHaveBeenCalled(); expect(context.sources).toHaveLength(0);
    sounds.unlock(); sounds.updateMotion([ball(100)], 1 / 60, true); sounds.updateMotion([ball(105)], 1 / 60, true);
    const motion = context.sources[0]; expect(motion.start).toHaveBeenCalledOnce();
    sounds.play('pop'); const cues = context.sources.slice(1);
    expect(cues).toHaveLength(2);
    sounds.updateMotion([ball(105)], 1 / 60, false);
    expect(motion.stop).toHaveBeenCalledOnce(); expect(motion.disconnect).toHaveBeenCalledOnce();
    // Cue sources have a scheduled stop, but reset must not add an early stop.
    for (const cue of cues) expect(cue.stop).toHaveBeenCalledOnce();
    for (const cue of cues) {cue.onended?.(); expect(cue.disconnect).toHaveBeenCalledOnce();}
    expect(context.resume).toHaveBeenCalledOnce();
  });

  it('uses bundled audio for a bonus pop and cancels its delayed sparkle on pause', async () => {
    const context = new Context();
    const loadEffect = vi.fn(async () => new ArrayBuffer(8));
    const sounds = new Sounds(() => context as unknown as AudioContext, undefined, loadEffect);
    sounds.unlock();
    await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(4));
    sounds.play('bonus');
    expect(context.sources).toHaveLength(2);
    expect(context.sources[0].start).toHaveBeenCalledWith(0);
    expect(context.sources[1].start).toHaveBeenCalledWith(.06);
    sounds.suspend();
    for (const source of context.sources) expect(source.stop).toHaveBeenCalledOnce();
  });

  it('cancels scheduled notes at pause/mute and never replays them on resume', () => {
    const {context, sounds} = setup(); sounds.unlock(); sounds.play('win');
    const cues = context.sources.slice(); expect(cues).toHaveLength(3);
    sounds.enabled = false; sounds.suspend();
    for (const cue of cues) {expect(cue.stop).toHaveBeenCalledTimes(2); expect(cue.disconnect).toHaveBeenCalledOnce();}
    sounds.updateMotion([ball(100)], 1 / 60, true); sounds.play('pop');
    expect(context.sources).toHaveLength(3); expect(context.resume).toHaveBeenCalledOnce();
    sounds.enabled = true; sounds.unlock(); expect(context.sources).toHaveLength(3);
    sounds.resetMotion(); sounds.resetMotion();
  });

  it('remains usable when the audio device is missing or resume is denied', async () => {
    const unavailable = new Sounds(() => {throw new Error('No audio device');});
    expect(() => {unavailable.unlock(); unavailable.play('pop'); unavailable.updateMotion([], .016, true); unavailable.suspend();}).not.toThrow();
    const {context, sounds} = setup(); context.resume.mockImplementation(async () => {throw new Error('Autoplay denied');});
    sounds.unlock(); await Promise.resolve();
    sounds.updateMotion([ball(100)], 1 / 60, true); sounds.play('pop');
    expect(context.sources).toHaveLength(0);
  });
});
