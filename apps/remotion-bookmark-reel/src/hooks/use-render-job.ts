import { useCallback, useEffect, useRef, useState } from "react";
import type { ReelProps } from "@/remotion/schema";

type JobStatus = {
  id: string;
  state: "bundling" | "rendering" | "done" | "error";
  progress: number;
  error?: string;
};

export type RenderJob = {
  start: (props: ReelProps) => Promise<void>;
  isRunning: boolean;
  progress: number;
  statusText: string;
  downloadUrl: string | null;
  error: string | null;
};

export const useRenderJob = (): RenderJob => {
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimer.current !== null) {
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const start = useCallback(
    async (props: ReelProps) => {
      stopPolling();
      setError(null);
      setJob(null);
      try {
        const res = await fetch("/api/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(props),
        });
        if (!res.ok) {
          throw new Error(
            (await res.text()) || `Render request failed (${res.status})`,
          );
        }
        const { id } = (await res.json()) as { id: string };
        setJob({ id, state: "bundling", progress: 0 });

        pollTimer.current = setInterval(async () => {
          try {
            const statusRes = await fetch(`/api/render/${id}`);
            if (!statusRes.ok) {
              throw new Error(`Status check failed (${statusRes.status})`);
            }
            const status = (await statusRes.json()) as JobStatus;
            setJob(status);
            if (status.state === "done" || status.state === "error") {
              stopPolling();
              if (status.state === "error") {
                setError(status.error ?? "Render failed");
              }
            }
          } catch (err) {
            stopPolling();
            setError(err instanceof Error ? err.message : String(err));
          }
        }, 750);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not reach the render server — is `bun run dev` running?",
        );
      }
    },
    [stopPolling],
  );

  const isRunning =
    job !== null && (job.state === "bundling" || job.state === "rendering");

  const statusText =
    job === null
      ? ""
      : job.state === "bundling"
        ? "Bundling the composition…"
        : job.state === "rendering"
          ? `Rendering frames — ${Math.round(job.progress * 100)}%`
          : job.state === "done"
            ? "Done — your MP4 is ready."
            : (job.error ?? "Render failed");

  return {
    start,
    isRunning,
    progress: job?.progress ?? 0,
    statusText,
    downloadUrl: job?.state === "done" ? `/api/render/${job.id}/download` : null,
    error,
  };
};
