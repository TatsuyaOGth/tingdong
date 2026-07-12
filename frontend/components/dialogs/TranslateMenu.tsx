"use client";

/** 「翻訳」タップ時の簡易メニュー（モック1e・仕様14.5）。
 * 「選択区間のみ」は初期実装では見送り。手動編集済みは自動上書きしない。 */
export function TranslateMenu({
  total,
  untranslated,
  onSelect,
  onClose,
}: {
  total: number;
  untranslated: number;
  onSelect: (scope: "all" | "untranslated") => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute right-0 top-full z-50 mt-2 w-[210px] overflow-hidden rounded-[14px] border border-line-mid bg-card shadow-[0_12px_30px_rgba(60,45,30,0.18)]">
        <button
          onClick={() => onSelect("all")}
          className="flex w-full items-center justify-between border-b border-[#f0e8da] px-4 py-3 text-sm font-medium active:bg-paper"
        >
          全区間を翻訳
          <span className="text-[11px] text-faint">{total}件</span>
        </button>
        <button
          onClick={() => onSelect("untranslated")}
          disabled={untranslated === 0}
          className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium active:bg-paper disabled:opacity-50"
        >
          未翻訳のみ翻訳
          <span className="text-[11px] text-faint">{untranslated}件</span>
        </button>
      </div>
    </>
  );
}
