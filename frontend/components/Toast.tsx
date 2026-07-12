"use client";

import { useEffect, useState } from "react";

type ToastMessage = { id: number; text: string; kind: "error" | "info" };

const listeners = new Set<(t: ToastMessage) => void>();
let seq = 0;

export function toast(text: string, kind: "error" | "info" = "info") {
  const msg = { id: ++seq, text, kind };
  listeners.forEach((l) => l(msg));
}

export function toastError(e: unknown) {
  toast(e instanceof Error ? e.message : "エラーが発生しました", "error");
}

export function Toaster() {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const listener = (msg: ToastMessage) => {
      setMessages((prev) => [...prev, msg]);
      setTimeout(() => {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      }, 4000);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (messages.length === 0) return null;
  return (
    <div className="fixed left-1/2 top-4 z-[100] flex w-[calc(100%-32px)] max-w-sm -translate-x-1/2 flex-col gap-2">
      {messages.map((m) => (
        <div
          key={m.id}
          className={`rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            m.kind === "error"
              ? "bg-fail-bg text-fail-text border border-accent-soft"
              : "bg-ink text-paper"
          }`}
        >
          {m.text}
        </div>
      ))}
    </div>
  );
}
