import type { RunStatus } from "./types";

/** 秒 → "12:48" / "1:02:03" */
export function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "–:––";
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

/** 区間ラベル用（"0:04" のように分は0埋めしない） */
export function formatClock(sec: number): string {
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** ISO8601 → "2026/07/10 14:32" */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** run status → 表示文字列（仕様14.1） */
export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  queued: "文字起こし待ち",
  running: "文字起こし中",
  done: "完了",
  failed: "失敗",
  canceled: "キャンセル済み",
};
