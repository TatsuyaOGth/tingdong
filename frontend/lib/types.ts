export type RunStatus = "queued" | "running" | "done" | "failed" | "canceled";

export interface RecordingListItem {
  id: string;
  title: string;
  duration_sec: number | null;
  created_at: string;
  run_id: string | null;
  run_status: RunStatus | null;
  review_count: number;
}

export interface Run {
  id: string;
  recording_id: string;
  whisper_model: string;
  language_hint: string | null;
  params_json: string;
  status: RunStatus;
  created_at: string;
  busy?: { transcribe: boolean; translate: boolean; correct: boolean };
  /** 非同期ジョブ（翻訳など）の最終エラー。seq で通知済み判定を行う */
  last_error?: { message: string; kind: string; seq: number } | null;
}

export interface RecordingDetail {
  id: string;
  title: string;
  original_path: string;
  normalized_path: string | null;
  duration_sec: number | null;
  created_at: string;
  run: Run | null;
  segments_total: number;
  review_count: number;
  note_count: number;
  correction_count: number;
  untranslated_count: number;
}

export interface CorrectionCandidate {
  id: string;
  segment_id: string;
  candidate_text: string;
  reason: string | null;
  status: "suggested" | "accepted" | "rejected";
  created_at: string;
}

export interface Segment {
  id: string;
  run_id: string;
  seq: number;
  start_time: number;
  end_time: number;
  raw_chinese: string;
  corrected_chinese: string | null;
  pinyin: string | null;
  japanese: string | null;
  japanese_manual: 0 | 1;
  risk_score: number;
  risk_json: string | null;
  metrics_json: string | null;
  learning_status: "none" | "review";
  note: string | null;
  candidates: CorrectionCandidate[];
}

export interface DictionaryEntry {
  id: string;
  hanzi: string;
  pinyin: string;
  context: string | null;
}

export interface AppSettings {
  id: string;
  whisper_model: string;
  language_hint: string | null;
  params_json: string;
  /** 翻訳・補正に使うOllamaモデル名 */
  ollama_model: string | null;
  /** 1 = thinkingモデルの思考モードを許可（遅くなるが精度が上がる場合がある） */
  ollama_think: 0 | 1;
  updated_at: string;
}

export interface SegmentPatch {
  corrected_chinese?: string | null;
  pinyin?: string | null;
  japanese?: string | null;
  learning_status?: "none" | "review";
  note?: string | null;
}

/** 表示上の「現在の原文」（仕様3.3: corrected_chinese ?? raw_chinese） */
export function currentText(seg: Segment): string {
  return seg.corrected_chinese ?? seg.raw_chinese;
}
