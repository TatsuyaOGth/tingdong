"use client";

import { memo, useState } from "react";
import { api } from "@/lib/api";
import { formatClock } from "@/lib/format";
import { currentText, type Segment } from "@/lib/types";
import { toast, toastError } from "./Toast";

/** 区間カード（モック1c/1d・仕様14.3/14.4）。
 * 通常 → タップで展開（メモ・編集・補正候補）→ ✎ で編集モード。
 *
 * 再生中は timeupdate のたびに親ページが再レンダリングされるため memo 化する
 * （長い録音では区間カードが100枚以上並ぶ。onTap / onChanged は親側で
 * useCallback により同一性を保つこと）。 */
export const SegmentCard = memo(function SegmentCard({
  seg,
  isCurrent,
  playing,
  showPinyin,
  showJapanese,
  expanded,
  onTap,
  onClose,
  onChanged,
}: {
  seg: Segment;
  isCurrent: boolean;
  playing: boolean;
  showPinyin: boolean;
  showJapanese: boolean;
  expanded: boolean;
  onTap: (seg: Segment) => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const isReview = seg.learning_status === "review";

  async function toggleReview(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await api.patchSegment(seg.id, {
        learning_status: isReview ? "none" : "review",
      });
      onChanged();
    } catch (err) {
      toastError(err);
    }
  }

  const frame = editing
    ? "border-[1.5px] border-accent bg-card-warm shadow-[0_6px_20px_rgba(181,84,58,0.14)]"
    : isCurrent
      ? "border-[1.5px] border-accent-soft bg-card-playing shadow-[0_4px_14px_rgba(181,84,58,0.12)]"
      : expanded
        ? "border-[1.5px] border-line-dashed bg-card shadow-[0_6px_18px_rgba(60,45,30,0.08)]"
        : "border border-line bg-card";

  return (
    <div
      id={`seg-${seg.id}`}
      className={`flex cursor-pointer flex-col gap-1.5 rounded-2xl px-[15px] py-[13px] ${frame}`}
      onClick={() => {
        if (!editing) onTap(seg);
      }}
    >
      <div className="flex items-center gap-2 text-[11px] text-faint">
        <span className="tabular-nums">
          {formatClock(seg.start_time)} – {formatClock(seg.end_time)}
        </span>
        {seg.risk_score > 0 && (
          <span className="rounded-full bg-warn-bg px-[7px] py-[2px] text-[10px] font-bold text-warn-text">
            要確認
          </span>
        )}
        {isCurrent && playing && (
          <span className="font-bold text-accent">▶ 再生中</span>
        )}
        {editing && (
          <span className="ml-auto font-bold text-accent">編集モード</span>
        )}
        {!editing && (
          <button
            onClick={toggleReview}
            className={`ml-auto flex items-center gap-[5px] text-[11px] ${
              isReview ? "font-bold text-accent" : "font-medium text-soft"
            }`}
          >
            <span
              className={`inline-flex h-4 w-4 items-center justify-center rounded-[5px] text-[11px] ${
                isReview
                  ? "bg-accent text-white"
                  : "border-[1.5px] border-line-dashed bg-white"
              }`}
            >
              {isReview ? "✓" : ""}
            </span>
            要復習
          </button>
        )}
      </div>

      {editing ? (
        <SegmentEditor
          seg={seg}
          onClose={() => setEditing(false)}
          onChanged={onChanged}
        />
      ) : (
        <>
          <div className="font-hanzi text-[21px] font-semibold leading-normal md:text-[22px]">
            {currentText(seg)}
          </div>
          {showPinyin && seg.pinyin && (
            <div className="text-[13px] tracking-wide text-pinyin">{seg.pinyin}</div>
          )}
          {showJapanese &&
            (seg.japanese ? (
              <div className="text-[13px] text-muted">{seg.japanese}</div>
            ) : (
              <div className="text-[13px] italic text-faint">未翻訳</div>
            ))}
          {expanded && (
            <ExpandedPanel
              seg={seg}
              onEdit={() => setEditing(true)}
              onClose={onClose}
              onChanged={onChanged}
            />
          )}
        </>
      )}
    </div>
  );
});

/** risk_json（減点根拠、仕様第7章）を表示用文字列に変換する */
function riskReasons(seg: Segment): string[] {
  if (seg.risk_score <= 0 || !seg.risk_json) return [];
  try {
    const reasons = JSON.parse(seg.risk_json) as Array<{
      metric: string;
      value: number;
      threshold: number;
    }>;
    return reasons.map(
      (r) => `${r.metric} ${Number(r.value).toFixed(2)}（閾値 ${r.threshold}）`,
    );
  } catch {
    return [];
  }
}

