"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { toast, toastError } from "@/components/Toast";
import { api } from "@/lib/api";
import type { DictionaryEntry } from "@/lib/types";

/** ピンイン辞書管理（モック1g・仕様14.6） */
export default function DictionaryPage() {
  const { data: entries, mutate } = useSWR("dictionary", () => api.listDictionary());

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="flex items-center gap-2.5 px-5 pb-3.5 pt-6">
        <Link
          href="/settings"
          aria-label="設定へ戻る"
          className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-line-mid bg-card text-base text-muted"
        >
          ←
        </Link>
        <div className="flex flex-col">
          <h1 className="text-[21px] font-bold">ピンイン辞書</h1>
          <p className="text-xs text-soft">
            {entries ? `${entries.length}語を登録中` : "読み込み中…"}
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-2.5 px-4 pb-8">
        {entries?.map((entry) => (
          <EntryCard key={entry.id} entry={entry} onChanged={() => void mutate()} />
        ))}
        <AddForm onChanged={() => void mutate()} />
        <p className="px-1 pt-1 text-[11px] leading-relaxed text-faint">
          学習画面の編集モード「この語をピンイン辞書に登録」からも同じデータを更新できます。
          登録済み録音への反映は各録音の⋯メニュー「ピンインを再生成」で行います。
        </p>
      </div>
    </main>
  );
}

function EntryCard({
  entry,
  onChanged,
}: {
  entry: DictionaryEntry;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [hanzi, setHanzi] = useState(entry.hanzi);
  const [pinyin, setPinyin] = useState(entry.pinyin);
  const [context, setContext] = useState(entry.context ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save() {
    try {
      await api.updateDictionaryEntry(entry.id, {
        hanzi: hanzi.trim(),
        pinyin: pinyin.trim(),
        context: context.trim() || null,
      });
      setEditing(false);
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }

  async function remove() {
    try {
      await api.deleteDictionaryEntry(entry.id);
      toast(`「${entry.hanzi}」を削除しました`);
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }

  const input =
    "rounded-[10px] border border-line-input bg-white px-3 py-2 text-[13px] outline-none focus:border-accent-soft";

  if (editing) {
    return (
      <div className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-accent bg-card-warm p-4">
        <div className="flex gap-2">
          <input
            value={hanzi}
            onChange={(e) => setHanzi(e.target.value)}
            placeholder="漢字/語"
            className={`${input} min-w-0 flex-1 font-hanzi`}
          />
          <input
            value={pinyin}
            onChange={(e) => setPinyin(e.target.value)}
            placeholder="正しいピンイン"
            className={`${input} min-w-0 flex-[1.2]`}
          />
        </div>
        <input
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder="適用条件メモ（任意）"
          className={input}
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={() => {
              setEditing(false);
              setHanzi(entry.hanzi);
              setPinyin(entry.pinyin);
              setContext(entry.context ?? "");
            }}
            className="rounded-[10px] border border-line-input px-4 py-2 text-xs font-bold text-soft"
          >
            キャンセル
          </button>
          <button
            onClick={() => void save()}
            disabled={!hanzi.trim() || !pinyin.trim()}
            className="rounded-[10px] bg-ink px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            保存
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-card px-4 py-3.5">
      <div className="min-w-[52px] font-hanzi text-2xl font-semibold">
        {entry.hanzi}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="text-sm font-medium text-pinyin">{entry.pinyin}</div>
        {entry.context && (
          <div className="text-[11px] text-faint">{entry.context}</div>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5">
        <button
          aria-label="編集"
          onClick={() => setEditing(true)}
          className="flex h-[30px] w-[30px] items-center justify-center rounded-[9px] border border-line-mid text-[13px] text-muted"
        >
          ✎
        </button>
        {confirmDelete ? (
          <button
            onClick={() => void remove()}
            className="flex h-[30px] items-center justify-center rounded-[9px] bg-danger px-2 text-[11px] font-bold text-white"
          >
            削除する
          </button>
        ) : (
          <button
            aria-label="削除"
            onClick={() => {
              setConfirmDelete(true);
              setTimeout(() => setConfirmDelete(false), 3000);
            }}
            className="flex h-[30px] w-[30px] items-center justify-center rounded-[9px] border border-line-mid text-[13px] text-danger"
          >
            🗑
          </button>
        )}
      </div>
    </div>
  );
}

/** 新規登録フォーム（モック1g下段） */
function AddForm({ onChanged }: { onChanged: () => void }) {
  const [hanzi, setHanzi] = useState("");
  const [pinyin, setPinyin] = useState("");
  const [context, setContext] = useState("");
  const [saving, setSaving] = useState(false);

  async function add() {
    setSaving(true);
    try {
      await api.createDictionaryEntry({
        hanzi: hanzi.trim(),
        pinyin: pinyin.trim(),
        context: context.trim() || null,
      });
      setHanzi("");
      setPinyin("");
      setContext("");
      onChanged();
    } catch (e) {
      toastError(e);
    } finally {
      setSaving(false);
    }
  }

  const input =
    "rounded-[10px] border border-line-input bg-white px-3 py-2.5 text-[13px] outline-none placeholder:text-faint focus:border-accent-soft";
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-dashed border-line-dashed bg-card-warm p-4">
      <div className="text-xs font-bold text-soft">＋ 新しい語を登録</div>
      <div className="flex gap-2">
        <input
          value={hanzi}
          onChange={(e) => setHanzi(e.target.value)}
          placeholder="漢字/語"
          className={`${input} min-w-0 flex-1 font-hanzi`}
        />
        <input
          value={pinyin}
          onChange={(e) => setPinyin(e.target.value)}
          placeholder="正しいピンイン"
          className={`${input} min-w-0 flex-[1.2]`}
        />
      </div>
      <input
        value={context}
        onChange={(e) => setContext(e.target.value)}
        placeholder="適用条件メモ（任意）"
        className={input}
      />
      <button
        onClick={() => void add()}
        disabled={saving || !hanzi.trim() || !pinyin.trim()}
        className="self-end rounded-[10px] bg-accent px-5 py-2 text-[13px] font-bold text-white disabled:opacity-60"
      >
        登録
      </button>
    </div>
  );
}
