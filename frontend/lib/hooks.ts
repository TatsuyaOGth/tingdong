"use client";

import { useCallback, useSyncExternalStore } from "react";
import useSWR from "swr";
import { api } from "./api";
import type { RecordingDetail, RecordingListItem, Segment } from "./types";

const ACTIVE: Array<string | null> = ["queued", "running"];

/** 録音一覧。文字起こしが動いている間だけ2秒ポーリング（仕様14.2） */
export function useRecordings() {
  return useSWR<RecordingListItem[]>("recordings", () => api.listRecordings(), {
    refreshInterval: (data) =>
      data?.some((r) => ACTIVE.includes(r.run_status)) ? 2000 : 0,
  });
}

/** 録音詳細。文字起こし・翻訳・補正ジョブが動いている間だけポーリング */
export function useRecording(id: string | null) {
  return useSWR<RecordingDetail>(
    id ? `recording:${id}` : null,
    () => api.getRecording(id!),
    {
      refreshInterval: (data) => {
        const run = data?.run;
        if (!run) return 0;
        if (ACTIVE.includes(run.status)) return 2000;
        return 0;
      },
    },
  );
}

/** run の区間一覧。busy(翻訳など)の間は呼び出し側が mutate で更新する */
export function useSegments(runId: string | null, poll: boolean) {
  return useSWR<Segment[]>(
    runId ? `segments:${runId}` : null,
    () => api.listSegments(runId!),
    { refreshInterval: poll ? 2000 : 0 },
  );
}

/** run 単体（busyフラグ付き）。学習画面で翻訳ジョブの進行を検知する */
export function useRun(runId: string | null) {
  return useSWR(runId ? `run:${runId}` : null, () => api.getRun(runId!), {
    refreshInterval: (data) => {
      if (!data) return 0;
      if (ACTIVE.includes(data.status)) return 2000;
      const busy = data.busy;
      return busy && (busy.translate || busy.correct || busy.transcribe) ? 2000 : 0;
    },
  });
}

// 同一タブ内での localStorage 変更を購読者へ通知する（storage イベントは別タブのみ）
const storageListeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  storageListeners.get(key)?.forEach((cb) => cb());
}

/** localStorage に永続化される状態（ピンイン/翻訳表示・再生速度、仕様6章）。
 * 値は boolean / number などの primitive を想定（snapshot の同一性判定のため）。 */
export function usePersistentState<T>(key: string, initial: T) {
  const subscribe = useCallback(
    (cb: () => void) => {
      let set = storageListeners.get(key);
      if (!set) {
        set = new Set();
        storageListeners.set(key, set);
      }
      set.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) cb();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        set.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );

  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const stored = window.localStorage.getItem(key);
        return stored != null ? (JSON.parse(stored) as T) : initial;
      } catch {
        return initial;
      }
    },
    () => initial, // SSR時は初期値
  );

  const set = useCallback(
    (next: T) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // プライベートブラウズ等で失敗しても動作は継続
      }
      notify(key);
    },
    [key],
  );
  return [value, set] as const;
}
