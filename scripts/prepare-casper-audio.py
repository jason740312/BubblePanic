#!/usr/bin/env python3
"""Prepare game audio from the Casper asset IDs listed in docs/AUDIO.md.

Pass a folder containing zoomie.mp3, pop.mp3, fall.mp3, grow.mp3 and glint.mp3.
Requires FFmpeg, NumPy and SoundFile.
"""
import argparse
from pathlib import Path
import subprocess

import numpy as np
import soundfile as sf

RATE = 48000
OUTPUT = Path(__file__).resolve().parents[1] / 'public/audio'


def decode(path, channels):
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(path), '-ac', str(channels),
        '-ar', str(RATE), '-f', 'f32le', '-',
    ])
    return np.frombuffer(raw, dtype='<f4').reshape(-1, channels)


def sample(seconds):
    return round(seconds * RATE)


def write(name, samples):
    sf.write(OUTPUT / f'{name}.ogg', samples, RATE, format='OGG', subtype='VORBIS')
    decoded, rate = sf.read(OUTPUT / f'{name}.ogg', dtype='float32', always_2d=True)
    if rate != RATE or len(decoded) != len(samples) or not np.isfinite(decoded).all():
        raise ValueError(f'Unexpected decoded asset: {name}')
    if abs(decoded).max() >= 1:
        raise ValueError(f'Clipping in {name}')
    return decoded


def music(folder):
    raw = decode(folder / 'zoomie.mp3', 2)
    start, end, fade = map(sample, (28.75, 76.75, .5))
    loop = raw[start:end].copy()
    weight = (.5 - .5 * np.cos(np.linspace(0, np.pi, fade)))[:, None]
    loop[:fade] = loop[:fade] * weight + raw[end:end + fade] * (1 - weight)
    # Put the buffer wrap on a quiet sample transition in the original music,
    # away from the half-second musical blend.
    low, high = map(sample, (1.75, 2.25))
    distance = np.abs(np.diff(loop[low:high], axis=0)).max(axis=1)
    wrap = low + int(distance.argmin()) + 1
    loop = np.roll(loop, -wrap, axis=0)
    loop -= loop.mean(axis=0)
    loop *= .80 / abs(loop).max()
    decoded = write('zoomie-pizzicato-loop', loop)
    seam = float(abs(decoded[0] - decoded[-1]).max())
    near = np.vstack((decoded[-4800:], decoded[:4800]))
    energy = np.sqrt(np.mean(near.reshape(-1, 480, 2) ** 2, axis=(1, 2)))
    assert seam < np.percentile(abs(np.diff(near, axis=0)), 99)
    assert all(energy > .001)
    print(f'Music: {len(decoded)/RATE:.2f}s, wrap step {seam:.6f}, lowest nearby 10ms RMS {20*np.log10(energy.min()):.1f} dBFS')
    # Local audition file: one real buffer wrap in the middle.
    sf.write(folder / 'zoomie-wrap-preview.wav', np.vstack((decoded[-2 * RATE:], decoded[:2 * RATE])), RATE)


def effect(folder, name, start, end, fade_in, fade_out):
    clip = decode(folder / f'{name}.mp3', 1)[sample(start):sample(end)].copy()
    for edge, length in ((clip, fade_in), (clip[::-1], fade_out)):
        n = sample(length)
        edge[:n, 0] *= .5 - .5 * np.cos(np.linspace(0, np.pi, n))
    clip *= .8 / abs(clip).max()
    actual = write(f'casper-{name}', clip)
    print(f'{name}: {len(actual)/RATE:.3f}s, peak {abs(actual).max():.3f}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source_folder', type=Path)
    folder = parser.parse_args().source_folder
    music(folder)
    effect(folder, 'pop', .103, .267, .006, .035)
    effect(folder, 'fall', .40, .76, .045, .14)
    effect(folder, 'grow', 1.09, 1.66, .025, .12)
    effect(folder, 'glint', 0, .62, .014, .18)


if __name__ == '__main__':
    main()
