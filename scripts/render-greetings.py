#!/usr/bin/env python3
"""Render the English NPC lines in src/greetings.json.

Requires kokoro-onnx (tested with 0.3.9), FFmpeg and the Kokoro v1.0 files
in ~/.local/share/kokoro-tts or KOKORO_DIR. Run without arguments for all
speakers, or specify the speaker keys to update, e.g. sailor guide.
"""
import argparse
import json
import os
import re
import subprocess
from pathlib import Path

import onnxruntime as ort
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parents[1]
MODELS = Path(os.environ.get("KOKORO_DIR", "~/.local/share/kokoro-tts")).expanduser()
OUTPUT = ROOT / "public" / "voices"


def main():
    speakers = json.loads((ROOT / "src/greetings.json").read_text(encoding="utf-8"))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--missing", action="store_true", help="Render only new clips and keep existing MP3s.")
    parser.add_argument("speakers", nargs="*")
    args = parser.parse_args()
    selected = args.speakers or speakers.keys()
    ids = [line["id"] for speaker in speakers.values() for line in speaker["lines"]]
    if len(set(ids)) != len(ids) or not all(re.fullmatch(r"[a-z0-9-]+", key) for key in ids):
        parser.error("Each clip needs a unique lowercase slug.")
    if unknown := set(selected) - speakers.keys():
        parser.error(f"Unknown speakers: {sorted(unknown)}")
    jobs = []
    for key in selected:
        speaker = speakers[key]
        for line in speaker["lines"]:
            clip = OUTPUT / f"{line['id']}.mp3"
            if not args.missing or not clip.exists():
                jobs.append((speaker, line["en"], clip))
    if not jobs:
        print("No new greetings to render.")
        return

    # Keep the offline render from occupying every core on the machine.
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(MODELS / "kokoro-v1.0.onnx"), options,
                                   providers=["CPUExecutionProvider"])
    kokoro = Kokoro.from_session(session, str(MODELS / "voices-v1.0.bin"))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for speaker, text, clip in jobs:
        voice = speaker["voice"]
        lang = {"a": "en-us", "b": "en-gb"}[voice[0]]
        samples, rate = kokoro.create(text, voice, speed=speaker.get("speed", 1), lang=lang)
        # Isolated peaks over 20 dB above RMS can make a whole line too quiet.
        # Limit these transients to +18 dB before matching speech loudness.
        rms = float((samples ** 2).mean()) ** 0.5
        limiter = ""
        if abs(samples).max() > rms * 10:
            limit = min(1, max(0.0625, rms * 8))
            limiter = f"alimiter=limit={limit}:level=0:latency=1,"
        # Only publish complete files so an interrupted --missing run can resume.
        pending = clip.with_suffix(".pending.mp3")
        try:
            # Match the vocabulary clips' loudness and pad short consonants.
            subprocess.run([
                "ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate),
                "-ac", "1", "-i", "pipe:0", "-af",
                f"{limiter}loudnorm=I=-18:TP=-2:LRA=7,aresample={rate},adelay=55,apad=pad_dur=0.12",
                "-c:a", "libmp3lame", "-b:a", "80k", str(pending),
            ], input=samples.astype("<f4").tobytes(), check=True)
            pending.replace(clip)
        finally:
            pending.unlink(missing_ok=True)
        print(f"{clip.name} ({voice}, {len(samples) / rate:.2f}s of speech)", flush=True)


if __name__ == "__main__":
    main()
