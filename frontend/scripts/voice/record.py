"""Records the Hindi lines of the picture view with Kokoro-82M (Apache 2.0). See README.md in this folder."""
import json
import re
import subprocess
import sys
from pathlib import Path

import soundfile as sf
from kokoro_onnx import Kokoro

OUT = Path(__file__).parents[2] / "src/easy/voice"
KEPT = Path(__file__).parent / "recorded.json"  # what each clip says, so only changed lines are recorded again
# Said differently from how it is written.
SAY = {"AIR या MART": "ए आई आर या मार्ट", "CPR": "सी पी आर", "N95": "एन नाइंटी फ़ाइव", "112": "एक सौ बारह", "108": "एक सौ आठ", "101": "एक सौ एक"}


def spoken(text: str) -> str:
    """The text as it should be said."""
    for written, said in SAY.items():
        text = text.replace(written, said)
    return re.sub(r"[()]", ",", text)


def main(models: str) -> None:
    """Record every line that is new or has changed, and delete clips that are no longer used."""
    voice = Kokoro(f"{models}/kokoro-v1.0.onnx", f"{models}/voices-v1.0.bin")
    lines = json.loads(subprocess.check_output(["node", str(Path(__file__).parent / "lines.mjs")]))
    kept = json.loads(KEPT.read_text()) if KEPT.exists() else {}
    for clip in OUT.glob("*.mp3"):
        if clip.stem not in lines:
            clip.unlink()
    for key, text in lines.items():
        clip = OUT / f"{key}.mp3"
        if kept.get(key) == text and clip.exists():
            continue
        sound, rate = voice.create(spoken(text), voice="hf_alpha", speed=0.92, lang="hi")
        sf.write("/tmp/line.wav", sound, rate)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/line.wav", "-af", "loudnorm=I=-16:TP=-1.5",
                        "-ar", "24000", "-ac", "1", "-b:a", "40k", str(clip)], check=True)
        print(key, f"{len(sound) / rate:.1f}s", flush=True)
        kept[key] = text
        KEPT.write_text(json.dumps({k: kept[k] for k in lines if k in kept}, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
