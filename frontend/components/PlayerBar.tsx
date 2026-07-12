"use client";

import { useState } from "react";
import { formatClock } from "@/lib/format";
import type { Segment } from "@/lib/types";
import { PLAYBACK_RATES, type SegmentPlayer } from "@/lib/useSegmentPlayer";

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!on)}
      className="flex items-center gap-[7px] whitespace-nowrap text-xs font-medium text-player-text"
    >
      <span
        className={`relative inline-block h-5 w-[34px] shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-player-line"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "right-0.5" : "left-0.5"}`}
        />
      </span>
      {label}
    </button>
  );
}

/** 下部固定プレイヤーバー（モック1c/1d・仕様14.3）。
 * 常時は再生系のみ1段。⌃ でピンイン/翻訳トグル＋速度4段を展開。
 * シークバーは再生中の区間に限定し、区間内の相対時間で表示する。 */
export function PlayerBar({
  player,
  currentSegment,
  showPinyin,
  setShowPinyin,
  showJapanese,
  setShowJapanese,
}: {
  player: SegmentPlayer;
  currentSegment: Segment | null;
  showPinyin: boolean;
  setShowPinyin: (v: boolean) => void;
  showJapanese: boolean;
  setShowJapanese: (v: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const segLength = currentSegment
    ? currentSegment.end_time - currentSegment.start_time
    : 0;
  const segElapsed = currentSegment
    ? Math.min(
        segLength,
        Math.max(0, player.position - currentSegment.start_time),
      )
    : 0;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-player pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-5xl flex-col gap-2.5 px-4 pb-4 pt-3 md:px-7">
        {expanded && (
          <div className="flex items-center justify-between gap-3 border-b border-player-line pb-2.5">
            <div className="flex items-center gap-4">
              <Toggle label="ピンイン" on={showPinyin} onChange={setShowPinyin} />
              <Toggle label="翻訳" on={showJapanese} onChange={setShowJapanese} />
            </div>
            <div className="flex items-center gap-1.5">
              {PLAYBACK_RATES.map((r) => (
                <button
                  key={r}
                  onClick={() => player.setRate(r)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                    player.rate === r
                      ? "bg-accent text-white"
                      : "border border-player-border text-soft"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              aria-label="前の区間"
              onClick={player.prev}
              className="text-xl text-player-muted"
            >
              ⏮
            </button>
            <button
              aria-label={player.playing ? "停止" : "再生"}
              onClick={player.toggle}
              className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-accent text-white active:bg-accent-deep"
            >
              {player.playing ? (
                <span className="flex gap-1">
                  <span className="h-4 w-[5px] rounded-[2px] bg-white" />
                  <span className="h-4 w-[5px] rounded-[2px] bg-white" />
                </span>
              ) : (
                <span className="pl-[3px] text-lg">▶</span>
              )}
            </button>
            <button
              aria-label="次の区間"
              onClick={player.next}
              className="text-xl text-player-muted"
            >
              ⏭
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => player.setContinuous(!player.continuous)}
              className={`whitespace-nowrap rounded-full border px-2.5 py-[5px] text-xs font-bold ${
                player.continuous
                  ? "border-player-border bg-accent/15 text-accent"
                  : "border-player-border text-player-text"
              }`}
            >
              ⏩ 連続再生
            </button>
            {!expanded && (
              <span className="rounded-full border border-player-border px-2.5 py-[5px] text-xs font-bold text-player-text">
                {player.rate}×
              </span>
            )}
            <button
              aria-label={expanded ? "閉じる" : "表示切替・速度"}
              onClick={() => setExpanded(!expanded)}
              className="px-1 text-sm text-soft"
            >
              {expanded ? "⌄" : "⌃"}
            </button>
          </div>
        </div>

        {/* 区間限定シークバー（区間内の相対時間で表示） */}
        <div className="flex items-center gap-2.5 text-[10px] text-soft">
          <span className="w-8 text-right tabular-nums">
            {formatClock(segElapsed)}
          </span>
          <div
            className={`relative h-1 flex-1 rounded-full bg-player-line ${
              currentSegment ? "cursor-pointer" : ""
            }`}
            onClick={(e) => {
              if (!currentSegment || segLength <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / rect.width),
              );
              player.seekTo(currentSegment.start_time + ratio * segLength);
            }}
          >
            <div
              className="absolute bottom-0 left-0 top-0 rounded-full bg-accent"
              style={{
                width:
                  segLength > 0
                    ? `${Math.min(100, (segElapsed / segLength) * 100)}%`
                    : "0%",
              }}
            />
          </div>
          <span className="w-10 tabular-nums">{formatClock(segLength)}</span>
        </div>
      </div>
    </div>
  );
}
