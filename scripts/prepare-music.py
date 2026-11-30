#!/usr/bin/env python3
"""Rebuild the selected Steady Pulse loop from the user-provided original.

Requires ffmpeg, numpy, soundfile, matplotlib. Example:
    python scripts/prepare-music.py /path/to/Steady\ Pulse.m4a

The source remains untouched. Private intermediates and plots stay in .local/.
The selection is specific to this recording; changing input requires a new
musical-boundary analysis, not just retaining these timestamps.
"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import subprocess

import numpy as np
import soundfile as sf

RATE = 48000
START_SAMPLE = 568162    # 11.836708333 s
END_SAMPLE = 3192441     # 66.509187500 s, approximately 24 bars later
FADE_SAMPLES = 109355    # 2.278229167 s, approximately one bar
ROTATION_SAMPLES = -876 # -18.25 ms: move the boundary to a quiet stereo crossing


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def db(value):
    return float(20 * np.log10(max(float(value), 1e-12)))


def stable_ogg_serial(path):
    """Normalize the random Ogg serial and recompute page CRCs, not audio data."""
    data = bytearray(Path(path).read_bytes())
    table = []
    for value in range(256):
        crc = value << 24
        for _ in range(8):
            crc = ((crc << 1) ^ (0x04C11DB7 if crc & 0x80000000 else 0)) & 0xFFFFFFFF
        table.append(crc)
    offset = 0
    while offset < len(data):
        if data[offset:offset + 4] != b'OggS':
            raise ValueError('Invalid Ogg page boundary')
        segments = data[offset + 26]
        size = 27 + segments + sum(data[offset + 27:offset + 27 + segments])
        data[offset + 14:offset + 18] = (0x42554242).to_bytes(4, 'little')
        data[offset + 22:offset + 26] = bytes(4)
        crc = 0
        for value in data[offset:offset + size]:
            crc = ((crc << 8) ^ table[((crc >> 24) & 255) ^ value]) & 0xFFFFFFFF
        data[offset + 22:offset + 26] = crc.to_bytes(4, 'little')
        offset += size
    Path(path).write_bytes(data)


def metrics(x, rate):
    steps = np.diff(x, axis=0)
    near = np.concatenate((steps[-4800:], steps[:4800]))
    windows = x[:len(x) // 480 * 480].reshape(-1, 480, 2)
    rms10 = np.sqrt(np.mean(windows * windows, axis=(1, 2)))
    seam = x[0] - x[-1]
    return {
        'sample_rate': rate, 'channels': x.shape[1], 'samples': len(x),
        'duration_seconds': len(x) / rate,
        'peak_linear': float(abs(x).max()), 'peak_dbfs': db(abs(x).max()),
        'rms_linear': float(np.sqrt(np.mean(x * x))),
        'rms_dbfs': db(np.sqrt(np.mean(x * x))),
        'seam_step_per_channel': seam.tolist(),
        'seam_max_step': float(abs(seam).max()),
        'seam_step_dbfs': db(abs(seam).max()),
        'near_seam_sample_step_p99': float(np.percentile(abs(near), 99)),
        'minimum_10ms_rms_dbfs': db(rms10.min()),
        'silent_10ms_windows_below_minus60dbfs': int((rms10 < .001).sum()),
        'finite_samples': bool(np.isfinite(x).all()),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    scratch = repo / '.local'
    assets = repo / 'public/audio'
    scratch.mkdir(exist_ok=True)
    assets.mkdir(parents=True, exist_ok=True)
    original = scratch / 'music-original.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(args.source),
                    '-map_metadata', '-1', '-ar', str(RATE), '-ac', '2',
                    '-c:a', 'pcm_f32le', str(original)], check=True)
    x, sr = sf.read(original, dtype='float32')
    if sr != RATE or len(x) < END_SAMPLE + FADE_SAMPLES:
        raise ValueError('Source dimensions do not match the analyzed recording.')
    head = x[START_SAMPLE:START_SAMPLE + FADE_SAMPLES]
    tail = x[END_SAMPLE:END_SAMPLE + FADE_SAMPLES]
    correlation = float(np.sum(head * tail) / np.sqrt(np.sum(head * head) * np.sum(tail * tail)))
    t = np.linspace(0, 1, FADE_SAMPLES, dtype=np.float64)[:, None]
    theta = (.5 - .5 * np.cos(np.pi * t)) * np.pi / 2
    wa, wb = np.sin(theta), np.cos(theta)
    # Equal-power blend corrected for the measured positive correlation.
    # Zero-slope endpoints avoid introducing a gain-envelope corner.
    compensation = 1 / np.sqrt(wa * wa + wb * wb + 2 * max(0, correlation) * wa * wb)
    loop = x[START_SAMPLE:END_SAMPLE].copy()
    loop[:FADE_SAMPLES] = (head * wa + tail * wb) * compensation
    loop -= loop.mean(axis=0)
    reference = scratch / 'music-loop-reference.wav'
    sf.write(reference, loop, sr, subtype='PCM_24')
    loop, _ = sf.read(reference, dtype='float32')
    loop = np.roll(loop, -ROTATION_SAMPLES, axis=0)
    sf.write(reference, loop, sr, subtype='PCM_24')
    output = assets / 'steady-pulse-loop.ogg'
    sf.write(output, loop, sr, format='OGG', subtype='VORBIS')
    stable_ogg_serial(output)
    decoded, rate = sf.read(output, dtype='float32')
    # Granule position must preserve the exact playable period without padding.
    assert len(decoded) == END_SAMPLE - START_SAMPLE
    result = metrics(decoded, rate)
    assert result['finite_samples'] and result['peak_linear'] < 1
    assert result['silent_10ms_windows_below_minus60dbfs'] == 0
    assert result['seam_max_step'] < result['near_seam_sample_step_p99']
    # Three real loop boundaries; the cut between each short excerpt is outside
    # the marked center. This audition file is deliberately not packaged.
    excerpt = np.concatenate((decoded[-2 * sr:], decoded[:3 * sr]))
    preview = np.concatenate([excerpt, np.zeros((sr // 2, 2), dtype='float32')] * 3)
    sf.write(scratch / 'music-loop-seams-preview.wav', preview, sr, subtype='PCM_16')
    report = {
        'source': {'filename': args.source.name, 'sha256': sha(args.source),
                   'container_duration_seconds': 73.24,
                   'decoded_duration_seconds': len(x) / sr,
                   'sample_rate': sr, 'channels': 2,
                   'provenance': 'Music file supplied by the user for this game.'},
        'selection': {
            'estimated_bpm': 105.345,
            'method': 'Spectral-onset periodicity, comparing aligned one-bar chroma/onset windows at 16- and 24-bar distances; then stereo waveform correlation and quiet-boundary search.',
            'stable_body_reason': 'First approximately 8 seconds build in energy; the final approximately 2 seconds fade out. Both are excluded.',
            'main_start_sample': START_SAMPLE, 'main_end_sample': END_SAMPLE,
            'main_start_seconds': START_SAMPLE / sr, 'main_end_seconds': END_SAMPLE / sr,
            'tail_source_end_seconds': (END_SAMPLE + FADE_SAMPLES) / sr,
            'approximate_bars': 24,
            'aligned_chroma_similarity': .9196,
            'aligned_onset_correlation': .7531,
            'crossfade_samples': FADE_SAMPLES, 'crossfade_seconds': FADE_SAMPLES / sr,
            'crossfade_waveform_correlation': correlation,
            'crossfade_method': 'Raised-cosine progress, correlation-compensated equal-power stereo crossfade; no added silence.',
            'circular_rotation_samples': ROTATION_SAMPLES,
            'circular_rotation_seconds': ROTATION_SAMPLES / sr,
            'playback': 'Loop the complete decoded AudioBuffer from 0 to duration. No guard region or loop metadata required.',
        },
        'asset': {'path': 'public/audio/steady-pulse-loop.ogg', 'bytes': output.stat().st_size,
                  'sha256': sha(output), 'codec': 'Vorbis', **result},
        'validation_scope': 'Objective waveform, rhythm and codec round-trip analysis; no claim of human audition or physical-tablet speaker testing.',
    }
    (repo / 'docs/audio-loop-analysis.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    os.environ.setdefault('MPLCONFIGDIR', str(scratch / 'matplotlib'))
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(3, 1, figsize=(13, 9), constrained_layout=True)
    block = 480
    count = len(x) // block
    rms = np.sqrt(np.mean(x[:count * block].reshape(-1, block, 2) ** 2, axis=(1, 2)))
    axes[0].plot(np.arange(count) * .01, 20 * np.log10(rms + 1e-8), color='#8774b1', lw=.7)
    axes[0].axvspan(START_SAMPLE / sr, END_SAMPLE / sr, color='#a7d1c0', alpha=.3, label='Selected 24-bar body')
    axes[0].axvspan(END_SAMPLE / sr, (END_SAMPLE + FADE_SAMPLES) / sr, color='#efc875', alpha=.5, label='Tail for crossfade')
    axes[0].set(title='Steady Pulse: source energy and selected loop', xlabel='Source time / seconds', ylabel='10 ms RMS / dBFS', ylim=(-65, -10))
    axes[0].legend(loc='lower center', ncol=2)
    count = len(decoded) // block
    peaks = np.max(abs(decoded[:count * block].reshape(-1, block, 2)), axis=(1, 2))
    axes[1].fill_between(np.arange(count) * .01, -peaks, peaks, color='#8abda9', alpha=.8)
    axes[1].axvspan(-ROTATION_SAMPLES / sr, (FADE_SAMPLES - ROTATION_SAMPLES) / sr, color='#efc875', alpha=.5, label='One-bar blended transition')
    axes[1].set(title=f'Final decoded loop: {len(decoded) / sr:.6f} s, no silent gap', xlabel='Loop time / seconds', ylabel='Peak amplitude', ylim=(-.7, .7))
    axes[1].legend(loc='upper right')
    n = round(.006 * sr)
    seam = np.concatenate((decoded[-n:], decoded[:n]))
    timeline = np.arange(-n, n) * 1000 / sr
    axes[2].plot(timeline, seam[:, 0], label='Left', lw=1.1, color='#7964a6')
    axes[2].plot(timeline, seam[:, 1], label='Right', lw=1.1, color='#c88e60')
    axes[2].axvline(0, color='#555', lw=.9, ls='--')
    axes[2].set(title=f'Actual Vorbis wrap: max sample step {result["seam_max_step"]:.5f} ({result["seam_step_dbfs"]:.1f} dBFS)', xlabel='Time around repeat boundary / milliseconds', ylabel='Amplitude')
    axes[2].legend(loc='upper right')
    fig.savefig(scratch / 'music-loop-waveform.png', dpi=150)
    print(json.dumps(report['asset'], indent=2))


if __name__ == '__main__':
    main()
