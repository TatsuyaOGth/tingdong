"""API一巡テスト（フェイクプロバイダ使用）。

アップロード → 文字起こし(自動) → 区間 → 編集 → 翻訳 → 補正 → 削除 の
コアフローと、辞書・設定のCRUDを検証する。
"""

from .conftest import wait_for_status, wait_until


def _upload(client, sample_wav):
    with sample_wav.open("rb") as f:
        res = client.post(
            "/recordings", files={"file": ("会話サンプル.wav", f, "audio/wav")}
        )
    assert res.status_code == 201, res.text
    return res.json()


def test_upload_rejects_unknown_extension(client):
    res = client.post(
        "/recordings", files={"file": ("note.txt", b"hello", "text/plain")}
    )
    assert res.status_code == 400


def test_core_pipeline_and_learning_flow(client, sample_wav):
    rec = _upload(client, sample_wav)
    assert rec["title"] == "会話サンプル"
    assert rec["duration_sec"] > 0.5

    # アップロード直後にデフォルト設定で文字起こしが自動開始される（仕様14.2）
    run = wait_for_status(client, rec["run_id"], "done")
    assert run["whisper_model"]  # デフォルト設定が使われている
    assert run["language_hint"] == "zh"

    segments = client.get(f"/runs/{run['id']}/segments").json()
    assert len(segments) == 6  # フェイクの「登山の相談」
    first = segments[0]
    assert first["raw_chinese"] == "你周末有什么打算？"
    assert first["pinyin"].startswith("nǐ")
    assert first["japanese"] is None  # 翻訳は独立した後処理（仕様5.4）

    # 低信頼判定: フェイクの4件目は avg_logprob 閾値超え（仕様第7章）
    assert segments[3]["risk_score"] == 1
    assert segments[0]["risk_score"] == 0

    # 一覧に run 状態が出る
    listed = client.get("/recordings").json()
    assert listed[0]["id"] == rec["id"]
    assert listed[0]["run_status"] == "done"

    # 要復習チェックとメモ（仕様6章）
    res = client.patch(
        f"/segments/{first['id']}",
        json={"learning_status": "review", "note": "聞き取れなかった"},
    )
    assert res.status_code == 200
    assert res.json()["learning_status"] == "review"
    assert client.get("/recordings").json()[0]["review_count"] == 1

    # 原文の手動修正 → ピンイン自動再生成（仕様5.3-5）
    res = client.patch(
        f"/segments/{first['id']}", json={"corrected_chinese": "你好"}
    )
    body = res.json()
    assert body["corrected_chinese"] == "你好"
    assert body["raw_chinese"] == "你周末有什么打算？"  # raw は上書き禁止
    assert body["pinyin"] == "nǐ hǎo"

    # raw と同じ内容に戻すと補正なし扱い（クライアント実装と対応）
    res = client.patch(
        f"/segments/{first['id']}", json={"corrected_chinese": None}
    )
    assert res.json()["corrected_chinese"] is None

    # 翻訳: 手動編集済みは一括翻訳で上書きしない（仕様5.4）
    manual = segments[1]
    client.patch(f"/segments/{manual['id']}", json={"japanese": "手動の訳"})
    res = client.post(f"/runs/{run['id']}/translate", json={"scope": "all"})
    assert res.status_code == 202

    def translated():
        segs = client.get(f"/runs/{run['id']}/segments").json()
        others = [s for s in segs if s["id"] != manual["id"]]
        return all(s["japanese"] for s in others) and segs

    segs = wait_until(translated)
    by_id = {s["id"]: s for s in segs}
    assert by_id[manual["id"]]["japanese"] == "手動の訳"
    assert by_id[manual["id"]]["japanese_manual"] == 1
    assert by_id[segments[2]["id"]]["japanese"] == "いいね、何時に出発？"

    # scope=selected は手動編集済みも明示的に上書き（編集モードの再翻訳）
    client.post(
        f"/runs/{run['id']}/translate",
        json={"scope": "selected", "segment_ids": [manual["id"]]},
    )
    seg = wait_until(
        lambda: next(
            (
                s
                for s in client.get(f"/runs/{run['id']}/segments").json()
                if s["id"] == manual["id"] and s["japanese"] != "手動の訳"
            ),
            None,
        )
    )
    assert seg["japanese_manual"] == 0

    # 補正候補の生成 → 採用（仕様5.6）
    target = segments[3]  # 早上七点吧，山上人少一点。
    res = client.post(f"/segments/{target['id']}/correction")
    assert res.status_code == 201, res.text
    cand = res.json()
    assert "会少一点" in cand["candidate_text"]
    res = client.post(
        f"/segments/{target['id']}/correction/accept",
        json={"candidate_id": cand["id"]},
    )
    updated = res.json()
    assert updated["corrected_chinese"] == cand["candidate_text"]
    assert updated["raw_chinese"] == target["raw_chinese"]

    # 削除ダイアログ用の集計（仕様14.5）
    detail = client.get(f"/recordings/{rec['id']}").json()
    assert detail["segments_total"] == 6
    assert detail["review_count"] == 1
    assert detail["note_count"] == 1
    assert detail["correction_count"] == 1

    # 音声配信（Range対応）
    res = client.get(f"/recordings/{rec['id']}/audio")
    assert res.status_code == 200
    res = client.get(
        f"/recordings/{rec['id']}/audio", headers={"Range": "bytes=0-99"}
    )
    assert res.status_code == 206
    assert len(res.content) == 100


