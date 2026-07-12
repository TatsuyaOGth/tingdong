"""低信頼判定（簡易版・仕様第7章）。

avg_logprob と compression_ratio の2指標のみ。いずれかが閾値を超えたら
「要確認」（risk_score=1）。閾値は初期値で、実録音で校正する前提。
"""

import json

AVG_LOGPROB_THRESHOLD = -0.8
COMPRESSION_RATIO_THRESHOLD = 2.2


def assess(metrics: dict) -> tuple[int, str]:
    """(risk_score, risk_json) を返す。risk_json は減点根拠。"""
    reasons = []
    avg_logprob = metrics.get("avg_logprob")
    if avg_logprob is not None and avg_logprob < AVG_LOGPROB_THRESHOLD:
        reasons.append(
            {
                "metric": "avg_logprob",
                "value": avg_logprob,
                "threshold": AVG_LOGPROB_THRESHOLD,
            }
        )
    compression_ratio = metrics.get("compression_ratio")
    if compression_ratio is not None and compression_ratio > COMPRESSION_RATIO_THRESHOLD:
        reasons.append(
            {
                "metric": "compression_ratio",
                "value": compression_ratio,
                "threshold": COMPRESSION_RATIO_THRESHOLD,
            }
        )
    return (1 if reasons else 0), json.dumps(reasons, ensure_ascii=False)