/** タップ展開部（メモ・編集/補正候補/再翻訳ボタン、モック1d上段）。
 * 再タップでは閉じない（テキスト選択コピーのため）。閉じるのはこのパネルのボタンから */
function ExpandedPanel({
  seg,
  onEdit,
  onClose,
  onChanged,
}: {
  seg: Segment;
  onEdit: () => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [note, setNote] = useState(seg.note ?? "");
  const [generating, setGenerating] = useState(false);
  const reasons = riskReasons(seg);

  async function saveNote() {
    if (note === (seg.note ?? "")) return;
    try {
      await api.patchSegment(seg.id, { note: note || null });
      onChanged();
    } catch (err) {
      toastError(err);
    }
  }

  async function generateCorrection(e: React.MouseEvent) {
    e.stopPropagation();
    setGenerating(true);
    try {
      await api.generateCorrection(seg.id);
      onChanged();
      onEdit(); // 生成した候補は編集モードのパネルに表示される
    } catch (err) {
      toastError(err);
    } finally {
      setGenerating(false);
    }
  }

  async function retranslate(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await api.translate(seg.run_id, "selected", [seg.id]);
      toast("この区間の再翻訳を開始しました");
      onChanged();
    } catch (err) {
      toastError(err);
    }
  }

  return (
    <div
      className="mt-1 flex flex-col gap-2 border-t border-dashed border-line-mid pt-2.5"
      onClick={(e) => e.stopPropagation()}
    >
      {reasons.length > 0 && (
        <div className="rounded-[10px] bg-warn-bg px-3 py-2 text-[11px] leading-relaxed text-warn-text">
          要確認の根拠: {reasons.join(" / ")}
        </div>
      )}
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => void saveNote()}
        placeholder="📝 メモを書く…"
        rows={2}
        className="w-full resize-none rounded-[10px] border border-line-soft bg-surface px-3 py-2 text-xs text-muted outline-none placeholder:text-faint focus:border-line-input"
      />
      <div className="flex gap-2">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="flex-1 rounded-[10px] border border-line-input bg-white py-2 text-xs font-bold text-muted"
        >
          ✎ 編集
        </button>
        <button
          onClick={generateCorrection}
          disabled={generating}
          className="flex-[1.4] rounded-[10px] border border-line-input bg-white py-2 text-xs font-bold text-muted disabled:opacity-60"
        >
          {generating ? "生成中…" : "✦ 補正候補を生成"}
        </button>
        <button
          onClick={retranslate}
          className="flex-1 rounded-[10px] border border-line-input bg-white py-2 text-xs font-bold text-muted"
        >
          ↻ 再翻訳
        </button>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="w-full rounded-[10px] py-1.5 text-xs font-bold text-faint active:bg-surface"
      >
        ⌃ 閉じる
      </button>
    </div>
  );
}

