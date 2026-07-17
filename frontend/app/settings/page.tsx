"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { toast, toastError } from "@/components/Toast";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { AppSettings } from "@/lib/types";
import { WHISPER_MODEL_SUGGESTIONS } from "@/lib/whisperModels";

/** 設定（デフォルト文字起こし設定、モック1f・仕様14.6） */
export default function SettingsPage() {
  const { data: settings, mutate } = useSWR("settings", () => api.getSettings());
  const { data: dictionary } = useSWR("dictionary", () => api.listDictionary());
  // インストール済みOllamaモデルの候補（Ollama未起動なら空）
  const { data: ollamaModels } = useSWR("ollama-models", () =>
    api.listOllamaModels(),
  );

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="flex items-center gap-2.5 px-5 pb-3.5 pt-6">
        <Link
          href="/"
          aria-label="戻る"
          className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-line-mid bg-card text-base text-muted"
        >
          ←
        </Link>
        <h1 className="text-[21px] font-bold">設定</h1>
      </header>

      <div className="flex flex-col gap-3.5 px-4 pb-12">
        {settings && (
          <SettingsForm
            key={settings.updated_at}
            settings={settings}
            ollamaModels={ollamaModels ?? []}
            onSaved={() => void mutate()}
          />
        )}

        <Link
          href="/settings/dictionary"
          className="flex items-center justify-between rounded-2xl border border-line bg-card p-4 active:bg-paper"
        >
          <div className="flex flex-col gap-0.5">
            <div className="text-sm font-bold">ピンイン辞書管理</div>
            <div className="text-[11px] text-faint">
              {dictionary ? `登録 ${dictionary.length}語 · ` : ""}
              多音字の読みを補正
            </div>
          </div>
          <span className="text-base text-faint">›</span>
        </Link>

        {settings && (
          <p className="px-1 text-[11px] leading-relaxed text-faint">
            更新日時 {formatDateTime(settings.updated_at)}
            <br />
            設定は app_settings（id=&quot;default&quot;）として1件のみ保持
          </p>
        )}
      </div>
    </main>
  );
}

function SettingsForm({
  settings,
  ollamaModels,
  onSaved,
}: {
  settings: AppSettings;
  ollamaModels: string[];
  onSaved: () => void;
}) {
  const [model, setModel] = useState(settings.whisper_model);
  const [language, setLanguage] = useState(settings.language_hint ?? "");
  // temperature以外のパラメータ（condition_on_previous_text等）はUIで
  // 編集しないが、保存時に消えないよう元の値を保持しておく
  const otherParams = (() => {
    try {
      const parsed: unknown = JSON.parse(settings.params_json);
      if (typeof parsed !== "object" || parsed === null) return {};
      const rest = { ...(parsed as Record<string, unknown>) };
      delete rest.temperature;
      return rest;
    } catch {
      return {};
    }
  })();
  const [temperature, setTemperature] = useState(() => {
    try {
      return String(JSON.parse(settings.params_json).temperature ?? 0);
    } catch {
      return "0";
    }
  });
  const [ollamaModel, setOllamaModel] = useState(settings.ollama_model ?? "");
  const [ollamaThink, setOllamaThink] = useState(settings.ollama_think === 1);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.updateSettings({
        whisper_model: model.trim(),
        language_hint: language || null,
        params_json: JSON.stringify({
          ...otherParams,
          temperature: Number.parseFloat(temperature) || 0,
        }),
        ollama_model: ollamaModel.trim() || null,
        ollama_think: ollamaThink,
      });
      onSaved();
      toast("設定を保存しました");
    } catch (e) {
      toastError(e);
    } finally {
      setSaving(false);
    }
  }

  const label = "text-[11px] font-bold text-faint";
  const field =
    "rounded-[10px] border border-line-input bg-paper px-3 py-[11px] text-[13px] outline-none focus:border-accent-soft";

  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-bold">デフォルト文字起こし設定</h2>
        <p className="text-[11px] leading-relaxed text-faint">
          初回の文字起こしは常にこの設定で自動実行されます
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>Whisperモデル</div>
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          list="whisper-models-settings"
          className={field}
        />
        <datalist id="whisper-models-settings">
          {WHISPER_MODEL_SUGGESTIONS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>言語指定</div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className={field}
        >
          <option value="zh">zh（中国語）</option>
          <option value="">自動判定</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>パラメータ（temperature）</div>
        <input
          value={temperature}
          onChange={(e) => setTemperature(e.target.value)}
          inputMode="decimal"
          className={field}
        />
      </div>

      <div className="my-1 border-t border-line-soft" />
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-bold">翻訳・補正（Ollama）</h2>
        <p className="text-[11px] leading-relaxed text-faint">
          翻訳と補正候補の生成に使うローカルLLMの設定
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>Ollamaモデル</div>
        <input
          value={ollamaModel}
          onChange={(e) => setOllamaModel(e.target.value)}
          list="ollama-models"
          placeholder="例: qwen2.5:7b-instruct"
          className={field}
        />
        <datalist id="ollama-models">
          {ollamaModels.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        {ollamaModels.length > 0 && (
          <div className="text-[10px] leading-relaxed text-faint">
            インストール済み: {ollamaModels.join(" / ")}
          </div>
        )}
      </div>
      <label className="flex cursor-pointer items-start gap-2.5">
        <input
          type="checkbox"
          checked={ollamaThink}
          onChange={(e) => setOllamaThink(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-accent"
        />
        <span className="flex flex-col gap-0.5">
          <span className="text-[13px] font-medium">思考モード（think）を許可</span>
          <span className="text-[10px] leading-relaxed text-faint">
            qwen3系などのthinkingモデルで精度が上がる場合がありますが、
            翻訳・補正が大幅に遅くなります。通常はオフ推奨
          </span>
        </span>
      </label>

      <button
        onClick={() => void save()}
        disabled={saving || !model.trim()}
        className="self-end rounded-[11px] bg-ink px-[22px] py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
      >
        {saving ? "保存中…" : "保存"}
      </button>
    </section>
  );
}