def test_rerun_replaces_run_and_cascades(client, sample_wav):
    rec = _upload(client, sample_wav)
    run1 = wait_for_status(client, rec["run_id"], "done")
    seg1 = client.get(f"/runs/{run1['id']}/segments").json()[0]
    client.patch(f"/segments/{seg1['id']}", json={"note": "消えるメモ"})

    # 再実行 → 既存runはカスケード削除され、新runが作られる（仕様5.2）
    res = client.post(
        f"/recordings/{rec['id']}/transcribe",
        json={"whisper_model": "mlx-community/whisper-large-v3-turbo"},
    )
    assert res.status_code == 202
    run2 = res.json()
    assert run2["id"] != run1["id"]
    assert run2["whisper_model"] == "mlx-community/whisper-large-v3-turbo"
    assert client.get(f"/runs/{run1['id']}").status_code == 404

    wait_for_status(client, run2["id"], "done")
    segs = client.get(f"/runs/{run2['id']}/segments").json()
    assert len(segs) == 6
    assert all(s["note"] is None for s in segs)  # メモは消える（確認ダイアログで明示）


def test_delete_recording_cascades(client, sample_wav):
    rec = _upload(client, sample_wav)
    run = wait_for_status(client, rec["run_id"], "done")

    res = client.delete(f"/recordings/{rec['id']}")
    assert res.status_code == 200
    assert client.get(f"/recordings/{rec['id']}").status_code == 404
    assert client.get(f"/runs/{run['id']}").status_code == 404
    assert client.get(f"/recordings/{rec['id']}/audio").status_code == 404


def test_dictionary_crud_and_pinyin_regeneration(client, sample_wav):
    # 辞書登録（仕様3.5・14.6）
    res = client.post(
        "/pinyin-dictionary",
        json={"hanzi": "打算", "pinyin": "DĂSUÀN", "context": "テスト用"},
    )
    assert res.status_code == 201
    entry = res.json()

    try:
        rec = _upload(client, sample_wav)
        run = wait_for_status(client, rec["run_id"], "done")
        seg = client.get(f"/runs/{run['id']}/segments").json()[0]
        # 文字起こし時のピンイン生成で辞書が適用される（仕様5.3）
        assert "DĂSUÀN" in seg["pinyin"]

        # 辞書更新 → ピンイン再生成で反映
        client.put(
            f"/pinyin-dictionary/{entry['id']}",
            json={"hanzi": "打算", "pinyin": "dǎsuàn(dict)", "context": None},
        )
        res = client.post(f"/runs/{run['id']}/pinyin")
        assert res.json()["regenerated"] == 6
        seg = client.get(f"/runs/{run['id']}/segments").json()[0]
        assert "dǎsuàn(dict)" in seg["pinyin"]
    finally:
        # 他テストの文字起こしに影響しないよう掃除
        client.delete(f"/pinyin-dictionary/{entry['id']}")

    assert all(
        e["id"] != entry["id"] for e in client.get("/pinyin-dictionary").json()
    )


def test_cancel_running_run_discards_partial_results(client, sample_wav, monkeypatch):
    """実行中キャンセル: 子プロセスをterminateし、部分結果は破棄される（仕様5.2）。"""
    from app import config

    monkeypatch.setattr(config, "FAKE_DELAY", 8.0)
    rec = _upload(client, sample_wav)
    run_id = rec["run_id"]

    wait_until(
        lambda: client.get(f"/runs/{run_id}").json()["status"] == "running"
    )
    res = client.post(f"/runs/{run_id}/cancel")
    assert res.status_code == 200

    wait_until(
        lambda: client.get(f"/runs/{run_id}").json()["status"] == "canceled"
    )
    assert client.get(f"/runs/{run_id}/segments").json() == []
    client.delete(f"/recordings/{rec['id']}")


def test_cancel_queued_run_never_executes(client, sample_wav, monkeypatch):
    """キュー内キャンセル: 実行前に確定し、ワーカーはスキップする。"""
    from app import config

    monkeypatch.setattr(config, "FAKE_DELAY", 4.0)
    rec1 = _upload(client, sample_wav)  # ワーカーを占有する
    rec2 = _upload(client, sample_wav)
    run2 = rec2["run_id"]

    assert client.get(f"/runs/{run2}").json()["status"] == "queued"
    res = client.post(f"/runs/{run2}/cancel")
    assert res.json()["status"] == "canceled"

    # 先行ジョブが終わっても、キャンセル済みrunは実行されない
    wait_for_status(client, rec1["run_id"], "done")
    assert client.get(f"/runs/{run2}").json()["status"] == "canceled"
    assert client.get(f"/runs/{run2}/segments").json() == []
    client.delete(f"/recordings/{rec1['id']}")
    client.delete(f"/recordings/{rec2['id']}")


