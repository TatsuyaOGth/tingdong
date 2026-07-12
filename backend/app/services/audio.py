"""FFmpeg による音声正規化と長さ取得（仕様5.1）。"""

import subprocess
from pathlib import Path


class AudioError(Exception):
    pass


def normalize(original: Path, normalized: Path) -> None:
    """Whisper入力用に mono/16kHz/pcm_s16le の wav へ変換する。"""
    proc = subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(original),
            "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le",
            str(normalized),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise AudioError(f"ffmpeg failed: {proc.stderr[-500:]}")


def duration_sec(path: Path) -> float:
    proc = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise AudioError(f"ffprobe failed: {proc.stderr[-500:]}")
    try:
        return float(proc.stdout.strip())
    except ValueError as e:
        raise AudioError(f"ffprobe returned non-numeric duration: {proc.stdout!r}") from e
