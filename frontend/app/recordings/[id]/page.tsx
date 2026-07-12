"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlayerBar } from "@/components/PlayerBar";
import { SegmentCard } from "@/components/SegmentCard";
import { toast, toastError } from "@/components/Toast";
import { DeleteConfirm } from "@/components/dialogs/DeleteConfirm";
import { RerunConfirm } from "@/components/dialogs/RerunConfirm";
import { TranslateMenu } from "@/components/dialogs/TranslateMenu";
import { api } from "@/lib/api";
import { RUN_STATUS_LABEL, formatDuration } from "@/lib/format";
import { usePersistentState, useRecording, useRun, useSegments } from "@/lib/hooks";
import { useSegmentPlayer } from "@/lib/useSegmentPlayer";

type Filter = "all" | "review";

/** 学習・再生画面（モック1c/1d、Mac幅=1h・仕様14.3〜14.5） */
export default function RecordingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const { data: detail, mutate: mutateDetail } = useRecording(id);
  const run = detail?.run ?? null;
  const runId = run?.status === "done" ? run.id : null;
  const { data: liveRun, mutate: mutateRun } = useRun(run ? run.id : null);
  const busyTranslate = liveRun?.busy?.translate ?? false;
  const { data: segments, mutate: mutateSegments } = useSegments(
    runId,
    busyTranslate,
  );

  const [filter, setFilter] = useState<Filter>("all");
  const [showPinyin, setShowPinyin] = usePersistentState("tingdong.showPinyin", true);
  const [showJapanese, setShowJapanese] = usePersistentState(
    "tingdong.showJapanese",
    true,
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [rerunOpen, setRerunOpen] = useState(false);

  const visibleSegments = useMemo(
    () =>
      (segments ?? []).filter(
        (s) => filter === "all" || s.learning_status === "review",
      ),
    [segments, filter],
  );

  const player = useSegmentPlayer(visibleSegments);

  // 連続再生で区間が進んだら再生中カードへ自動スクロール（仕様6章）
  const prevIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (player.currentId && player.currentId !== prevIdRef.current) {
      document
        .getElementById(`seg-${player.currentId}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    prevIdRef.current = player.currentId;
  }, [player.currentId]);

  // 翻訳ジョブ完了時に区間と集計を取り直す
  const prevBusyRef = useRef(false);
  useEffect(() => {
    if (prevBusyRef.current && !busyTranslate) {
      void mutateSegments();
      void mutateDetail();
      if (!liveRun?.last_error) toast("翻訳が完了しました");
    }
    prevBusyRef.current = busyTranslate;
  }, [busyTranslate, liveRun, mutateSegments, mutateDetail]);

  // 翻訳など非同期ジョブの失敗をトーストで通知する。
  // busy の true を観測できないほど早く失敗しても（Ollama未起動＝即エラー）、
  // seq の増加で確実に1回だけ通知される。ページ表示前の古いエラーは通知しない
  const seenError = useRef<{ initialized: boolean; seq: number } | null>(null);
  useEffect(() => {
    if (!liveRun) return;
    const err = liveRun.last_error;
    if (seenError.current === null) {
      seenError.current = { initialized: true, seq: err?.seq ?? 0 };
      return;
    }
    if (err && err.seq > seenError.current.seq) {
      seenError.current.seq = err.seq;
      if (err.kind === "translate") {
        toast(
          "翻訳に失敗しました。Ollamaの起動とモデルを確認してください。",
          "error",
        );
      }
    }
  }, [liveRun]);

  // memo化した SegmentCard に渡すため useCallback で同一性を保つ
  const onChanged = useCallback(() => {
    void mutateSegments();
    void mutateDetail();
    void mutateRun();
    // フェイク等でジョブが一瞬で終わり busy を観測できなかった場合の保険
    setTimeout(() => {
      void mutateSegments();
      void mutateDetail();
      void mutateRun(); // 即失敗した場合の last_error もここで拾う
    }, 1500);
  }, [mutateSegments, mutateDetail, mutateRun]);

  const { playSegment } = player;
  const onTapSegment = useCallback(
    (s: (typeof visibleSegments)[number]) => {
      playSegment(s);
      // 再タップでは閉じない（テキスト選択コピー等のため）。閉じるのはボタンから
      setExpandedId(s.id);
    },
    [playSegment],
  );
  const collapseSegment = useCallback(() => setExpandedId(null), []);

  // キーボードショートカット: Space=再生/停止, A=区間の頭から, B=1秒戻る
  const { toggle, restartCurrent, rewind } = player;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      // 入力フォームにフォーカスがある間はショートカットを無効化
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === " ") {
        e.preventDefault(); // ページスクロールを抑止
        toggle();
      } else if (e.key === "a" || e.key === "A") {
        restartCurrent();
      } else if (e.key === "b" || e.key === "B") {
        rewind(1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle, restartCurrent, rewind]);

  const currentSegment =
    visibleSegments.find((s) => s.id === player.currentId) ?? null;

  async function handleTranslate(scope: "all" | "untranslated") {
    setTranslateOpen(false);
    if (!run) return;
    try {
      await api.translate(run.id, scope);
      toast(scope === "all" ? "全区間の翻訳を開始しました" : "未翻訳区間の翻訳を開始しました");
      // busy 検知のポーリングを起こす
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }

  async function handleDelete() {
    try {
      await api.deleteRecording(id);
      toast("録音を削除しました");
      router.push("/");
    } catch (e) {
      toastError(e);
    }
  }

  async function handleRerun(overrides: {
    whisper_model: string;
    language_hint: string;
    params_json: string;
  }) {
    try {
      await api.transcribe(id, overrides);
      setRerunOpen(false);
      setExpandedId(null);
      await mutateDetail();
    } catch (e) {
      toastError(e);
    }
  }

  async function handleRegeneratePinyin() {
    setMenuOpen(false);
    if (!run) return;
    try {
      const res = await api.regeneratePinyin(run.id);
      toast(`ピンインを再生成しました（${res.regenerated}区間）`);
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }

  async function handleCancel() {
    if (!run) return;
    try {
      await api.cancelRun(run.id);
      await mutateDetail();
    } catch (e) {
      toastError(e);
    }
  }

  if (!detail) {
    return (
      <main className="flex flex-1 items-center justify-center text-sm text-faint">
        読み込み中…
      </main>
    );
  }

  const metaLine = [
    formatDuration(detail.duration_sec),
    run?.status === "done" ? `${detail.segments_total}区間` : null,
    run ? RUN_STATUS_LABEL[run.status] : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
      <header className="sticky top-0 z-30 flex flex-col gap-3 border-b border-line-soft bg-surface px-4 pb-3 pt-[18px] md:px-7">
        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            aria-label="ライブラリへ戻る"
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] border border-line-mid bg-card text-base text-muted"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-bold">{detail.title}</div>
            <div className="text-[11px] text-soft">
              {metaLine}
              {busyTranslate && (
                <span className="ml-2 font-bold text-accent">翻訳中…</span>
              )}
            </div>
          </div>
          {run?.status === "done" && (
            <div className="relative shrink-0">
              <button
                onClick={() => setTranslateOpen(!translateOpen)}
                className="flex h-[34px] items-center rounded-[10px] bg-accent px-3.5 text-[13px] font-bold text-white active:bg-accent-deep"
              >
                翻訳
              </button>
              {translateOpen && (
                <TranslateMenu
                  total={detail.segments_total}
                  untranslated={detail.untranslated_count}
                  onSelect={(scope) => void handleTranslate(scope)}
                  onClose={() => setTranslateOpen(false)}
                />
              )}
            </div>
          )}
          <div className="relative shrink-0">
            <button
              aria-label="その他の操作"
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-line-mid bg-card text-base text-muted"
            >
              ⋯
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-full z-50 mt-2 w-[210px] overflow-hidden rounded-[14px] border border-line-mid bg-card shadow-[0_12px_30px_rgba(60,45,30,0.18)]">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setRerunOpen(true);
                    }}
                    className="w-full border-b border-[#f0e8da] px-4 py-3 text-left text-sm font-medium active:bg-paper"
                  >
                    文字起こしを再実行
                  </button>
                  {run?.status === "done" && (
                    <button
                      onClick={() => void handleRegeneratePinyin()}
                      className="w-full border-b border-[#f0e8da] px-4 py-3 text-left text-sm font-medium active:bg-paper"
                    >
                      ピンインを再生成
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setDeleteOpen(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-danger active:bg-paper"
                  >
                    録音を削除
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {run?.status === "done" && (
          <div className="flex gap-[3px] rounded-xl bg-[#efe7da] p-[3px] md:max-w-[280px]">
            {(["all", "review"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex-1 rounded-[9px] py-[7px] text-center text-[13px] ${
                  filter === f
                    ? "bg-card font-bold shadow-[0_1px_3px_rgba(60,45,30,0.10)]"
                    : "font-medium text-soft"
                }`}
              >
                {f === "all" ? "全区間" : "要復習のみ"}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* 本文 */}
      {run == null && (
        <StatusPanel label="文字起こしがまだ実行されていません">
          <button
            onClick={() => setRerunOpen(true)}
            className="rounded-[11px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white"
          >
            文字起こしを開始
          </button>
        </StatusPanel>
      )}
      {run && (run.status === "queued" || run.status === "running") && (
        <StatusPanel
          spinner
          label={RUN_STATUS_LABEL[run.status]}
          sub="完了すると自動で区間が表示されます"
        >
          <button
            onClick={() => void handleCancel()}
            className="rounded-[11px] border border-line-input px-5 py-2.5 text-[13px] font-bold text-muted"
          >
            キャンセル
          </button>
        </StatusPanel>
      )}
      {run && (run.status === "failed" || run.status === "canceled") && (
        <StatusPanel
          label={
            run.status === "failed"
              ? "文字起こしに失敗しました"
              : "文字起こしはキャンセルされました"
          }
          sub="設定を変えて再実行できます"
        >
          <button
            onClick={() => setRerunOpen(true)}
            className="rounded-[11px] bg-accent px-5 py-2.5 text-[13px] font-bold text-white"
          >
            再実行
          </button>
        </StatusPanel>
      )}

      {run?.status === "done" && (
        <div className="flex flex-col gap-2.5 px-3.5 pb-48 pt-3 md:grid md:grid-cols-2 md:items-start md:gap-3 md:px-7">
          {visibleSegments.map((seg) => (
            <SegmentCard
              key={seg.id}
              seg={seg}
              isCurrent={player.currentId === seg.id}
              playing={player.playing && player.currentId === seg.id}
              showPinyin={showPinyin}
              showJapanese={showJapanese}
              expanded={expandedId === seg.id}
              onTap={onTapSegment}
              onClose={collapseSegment}
              onChanged={onChanged}
            />
          ))}
          {visibleSegments.length === 0 && (
            <div className="col-span-full mt-16 text-center text-sm text-faint">
              {filter === "review"
                ? "要復習にチェックした区間はまだありません"
                : "区間がありません"}
            </div>
          )}
        </div>
      )}

      {/* 元音声1本を <audio> で保持（区間はシークで再生、仕様6章） */}
      <audio {...player.audioProps} src={api.audioUrl(id)} />

      {run?.status === "done" && (
        <PlayerBar
          player={player}
          currentSegment={currentSegment}
          showPinyin={showPinyin}
          setShowPinyin={setShowPinyin}
          showJapanese={showJapanese}
          setShowJapanese={setShowJapanese}
        />
      )}

      {deleteOpen && (
        <DeleteConfirm
          detail={detail}
          onConfirm={handleDelete}
          onClose={() => setDeleteOpen(false)}
        />
      )}
      {rerunOpen && (
        <RerunSettingsLoader
          run={run}
          onConfirm={handleRerun}
          onClose={() => setRerunOpen(false)}
        />
      )}
    </main>
  );
}

function StatusPanel({
  label,
  sub,
  spinner,
  children,
}: {
  label: string;
  sub?: string;
  spinner?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 pb-24">
      {spinner && (
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-line-soft border-t-accent" />
      )}
      <div className="text-center">
        <div className="text-[15px] font-bold">{label}</div>
        {sub && <div className="mt-1 text-xs text-faint">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

/** 再実行ダイアログに app_settings のデフォルトを流し込む */
function RerunSettingsLoader({
  run,
  onConfirm,
  onClose,
}: {
  run: Parameters<typeof RerunConfirm>[0]["run"];
  onConfirm: Parameters<typeof RerunConfirm>[0]["onConfirm"];
  onClose: () => void;
}) {
  const [defaults, setDefaults] = useState<
    Parameters<typeof RerunConfirm>[0]["defaults"] | null
  >(null);
  useEffect(() => {
    api
      .getSettings()
      .then((s) =>
        setDefaults({
          whisper_model: s.whisper_model,
          language_hint: s.language_hint,
          params_json: s.params_json,
        }),
      )
      .catch(toastError);
  }, []);
  if (!defaults) return null;
  return (
    <RerunConfirm
      run={run}
      defaults={defaults}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
