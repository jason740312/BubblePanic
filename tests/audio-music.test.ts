import { describe, expect, it, vi } from 'vitest';
import { LoopMusic } from '../src/music';

class Param {
  value = 0; cancelScheduledValues = vi.fn(); setValueAtTime = vi.fn(); setTargetAtTime = vi.fn();
}
class Node {
  gain = new Param(); connect = vi.fn(); disconnect = vi.fn(); start = vi.fn(); stop = vi.fn();
  loop = false; loopStart = -1; loopEnd = -1;
}
class Context {
  state = 'running'; currentTime = 0; sources: Node[] = [];
  decodeAudioData = vi.fn(async () => ({duration: 10}));
  createGain = () => new Node();
  createBufferSource = () => {const n = new Node(); this.sources.push(n); return n;};
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {resolve = r;}); return {promise, resolve};
}
const attach = (music: LoopMusic, context: Context) => music.attach(context as unknown as AudioContext, new Node() as unknown as AudioNode);

describe('sample-accurate background loop lifecycle', () => {
  it('fetches and decodes once, loops within the decoded samples, and resumes at a wrapped offset', async () => {
    const load = vi.fn(async () => new ArrayBuffer(8)), music = new LoopMusic(load), context = new Context();
    await music.preload(); expect(load).toHaveBeenCalledOnce(); expect(context.decodeAudioData).not.toHaveBeenCalled();
    attach(music, context); music.setPlaying(true); await music.preload();
    music.setPlaying(true); music.sync();
    expect(load).toHaveBeenCalledOnce(); expect(context.decodeAudioData).toHaveBeenCalledOnce(); expect(context.sources).toHaveLength(1);
    const first = context.sources[0]; expect(first.loop).toBe(true); expect(first.loopStart).toBe(0); expect(first.loopEnd).toBe(10);
    expect(first.start).toHaveBeenCalledWith(0, 0);
    context.currentTime = 23.4; music.setPlaying(false);
    expect(first.stop).toHaveBeenCalledOnce(); expect(first.disconnect).toHaveBeenCalledOnce();
    context.currentTime = 100; music.setPlaying(true);
    expect(context.sources[1].start.mock.calls[0][1]).toBeCloseTo(3.4);
    music.stop(); context.currentTime = 102; music.setPlaying(true);
    expect(context.sources[2].start).toHaveBeenCalledWith(102, 0);
    expect(context.sources.slice(0, 2).every(source => source.stop.mock.calls.length === 1)).toBe(true);
  });

  it('does not start a late file load after home or a pause', async () => {
    const pending = deferred<ArrayBuffer>(), music = new LoopMusic(() => pending.promise), context = new Context();
    attach(music, context); music.setPlaying(true); music.stop();
    pending.resolve(new ArrayBuffer(8)); await music.preload();
    expect(context.sources).toHaveLength(0);
    music.setPlaying(true); expect(context.sources).toHaveLength(1);
    music.setPlaying(false); music.sync(); expect(context.sources).toHaveLength(1);
  });

  it('does not start a late decode after mute, and never resumes the AudioContext by itself', async () => {
    const pending = deferred<{duration: number}>(), music = new LoopMusic(async () => new ArrayBuffer(8)), context = new Context();
    context.decodeAudioData.mockImplementation(() => pending.promise);
    attach(music, context); music.setPlaying(true); await Promise.resolve();
    music.setPlaying(false); context.state = 'suspended'; pending.resolve({duration: 10}); await music.preload();
    expect(context.sources).toHaveLength(0);
    music.setPlaying(true); expect(context.sources).toHaveLength(0);
    context.state = 'running'; music.sync(); expect(context.sources).toHaveLength(1);
  });

  it('treats a failed/unsupported track as optional while allowing a later retry', async () => {
    const load = vi.fn<() => Promise<ArrayBuffer>>().mockRejectedValueOnce(new Error('Missing')).mockResolvedValue(new ArrayBuffer(8));
    const music = new LoopMusic(load), context = new Context();
    await expect(music.preload()).resolves.toBeUndefined();
    attach(music, context); music.setPlaying(true); await music.preload();
    expect(context.sources).toHaveLength(1);
  });
});
