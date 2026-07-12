import { RUN_STATUS_LABEL } from "@/lib/format";
import type { RunStatus } from "@/lib/types";

const STYLES: Record<RunStatus, string> = {
  done: "bg-ok-bg text-ok-text",
  running: "bg-warn-bg text-warn-text",
  queued: "bg-wait-bg text-wait-text",
  failed: "bg-fail-bg text-fail-text",
  canceled: "bg-wait-bg text-wait-text",
};

export function StatusBadge({ status }: { status: RunStatus | null }) {
  if (!status) return null;
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2 py-[3px] text-[11px] font-bold ${STYLES[status]}`}
    >
      {RUN_STATUS_LABEL[status]}
    </span>
  );
}

export function ReviewBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto whitespace-nowrap rounded-full bg-review-bg px-2 py-[2px] text-[11px] font-bold text-accent">
      要復習 {count}件
    </span>
  );
}
