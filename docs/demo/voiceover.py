"""Builds the narration + theme music for the demo videos. Run before build.mjs.

    ELEVENLABS_API_KEY=<your key> python3 docs/demo/voiceover.py [scene-id]

Voice: ElevenLabs text-to-speech with word timestamps. Needs ELEVENLABS_API_KEY in the environment. Set ELEVENLABS_VOICE_ID
to use another voice (the default voice must exist in your ElevenLabs account). Lines are cached in out/audio/.cache by
text, voice and model, so unchanged lines cost nothing on a re-run. Music: synthesized here with the stdlib, no samples.
Needs Python 3 (stdlib only), ffmpeg on PATH and node.
Writes docs/demo/out/audio/<scene>.m4a plus out/audio/timings.json (ms per step), which build.mjs uses for the MP4s.
"""

import base64
import hashlib
import json
import math
import os
import random
import subprocess
import sys
import urllib.error
import urllib.request
import wave
from pathlib import Path

DIR = Path(__file__).resolve().parent
OUT = DIR / "out" / "audio"
CACHE = OUT / ".cache"

VOICE = os.getenv("ELEVENLABS_VOICE_ID", "JYUzXNeyCPmymMkfcicu")
MODEL = "eleven_multilingual_v2"  # the flash models are a draft tier; this one sounds better for character voices
LEAD = 0.3  # seconds of silence before each line
TAIL = 0.5  # seconds of silence after the last word of a line
MUSIC_VOL = 0.55  # theme level before ducking under the voice

def synth(text, voice, model):
    """Returns (mp3 path, words) with words = [{word, start, end}] in seconds. Cached by (text, voice, model)."""
    key = hashlib.sha256(f"{text}\0{voice}\0{model}".encode()).hexdigest()[:24]
    mp3, words_json = CACHE / f"{key}.mp3", CACHE / f"{key}.json"
    if mp3.exists() and words_json.exists():
        return mp3, json.loads(words_json.read_text())
    api_key = os.getenv("ELEVENLABS_API_KEY") or sys.exit("Set ELEVENLABS_API_KEY in the environment.")
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps?output_format=mp3_44100_128",
        data=json.dumps({"text": text, "model_id": model}).encode(),
        headers={"xi-api-key": api_key, "Content-Type": "application/json"},
    )
    try:
        data = json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as e:
        sys.exit(f"ElevenLabs {e.code}: {e.read().decode()[:300]}")
    # Character-level alignment to word-level timings.
    al, words, cur, start, end = data["alignment"], [], "", 0, 0
    for ch, t0, t1 in zip(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"]):
        if ch.isspace():
            if cur:
                words.append({"word": cur, "start": start, "end": end})
                cur = ""
            continue
        if not cur:
            start = t0
        cur, end = cur + ch, t1
    if cur:
        words.append({"word": cur, "start": start, "end": end})
    CACHE.mkdir(parents=True, exist_ok=True)
    mp3.write_bytes(base64.b64decode(data["audio_base64"]))
    words_json.write_text(json.dumps(words))
    return mp3, words


# ---- music: heroic chiptune loop, 16 bars of 4/4 in C major ----
RATE, BPM = 44100, 116
EIGHTH = 60 / BPM / 2
CHORDS = ["C", "G", "Am", "F", "C", "G", "F", "G", "C", "G", "Am", "Em", "F", "C", "G", "G"]
TRIADS = {"C": (60, 64, 67), "G": (59, 62, 67), "Am": (57, 60, 64), "F": (60, 65, 69), "Em": (59, 64, 67)}
ROOTS = {"C": 36, "G": 43, "Am": 45, "F": 41, "Em": 40}
# (midi note or None, length in eighths), one list per bar
MELODY = [
    [(72, 3), (76, 1), (79, 4)], [(74, 2), (79, 2), (83, 4)], [(81, 3), (76, 1), (72, 2), (76, 2)], [(77, 2), (81, 2), (84, 4)],
    [(84, 3), (79, 1), (76, 2), (79, 2)], [(74, 3), (79, 1), (83, 2), (79, 2)], [(81, 2), (77, 2), (81, 2), (84, 2)], [(83, 2), (79, 2), (74, 2), (79, 2)],
    [(76, 2), (79, 2), (84, 4)], [(83, 3), (79, 1), (74, 4)], [(84, 2), (81, 2), (76, 4)], [(79, 3), (76, 1), (83, 4)],
    [(77, 2), (81, 2), (84, 2), (81, 2)], [(79, 2), (84, 2), (88, 2), (84, 2)], [(83, 2), (79, 2), (74, 2), (83, 2)], [(79, 6), (None, 2)],
]


def freq(m):
    return 440 * 2 ** ((m - 69) / 12)


def tone(buf, start, dur, m, vol, shape, duty=0.5):
    """Adds one note with a short attack and exponential decay. shape: square | tri."""
    f, n0, n = freq(m), int(start * RATE), int(dur * RATE)
    for i in range(min(n, len(buf) - n0)):
        ph = (i / RATE * f) % 1
        w = (1 if ph < duty else -1) if shape == "square" else 4 * abs(ph - 0.5) - 1
        buf[n0 + i] += w * vol * min(1, i / 200) * math.exp(-3 * i / n)


def noise(buf, start, dur, vol, rng):
    n0, n = int(start * RATE), int(dur * RATE)
    for i in range(min(n, len(buf) - n0)):
        buf[n0 + i] += rng.uniform(-1, 1) * vol * math.exp(-6 * i / n)


def kick(buf, start):
    n0, n = int(start * RATE), int(0.18 * RATE)
    for i in range(min(n, len(buf) - n0)):
        t = i / RATE
        buf[n0 + i] += math.sin(2 * math.pi * (50 * t + 90 * (1 - math.exp(-30 * t)) / 30)) * 0.5 * math.exp(-14 * t)


def make_theme(path):
    rng = random.Random(7)
    bars = len(CHORDS)
    buf = [0.0] * int(bars * 8 * EIGHTH * RATE)
    for b, chord in enumerate(CHORDS):
        t0, tri, root = b * 8 * EIGHTH, TRIADS[chord], ROOTS[chord]
        pos = 0
        for m, ln in MELODY[b]:
            if m:
                tone(buf, t0 + pos * EIGHTH, ln * EIGHTH * 0.95, m, 0.16, "square", 0.25)
            pos += ln
        for s in range(8):
            t = t0 + s * EIGHTH
            tone(buf, t, EIGHTH, tri[(0, 1, 2, 1, 0, 1, 2, 1)[s]] + 12, 0.06, "square", 0.125)  # arpeggio
            tone(buf, t, EIGHTH * 0.9, root + (12 if s in (2, 6) else 0), 0.26, "tri")  # driving bass
            noise(buf, t, 0.04, 0.05, rng)  # hat
            if s in (0, 4):
                kick(buf, t)
            if s in (2, 6):
                noise(buf, t, 0.12, 0.16, rng)  # snare
    peak = max(abs(x) for x in buf)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(int(x / peak * 0.9 * 32767).to_bytes(2, "little", signed=True) for x in buf))