/** 編集モード（原文・ピンイン・翻訳・辞書登録・補正候補、モック1d下段・仕様14.4） */
function SegmentEditor({
  seg,
  onClose,
  onChanged,
}: {
  seg: Segment;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [text, setText] = useState(currentText(seg));
  const [pinyin, setPinyin] = useState(seg.pinyin ?? "");
  const [pinyinDirty, setPinyinDirty] = useState(false);
  const [japanese, setJapanese] = useState(seg.japanese ?? "");
  const [saving, setSaving] = useState(false);
  const [dictOpen, setDictOpen] = useState(false);

  const suggested = seg.candidates.filter((c) => c.status === "suggested");

  async function save() {
    setSaving(true);
    try {
      const patch: Parameters<typeof api.patchSegment>[1] = {};
      if (text !== currentText(seg)) {
        // raw と同じ内容に戻したら「補正なし」に戻す（raw_chinese は上書き禁止）
        patch.corrected_chinese = text === seg.raw_chinese ? null : text;
      }
      if (pinyinDirty && pinyin !== (seg.pinyin ?? "")) {
        patch.pinyin = pinyin;
      }
      if (japanese !== (seg.japanese ?? "")) {
        patch.japanese = japanese;
      }
      if (Object.keys(patch).length > 0) {
        await api.patchSegment(seg.id, patch);
        onChanged();
      }
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  }

  async function accept(candidateId: string) {
    try {
      const updated = await api.acceptCorrection(seg.id, candidateId);
      // 採用後もそのまま編集を続けられる（仕様14.4）
      setText(updated.corrected_chinese ?? updated.raw_chinese);
      setPinyin(updated.pinyin ?? "");
      setPinyinDirty(false);
      onChanged();
      toast("補正候補を採用しました");
    } catch (err) {
      toastError(err);
    }
  }

  async function reject(candidateId: string) {
    try {
      await api.rejectCorrection(seg.id, candidateId);
      onChanged();
    } catch (err) {
      toastError(err);
    }
  }

  const field =
    "w-full rounded-[10px] border border-line-input bg-white px-3 py-2 outline-none focus:border-accent-soft";
  const label = "text-[10px] font-bold tracking-widest text-faint";

  return (
    <div
      className="flex flex-col gap-2.5"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col gap-1">
        <div className={label}>原文</div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          className={`${field} font-hanzi text-lg`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>ピンイン</div>
        <textarea
          value={pinyin}
          onChange={(e) => {
            setPinyin(e.target.value);
            setPinyinDirty(true);
          }}
          rows={2}
          className={`${field} text-[13px] text-pinyin`}
        />
        <div className="text-[10px] text-faint">
          原文を変更してピンインを編集しなかった場合は自動で再生成されます
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <div className={label}>翻訳</div>
        <textarea
          value={japanese}
          onChange={(e) => setJapanese(e.target.value)}
          rows={2}
          className={`${field} text-[13px]`}
        />
      </div>

      <button
        onClick={() => setDictOpen(!dictOpen)}
        className="self-start border-b border-accent-soft pb-px text-[11px] font-bold text-accent"
      >
        ＋ この語をピンイン辞書に登録
      </button>
      {dictOpen && (
        <DictShortcutForm onDone={() => setDictOpen(false)} />
      )}

      {suggested.map((c) => (
        <div
          key={c.id}
          className="flex flex-col gap-[7px] rounded-xl border border-[#e3d5be] bg-[#f6efe4] px-3 py-2.5"
        >
          <div className="text-[10px] font-bold tracking-widest text-warn-text">
            ✦ 補正候補（Ollama）
          </div>
          <div className="font-hanzi text-base">{c.candidate_text}</div>
          {c.reason && (
            <div className="text-[11px] text-soft">理由：{c.reason}</div>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => void accept(c.id)}
              className="rounded-[9px] bg-accent px-4 py-[7px] text-xs font-bold text-white"
            >
              採用
            </button>
            <button
              onClick={() => void reject(c.id)}
              className="rounded-[9px] border border-line-input px-4 py-[7px] text-xs font-bold text-soft"
            >
              却下
            </button>
          </div>
        </div>
      ))}

      <div className="flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-[10px] border border-line-input px-[18px] py-2 text-xs font-bold text-soft"
        >
          キャンセル
        </button>
        <button
          onClick={() => void save()}
          disabled={saving}
          className="rounded-[10px] bg-ink px-[18px] py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          {saving ? "保存中…" : "保存"}
        </button>
      </div>
    </div>
  );
}

/** 編集モードからの辞書登録ショートカット（仕様14.4→14.6と同じデータを更新） */
function DictShortcutForm({ onDone }: { onDone: () => void }) {
  const [hanzi, setHanzi] = useState("");
  const [pinyin, setPinyin] = useState("");
  const [context, setContext] = useState("");
  const [saving, setSaving] = useState(false);

  async function register() {
    if (!hanzi.trim() || !pinyin.trim()) {
      toast("漢字/語と正しいピンインを入力してください", "error");
      return;
    }
    setSaving(true);
    try {
      await api.createDictionaryEntry({
        hanzi: hanzi.trim(),
        pinyin: pinyin.trim(),
        context: context.trim() || null,
      });
      toast("ピンイン辞書に登録しました（反映は⋯メニューの「ピンインを再生成」で）");
      onDone();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  }

  const input =
    "rounded-[10px] border border-line-input bg-white px-3 py-2 text-[13px] outline-none placeholder:text-faint focus:border-accent-soft";
  return (
    <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-dashed border-line-dashed bg-card-warm p-3">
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
        onClick={() => void register()}
        disabled={saving}
        className="self-end rounded-[10px] bg-accent px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
      >
        登録
      </button>
    </div>
  );
}
