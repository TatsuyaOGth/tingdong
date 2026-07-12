import json

from app.services.risk import assess


def test_high_confidence():
    score, risk_json = assess({"avg_logprob": -0.3, "compression_ratio": 1.5})
    assert score == 0
    assert json.loads(risk_json) == []


def test_low_avg_logprob():
    score, risk_json = assess({"avg_logprob": -1.2, "compression_ratio": 1.5})
    assert score == 1
    reasons = json.loads(risk_json)
    assert len(reasons) == 1
    assert reasons[0]["metric"] == "avg_logprob"


def test_high_compression_ratio():
    score, risk_json = assess({"avg_logprob": -0.3, "compression_ratio": 2.5})
    assert score == 1
    assert json.loads(risk_json)[0]["metric"] == "compression_ratio"


def test_both_metrics_bad():
    score, risk_json = assess({"avg_logprob": -0.9, "compression_ratio": 3.0})
    assert score == 1
    assert len(json.loads(risk_json)) == 2


def test_missing_metrics_are_ok():
    score, risk_json = assess({})
    assert score == 0
    assert json.loads(risk_json) == []


def test_threshold_boundary_is_not_flagged():
    # 閾値ちょうどは「要確認」にしない（< / > の判定）
    score, _ = assess({"avg_logprob": -0.8, "compression_ratio": 2.2})
    assert score == 0
