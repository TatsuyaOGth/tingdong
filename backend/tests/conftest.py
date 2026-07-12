import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

# app.config は import 時に環境変数を読むため、import より前に設定する
_data_dir = tempfile.mkdtemp(prefix="tingdong-test-")
os.environ["TINGDONG_DATA_DIR"] = _data_dir
os.environ["TINGDONG_FAKE"] = "1"
os.environ["TINGDONG_FAKE_DELAY"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    # context manager で lifespan（DB初期化・ワーカー起動）を発火させる
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def sample_wav(tmp_path_factory) -> Path:
    """ffmpeg で1秒のサイン波wavを生成（アップロードテスト用）。"""
    path = tmp_path_factory.mktemp("audio") / "sample.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
            "-ac", "1", "-ar", "16000", str(path),
        ],
        check=True,
        capture_output=True,
    )
    return path


def wait_for_status(client, run_id: str, expected: str, timeout: float = 30.0):
    """run の status が expected になるまでポーリングする。"""
    import time

    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        res = client.get(f"/runs/{run_id}")
        assert res.status_code == 200
        last = res.json()
        if last["status"] == expected:
            return last
        if last["status"] in ("failed",) and expected != "failed":
            raise AssertionError(f"run failed unexpectedly: {last}")
        time.sleep(0.2)
    raise AssertionError(f"timeout waiting for {expected}, last={last}")


def wait_until(predicate, timeout: float = 30.0, interval: float = 0.2):
    import time

    deadline = time.time() + timeout
    while time.time() < deadline:
        result = predicate()
        if result:
            return result
        time.sleep(interval)
    raise AssertionError("timeout in wait_until")
