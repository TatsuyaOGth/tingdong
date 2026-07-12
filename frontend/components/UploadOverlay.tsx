"use client";

/** 取り込み中オーバーレイ（モック1b・仕様14.2: 専用画面なし、その場でスピナーのみ） */
export function UploadOverlay({
  filename,
  error,
  onClose,
}: {
  filename: string;
  error: string | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30">
      <div className="flex w-[280px] flex-col items-center gap-4 rounded-[20px] bg-card px-8 py-7 shadow-2xl">
        {error === null ? (
          <>
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-line-soft border-t-accent" />
            <div className="flex flex-col items-center gap-1">
              <div className="text-[15px] font-bold">アップロード中</div>
              <div className="max-w-full truncate text-xs text-soft">{filename}</div>
            </div>
            <div className="text-center text-[11px] leading-relaxed text-faint">
              完了後、自動でライブラリに戻り
              <br />
              デフォルト設定で文字起こしを開始します
            </div>
          </>
        ) : (
          <>
            <div className="text-[15px] font-bold text-fail-text">
              アップロードできませんでした
            </div>
            <div className="text-center text-xs leading-relaxed text-muted">{error}</div>
            <button
              onClick={onClose}
              className="rounded-[10px] border border-line-input px-5 py-2 text-sm font-bold text-muted"
            >
              閉じる
            </button>
          </>
        )}
      </div>
    </div>
  );
}
