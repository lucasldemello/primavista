"""Download University of Iowa arco/mf chromatic recordings and extract all 29 first-position notes (MIDI 55..83)."""
import argparse
import json
import pathlib
import subprocess
import tempfile
import time
import urllib.request

import librosa
import numpy as np

BASE = "https://theremin.music.uiowa.edu/sound%20files/MIS/Strings/violin2012/"

# Todas as 29 notas da 1ª posição (Sol3 = 55 até Si5 = 83)
# Nota: alguns arquivos individuais da Univ. of Iowa têm segmentos curtos ou vibrato amplo;
# usamos tolerância de 0.47 semitom (sem invadir notas vizinhas) e fallback para C4B5 quando necessário.
SOURCES = [
    ("G", "G3B3", list(range(55, 60))),   # Sol3 .. Si3
    ("G", "C4B5", [60, 61, 68]),          # Dó4, Dó#4, Sol#4 (fallback garantido)
    ("D", "D4B4", list(range(62, 68))),   # Ré4 .. Sol4
    ("A", "A4B4", list(range(69, 72))),   # Lá4 .. Si4
    ("A", "C5B5", list(range(72, 76))),   # Dó5 .. Ré#5
    ("E", "E5B5", list(range(76, 84))),   # Mi5 .. Si5
]


def best_segment(y: np.ndarray, sr: int, midi: int) -> tuple[float, float]:
    hop = 256
    f = librosa.yin(y, fmin=150, fmax=1200, sr=sr, frame_length=2048, hop_length=hop)
    pitch = librosa.hz_to_midi(f)
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0]
    valid = (np.abs(pitch - midi) < 0.47) & (rms > max(float(np.max(rms)) * 0.03, 0.0001))

    for i in range(1, len(valid) - 3):
        if valid[i - 1] and not valid[i] and np.any(valid[i : i + 3]):
            j = i + int(np.argmax(valid[i : i + 3]))
            valid[i:j] = True

    edges = np.diff(np.r_[False, valid, False].astype(int))
    spans = list(zip(np.where(edges == 1)[0], np.where(edges == -1)[0]))
    if not spans:
        raise ValueError(f"No reliable segment found for MIDI {midi}")

    a, b = max(spans, key=lambda ab: ab[1] - ab[0])
    start = (a * hop / sr) + 0.04
    end = min(b * hop / sr - 0.04, len(y) / sr)
    if end - start < 0.30:
        raise ValueError(f"Insufficient stable audio for MIDI {midi}: {end - start:.2f}s")
    end = min(end, start + 1.8)
    return start, end


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="public/audio")
    args = parser.parse_args()

    out = pathlib.Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict[str, object]] = {}

    with tempfile.TemporaryDirectory() as work:
        for string_name, span, midis in SOURCES:
            filename = f"Violin.arco.mf.sul{string_name}.{span}.mono.aif"
            source = BASE + filename
            path = pathlib.Path(work) / filename

            for attempt in range(3):
                try:
                    with urllib.request.urlopen(source, timeout=90) as response:
                        path.write_bytes(response.read())
                    break
                except Exception:
                    if attempt == 2:
                        raise
                    time.sleep(2)

            wav = path.with_suffix(".wav")
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "1", "-ar", "22050", str(wav)],
                check=True,
            )
            y, sr = librosa.load(wav, sr=22050, mono=True)

            for midi in midis:
                start, end = best_segment(y, sr, midi)
                duration = end - start
                output = out / f"{midi}.mp3"
                subprocess.run(
                    [
                        "ffmpeg",
                        "-v",
                        "error",
                        "-y",
                        "-ss",
                        str(start),
                        "-i",
                        str(wav),
                        "-t",
                        str(duration),
                        "-af",
                        f"afade=t=in:d=0.025,afade=t=out:st={max(0.1, duration - 0.1):.3f}:d=0.1,loudnorm=I=-19:TP=-2:LRA=7",
                        "-ar",
                        "44100",
                        "-ac",
                        "1",
                        "-b:a",
                        "96k",
                        str(output),
                    ],
                    check=True,
                )
                if output.stat().st_size < 1800:
                    raise ValueError(f"Empty audio output for MIDI {midi}")
                manifest[str(midi)] = {
                    "url": f"audio/{midi}.mp3",
                    "midi": midi,
                    "string": string_name,
                    "source": source,
                    "duration": round(duration, 3),
                }
                print(f"Validated MIDI {midi} ({string_name}): {duration:.2f}s", flush=True)

    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    (out / "CREDITS.txt").write_text(
        "University of Iowa Musical Instrument Samples, Lawrence Fritts / Electronic Music Studios.\n"
        "Violin: Leonid Iogansen (2011), arco mezzo forte.\n"
        "Sources: https://theremin.music.uiowa.edu/MISviolin2012.html\n"
        "Usage permission: https://theremin.music.uiowa.edu/MIS.html\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