def test_translate_failure_is_surfaced_via_last_error(client, sample_wav, monkeypatch):
    """翻訳ジョブの失敗が GET /runs/{id} の last_error でUIに届く。"""
    import app.jobs.handlers as handlers

    def broken_translator(model=None, think=False):
        raise RuntimeError("ollama down")

    rec = _upload(client, sample_wav)
    run_id = rec["run_id"]
    wait_for_status(client, run_id, "done")

    monkeypatch.setattr(handlers, "get_translator", broken_translator)
    res = client.post(f"/runs/{run_id}/translate", json={"scope": "all"})
    assert res.status_code == 202

    err = wait_until(
        lambda: client.get(f"/runs/{run_id}").json().get("last_error")
    )
    assert err["kind"] == "translate"
    assert "RuntimeError" in err["message"]
    assert err["seq"] >= 1
    client.delete(f"/recordings/{rec['id']}")


def test_dictionary_rejects_duplicate_hanzi(client):
    """同じ語の重複登録は 409（UNIQUEインデックス）。"""
    e1 = client.post("/pinyin-dictionary", json={"hanzi": "行", "pinyin": "háng"})
    assert e1.status_code == 201
    e2 = client.post("/pinyin-dictionary", json={"hanzi": "得", "pinyin": "děi"})
    assert e2.status_code == 201
    try:
        dup = client.post(
            "/pinyin-dictionary", json={"hanzi": "行", "pinyin": "xíng"}
        )
        assert dup.status_code == 409
        assert "既に" in dup.json()["detail"]

        # 既存の語への改名（PUT）も 409
        res = client.put(
            f"/pinyin-dictionary/{e2.json()['id']}",
            json={"hanzi": "行", "pinyin": "de"},
        )
        assert res.status_code == 409
    finally:
        client.delete(f"/pinyin-dictionary/{e1.json()['id']}")
        client.delete(f"/pinyin-dictionary/{e2.json()['id']}")


def test_settings_get_and_update(client):
    settings = client.get("/settings").json()
    assert settings["id"] == "default"
    assert settings["ollama_model"]  # 初期値がシードされている
    assert settings["ollama_think"] == 0
    original = dict(settings)

    res = client.put(
        "/settings",
        json={
            "whisper_model": "mlx-community/whisper-small",
            "language_hint": "zh",
            "params_json": '{"temperature": 0.2}',
            "ollama_model": "qwen3.5:9b-mlx",
            "ollama_think": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["whisper_model"] == "mlx-community/whisper-small"
    assert body["ollama_model"] == "qwen3.5:9b-mlx"
    assert body["ollama_think"] == 1

    # 戻す
    client.put(
        "/settings",
        json={
            "whisper_model": original["whisper_model"],
            "language_hint": original["language_hint"],
            "params_json": original["params_json"],
            "ollama_model": original["ollama_model"],
            "ollama_think": bool(original["ollama_think"]),
        },
    )


def test_translate_uses_ollama_settings(client, sample_wav, monkeypatch):
    """翻訳ジョブは app_settings の ollama_model / ollama_think を使う。"""
    import app.jobs.handlers as handlers
    from app.providers.fake import FakeTranslator

    original = client.get("/settings").json()
    client.put(
        "/settings",
        json={
            "whisper_model": original["whisper_model"],
            "language_hint": original["language_hint"],
            "params_json": original["params_json"],
            "ollama_model": "my-test-model",
            "ollama_think": True,
        },
    )
    captured = {}

    def capturing_translator(model=None, think=False):
        captured["model"] = model
        captured["think"] = think
        return FakeTranslator()

    monkeypatch.setattr(handlers, "get_translator", capturing_translator)
    try:
        rec = _upload(client, sample_wav)
        run_id = rec["run_id"]
        wait_for_status(client, run_id, "done")
        client.post(f"/runs/{run_id}/translate", json={"scope": "all"})
        wait_until(
            lambda: all(
                s["japanese"]
                for s in client.get(f"/runs/{run_id}/segments").json()
            )
        )
        assert captured == {"model": "my-test-model", "think": True}
    finally:
        client.delete(f"/recordings/{rec['id']}")
        client.put(
            "/settings",
            json={
                "whisper_model": original["whisper_model"],
                "language_hint": original["language_hint"],
                "params_json": original["params_json"],
                "ollama_model": original["ollama_model"],
                "ollama_think": bool(original["ollama_think"]),
            },
        )
