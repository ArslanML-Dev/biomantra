# The Hindi voice of the picture view

`/easy` plays recorded Hindi, so it speaks on phones that have no Hindi voice of their own. The words are in `src/easy/words.ts` and `src/firstaid.ts`, the clips in `src/easy/voice/`.

After changing a Hindi line, record it again:

1. Put `kokoro-v1.0.onnx` and `voices-v1.0.bin` from [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) in a folder.
2. `pip install kokoro-onnx soundfile`, and have `ffmpeg` and Node 22.18 or newer.
3. From `frontend/`: `python scripts/voice/record.py <that folder>`. Only changed lines are recorded.

The voice is Kokoro-82M, `hf_alpha` (Apache 2.0). The page speaks with the phone's own voice when a clip is missing or the language is not Hindi.
