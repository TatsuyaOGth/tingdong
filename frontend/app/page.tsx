"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { UploadOverlay } from "@/components/UploadOverlay";
import { ReviewBadge, StatusBadge } from "@/components/StatusBadge";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatDuration } from "@/lib/format";
import { useRecordings } from "@/lib/hooks";

/** 録音ライブラリ（ホーム、モック1a・仕様14.1） */
export default function LibraryPage() {
  const { data: recordings, mutate } = useRecordings();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setUploading(file.name);
    setUploadError(null);
    try {
      await api.uploadRecording(file);
      await mutate();
      setUploading(null); // 完了後は自動でライブラリ表示へ戻る（仕様14.2）
    } catch (e) {
      setUploadError(
        e instanceof ApiError ? e.message : "サーバーに接続できませんでした",
      );
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="flex items-center justify-between px-5 pb-3.5 pt-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-[21px] font-bold">録音ライブラリ</h1>
          <p className="text-xs text-soft">作成日時の新しい順</p>
        </div>
        <Link
          href="/settings"
          aria-label="設定"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-mid bg-card text-lg text-muted"
        >
          ⚙
        </Link>
      </header>

      <div className="flex flex-1 flex-col gap-2.5 px-4 pb-28">
        {recordings?.map((rec) => (
          <Link
            key={rec.id}
            href={`/recordings/${rec.id}`}
            className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3.5 active:bg-paper"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-[15px] font-bold">{rec.title}</div>
              <StatusBadge status={rec.run_status} />
            </div>
            <div className="flex items-center gap-2.5 text-xs text-soft">
              <span>{formatDateTime(rec.created_at)}</span>
              <span>·</span>
              <span>{formatDuration(rec.duration_sec)}</span>
              <ReviewBadge count={rec.review_count} />
            </div>
          </Link>
        ))}
        {recordings && recordings.length === 0 && (
          <div className="mt-16 text-center text-sm leading-relaxed text-faint">
            まだ録音がありません。
            <br />
            右下の「＋」から音声ファイルを追加してください。
          </div>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".m4a,.mp3,.wav,audio/mp4,audio/x-m4a,audio/mpeg,audio/wav"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />
      <button
        aria-label="音声を追加"
        onClick={() => fileInput.current?.click()}
        className="fixed bottom-6 right-5 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-[28px] font-medium text-white shadow-[0_8px_20px_rgba(181,84,58,0.35)] active:bg-accent-deep"
      >
        ＋
      </button>

      {uploading !== null && (
        <UploadOverlay
          filename={uploading}
          error={uploadError}
          onClose={() => {
            setUploading(null);
            setUploadError(null);
          }}
        />
      )}
    </main>
  );
}