def narration(scene):
    """Groups consecutive steps with the same caption. Returns [{text, first, last}] (step indexes)."""
    groups = []
    for i, step in enumerate(scene["steps"]):
        if groups and groups[-1]["text"] == step["say"]:
            groups[-1]["last"] = i
        else:
            groups.append({"text": step["say"], "first": i, "last": i})
    return groups


def build_scene(scene, theme):
    steps, groups = scene["steps"], narration(scene)
    ms = [s["ms"] for s in steps]
    clips = []
    for g in groups:
        mp3, words = synth(g["text"].replace("+", "plus"), VOICE, MODEL)
        need = round((LEAD + words[-1]["end"] + TAIL) * 1000)
        have = sum(ms[g["first"] : g["last"] + 1])
        ms[g["last"]] += max(0, need - have)  # stretch the group's last step so the line fits
        clips.append((mp3, sum(ms[: g["first"]]) + round(LEAD * 1000)))
    total = sum(ms) / 1000

    inputs = []
    for mp3, _ in clips:
        inputs += ["-i", str(mp3)]
    inputs += ["-stream_loop", "-1", "-i", str(theme)]
    n = len(clips)
    f = [f"[{i}:a]adelay={d}|{d}[v{i}]" for i, (_, d) in enumerate(clips)]
    f.append("".join(f"[v{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,asplit[voice][key]")
    f.append(f"[{n}:a]atrim=0:{total},volume={MUSIC_VOL},lowpass=f=6500,afade=t=in:d=1,afade=t=out:st={total - 2.5}:d=2.5[m]")
    f.append("[m][key]sidechaincompress=threshold=0.02:ratio=10:attack=30:release=500[md]")
    f.append(f"[voice]apad=whole_dur={total}[vp]")
    f.append("[vp][md]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5[out]")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(f), "-map", "[out]", "-t", str(total), "-c:a", "aac", "-b:a", "160k", str(OUT / f"{scene['id']}.m4a")],
        check=True,
    )
    print(f"{scene['id']}: {total:.1f}s")
    return ms


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    scenes = json.loads(subprocess.check_output(["node", "-e", "console.log(JSON.stringify(require('./scenes.js')))"], cwd=DIR))
    OUT.mkdir(parents=True, exist_ok=True)
    theme = OUT / "theme.wav"
    if not theme.exists():
        make_theme(theme)
    timings_file = OUT / "timings.json"
    timings = json.loads(timings_file.read_text()) if timings_file.exists() else {}
    for scene in scenes:
        if not only or scene["id"] == only:
            timings[scene["id"]] = build_scene(scene, theme)
    timings_file.write_text(json.dumps(timings))


main()
