"use client";

import { useState } from "react";
import { formatDuration } from "@/lib/format";
import type { RecordingDetail } from "@/lib/types";
import { Modal } from "./Modal";

/** 録音削除の確認ダイアログ（モック1e・仕様14.5: 削除される内容を具体的に列挙） */
export function DeleteConfirm({
  detail,
  onConfirm,
  onClose,
}: {
  detail: RecordingDetail;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  return (
    <Modal onClose={onClose}>
      <div className="text-base font-bold">
        「{detail.title}」を削除しますか？
      </div>
      <div className="text-[13px] leading-relaxed text-muted">
        以下のデータがすべて削除され、元に戻せません。
      </div>
      <div className="flex flex-col gap-1.5 rounded-xl border border-[#efdcd2] bg-[#faf3ee] px-3.5 py-3 text-[13px] text-muted">
        <div>・音声ファイル（{formatDuration(detail.duration_sec)}）</div>
        <div>・文字起こし結果（{detail.segments_total}区間）</div>
        <div>・翻訳・ピンイン</div>
        <div>・補正候補 {detail.correction_count}件</div>
        <div>
          ・要復習チェック {detail.review_count}件／メモ {detail.note_count}件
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
            setDeleting(true);
            try {
              await onConfirm();
            } finally {
              setDeleting(false);
            }
          }}
          disabled={deleting}
          className="rounded-[11px] bg-danger px-5 py-2.5 text-[13px] font-bold text-white disabled:opacity-60"
        >
          {deleting ? "削除中…" : "削除する"}
        </button>
      </div>
    </Modal>
  );
}
