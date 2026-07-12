import type {
  AppSettings,
  DictionaryEntry,
  RecordingDetail,
  RecordingListItem,
  Run,
  Segment,
  SegmentPatch,
  CorrectionCandidate,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      // JSONでないエラー応答はそのまま statusText を使う
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

function json(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export const api = {
  listRecordings: () => request<RecordingListItem[]>("/recordings"),
  uploadRecording: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<RecordingListItem & { run_id: string }>("/recordings", {
      method: "POST",
      body: form,
    });
  },
  getRecording: (id: string) => request<RecordingDetail>(`/recordings/${id}`),
  deleteRecording: (id: string) =>
    request<{ deleted: string }>(`/recordings/${id}`, { method: "DELETE" }),
  transcribe: (
    id: string,
    overrides?: {
      whisper_model?: string;
      language_hint?: string;
      params_json?: string;
    },
  ) => request<Run>(`/recordings/${id}/transcribe`, json("POST", overrides ?? {})),
  audioUrl: (recordingId: string) => `/api/recordings/${recordingId}/audio`,

  getRun: (runId: string) => request<Run>(`/runs/${runId}`),
  cancelRun: (runId: string) =>
    request<Run>(`/runs/${runId}/cancel`, { method: "POST" }),
  listSegments: (runId: string) => request<Segment[]>(`/runs/${runId}/segments`),
  translate: (runId: string, scope: "all" | "untranslated" | "selected", segmentIds?: string[]) =>
    request<{ queued: boolean }>(
      `/runs/${runId}/translate`,
      json("POST", { scope, segment_ids: segmentIds ?? [] }),
    ),
  regeneratePinyin: (runId: string) =>
    request<{ regenerated: number }>(`/runs/${runId}/pinyin`, { method: "POST" }),

  patchSegment: (segmentId: string, patch: SegmentPatch) =>
    request<Segment>(`/segments/${segmentId}`, json("PATCH", patch)),
  generateCorrection: (segmentId: string) =>
    request<CorrectionCandidate>(`/segments/${segmentId}/correction`, {
      method: "POST",
    }),
  acceptCorrection: (segmentId: string, candidateId: string) =>
    request<Segment>(
      `/segments/${segmentId}/correction/accept`,
      json("POST", { candidate_id: candidateId }),
    ),
  rejectCorrection: (segmentId: string, candidateId: string) =>
    request<{ rejected: string }>(
      `/segments/${segmentId}/correction/reject`,
      json("POST", { candidate_id: candidateId }),
    ),

  listDictionary: () => request<DictionaryEntry[]>("/pinyin-dictionary"),
  createDictionaryEntry: (entry: { hanzi: string; pinyin: string; context?: string | null }) =>
    request<DictionaryEntry>("/pinyin-dictionary", json("POST", entry)),
  updateDictionaryEntry: (
    id: string,
    entry: { hanzi: string; pinyin: string; context?: string | null },
  ) => request<DictionaryEntry>(`/pinyin-dictionary/${id}`, json("PUT", entry)),
  deleteDictionaryEntry: (id: string) =>
    request<{ deleted: string }>(`/pinyin-dictionary/${id}`, { method: "DELETE" }),

  getSettings: () => request<AppSettings>("/settings"),
  updateSettings: (settings: {
    whisper_model: string;
    language_hint: string | null;
    params_json: string;
    ollama_model: string | null;
    ollama_think: boolean;
  }) => request<AppSettings>("/settings", json("PUT", settings)),
  listOllamaModels: () => request<string[]>("/settings/ollama-models"),
};
