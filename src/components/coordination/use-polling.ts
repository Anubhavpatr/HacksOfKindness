"use client";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import { PollingController, type PollState } from "@/features/workspace/polling";
import { requestJson } from "@/features/workspace/responses";
export function usePolling<T>(url: string, schema: z.ZodType<T>) {
  const [state, setState] = useState<PollState<T>>({ data: null, stale: false, loading: true, lastSuccess: null, status: null });
  const poll = useRef<PollingController<T> | null>(null);
  useEffect(() => {
    const controller = new PollingController(signal => requestJson(url, schema, { signal }), setState, () => !document.hidden);
    poll.current = controller;
    const visible = () => { if (document.hidden) controller.cancel(); else void controller.refresh(); };
    const online = () => void controller.refresh();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    controller.start();
    return () => { controller.dispose(); poll.current = null; document.removeEventListener("visibilitychange", visible); window.removeEventListener("online", online); };
  }, [url, schema]);
  return { ...state, refresh: () => poll.current?.refresh(), pause: () => poll.current?.pause(), resume: () => poll.current?.resume(), publish: (data: T) => poll.current?.publish(data) };
}
