"use client";

import { useState } from "react";
import type { Run } from "@/lib/types";
import { Modal } from "./Modal";
import { WHISPER_MODEL_SUGGESTIONS } from "@/lib/whisperModels";

/** 文字起こし再実行の確認ダイアログ（モック1e・仕様14.5）。
 * 破壊的影響の明示＋モデル・言語・パラメータの「今回のみ上書き」ができる。 */
export function RerunConfirm({
  run,
  defaults,
  onConfirm,
  onClose,
}: {
  run: Run | null;
  defaults: { whisper_model: string; language_hint: string | null; params_json: string };
  onConfirm: (overrides: {
    whisper_model: string;
    language_hint: string;
    params_json: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const base = run ?? defaults;
  const [model, setModel] = useState(base.whisper_model);
  const [language, setLanguage] = useState(base.language_hint ?? "");
  const [temperature, setTemperature] = useState(() => {
    try {
      const params = JSON.parse(base.params_json || "{}");
      return String(params.temperature ?? 0);
    } catch {
      return "0";
    }
  });
  const [running, setRunning] = useState(false);

  const label = "text-[11px] font-bold text-faint";
  const field =
    "rounded-[10px] border border-line-input bg-white px-3 py-2.5 text-[13px] outline-none focus:border-accent-soft";

  return (
    <Modal onClose={onClose}>
      <div className="text-base font-bold">文字起こしを再実行しますか？</div>
      <div className="rounded-xl border border-[#ebd9b8] bg-warn-bg px-3.5 py-3 text-[13px] leading-relaxed text-[#7a5a1c]">
        既存の文字起こし結果・翻訳・要復習チェック・メモは
        <b>すべて削除</b>されます。
      </div>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1">
          <div className={label}>モデル（今回のみ上書き）</div>
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            list="whisper-models"
            className={field}
          />
          <datalist id="whisper-models">
            {WHISPER_MODEL_SUGGESTIONS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
        <div className="flex gap-2.5">
          <div className="flex flex-1 flex-col gap-1">
            <div className={label}>言語</div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className={field}
            >
              <option value="zh">zh（中国語）</option>
              <option value="">自動判定</option>
            </select>
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <div className={label}>temperature</div>
            <input
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
              inputMode="decimal"
              className={field}
            />
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2.5">
        <button
          onClick={onClose}
          className="rounded-[11px] border border-line-input px-5 py-2.5 text-[13px] font-bold text-muted"
        >
          キャンセル
        </button>
        <button
          onClick={async () => {
            setRunning(true);
            try {
              await onConfirm({
                whisper_model: model.trim(),
                language_hint: language,
                params_json: JSON.stringify({
                  temperature: Number.parseFloat(temperature) || 0,
                }),
              });
            } finally {
              setRunning(false);
            }
          }}
          disabled={running || !model.trim()}
          className="rounded-[11px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
        >
          {running ? "開始中…" : "再実行する"}
        </button>
      </div>
    </Modal>
  );
}
