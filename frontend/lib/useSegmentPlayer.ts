"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePersistentState } from "./hooks";
import type { Segment } from "./types";

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1.0] as const;

/**
 * 区間再生プレイヤー（仕様6章・14.3）。
 *
 * 元音声1本を <audio> で持ち、区間の start_time〜end_time をシーク再生する。
 * - カードタップ → その区間の頭にシークして再生
 * - 連続再生OFF（既定）→ 現在区間をループ / ON → 表示中リストを順送り
 * - segments には「表示中の（フィルタ後の）区間」を渡す。連続再生の対象範囲が
 *   表示フィルタと連動する（仕様14.3）
 */
export function useSegmentPlayer(segments: Segment[]) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  // 連続再生はデフォルトOFF（区間リピートが既定の学習スタイル。端末には記憶しない）
  const [continuous, setContinuous] = useState(false);
  const [rate, setRate] = usePersistentState<number>("tingdong.rate", 1.0);
  const [position, setPosition] = useState(0);

  // timeupdate ハンドラ内での stale closure を避ける（renderの外で更新）
  const segmentsRef = useRef(segments);
  const currentIdRef = useRef(currentId);
  const continuousRef = useRef(continuous);
  useEffect(() => {
    segmentsRef.current = segments;
    currentIdRef.current = currentId;
    continuousRef.current = continuous;
  });

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  const playSegment = useCallback(
    (seg: Segment) => {
      const audio = audioRef.current;
      if (!audio) return;
      // effect での ref 更新を待つと再生開始直後の timeupdate が前区間と比較される
      currentIdRef.current = seg.id;
      setCurrentId(seg.id);
      audio.currentTime = seg.start_time;
      audio.playbackRate = rate;
      void audio.play();
    },
    [rate],
  );

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    const segs = segmentsRef.current;
    const current = segs.find((s) => s.id === currentIdRef.current);
    if (current) {
      audio.playbackRate = rate;
      void audio.play();
    } else if (segs.length > 0) {
      playSegment(segs[0]);
    }
  }, [playSegment, rate]);

  const step = useCallback(
    (delta: 1 | -1) => {
      const segs = segmentsRef.current;
      if (segs.length === 0) return;
      const idx = segs.findIndex((s) => s.id === currentIdRef.current);
      const next = idx === -1 ? segs[0] : segs[idx + delta];
      if (next) playSegment(next);
    },
    [playSegment],
  );

  /** 現在区間（未選択なら表示リスト先頭）を頭から再生（Aキー） */
  const restartCurrent = useCallback(() => {
    const segs = segmentsRef.current;
    const seg =
      segs.find((s) => s.id === currentIdRef.current) ?? segs[0];
    if (seg) playSegment(seg);
  }, [playSegment]);

  /** 指定秒だけ巻き戻す（Bキー）。現在区間の頭でクランプし、区間は跨がない */
  const rewind = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const seg = segmentsRef.current.find(
      (s) => s.id === currentIdRef.current,
    );
    const floor = seg ? seg.start_time : 0;
    const time = Math.max(floor, audio.currentTime - seconds);
    audio.currentTime = time;
    setPosition(time);
  }, []);

  const onTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setPosition(audio.currentTime);
    const segs = segmentsRef.current;
    const current = segs.find((s) => s.id === currentIdRef.current);
    if (!current || audio.paused) return;
    if (audio.currentTime >= current.end_time - 0.05) {
      if (!continuousRef.current) {
        // 連続再生OFF: 現在区間をループ
        audio.currentTime = current.start_time;
        return;
      }
      const idx = segs.findIndex((s) => s.id === current.id);
      const next = segs[idx + 1];
      if (next) {
        currentIdRef.current = next.id;
        setCurrentId(next.id);
        audio.currentTime = next.start_time;
      } else {
        audio.pause(); // 末尾で停止（仕様14.7の初期実装方針）
      }
    }
  }, []);

  /** 進捗バーからの時刻シーク。該当区間があれば現在区間も切り替える */
  const seekTo = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    setPosition(time);
    const seg = segmentsRef.current.find(
      (s) => time >= s.start_time && time < s.end_time,
    );
    if (seg) {
      currentIdRef.current = seg.id;
      setCurrentId(seg.id);
    }
  }, []);

  const audioProps = {
    ref: audioRef,
    onTimeUpdate,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    preload: "metadata" as const,
  };

  return {
    audioProps,
    currentId,
    playing,
    continuous,
    setContinuous,
    rate,
    setRate,
    position,
    playSegment,
    toggle,
    next: () => step(1),
    prev: () => step(-1),
    seekTo,
    restartCurrent,
    rewind,
  };
}

export type SegmentPlayer = ReturnType<typeof useSegmentPlayer>;
