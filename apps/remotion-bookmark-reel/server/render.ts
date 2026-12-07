import { mkdir } from "node:fs/promises";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { COMPOSITION_ID } from "../src/remotion/Root";
import { reelSchema } from "../src/remotion/schema";

const PORT = Number(process.env.RENDER_PORT ?? 3001);
const OUT_DIR = path.join(import.meta.dirname, "..", "out");

type Job = {
  id: string;
  state: "bundling" | "rendering" | "done" | "error";
  progress: number;
  error?: string;
  outputFile?: string;
};

const jobs = new Map<string, Job>();

// Bundling the composition with webpack takes a few seconds; do it once
// and reuse the serve URL for every render.
let bundlePromise: Promise<string> | null = null;
const getBundle = (): Promise<string> => {
  bundlePromise ??= bundle({
    entryPoint: path.join(import.meta.dirname, "..", "src", "remotion", "index.ts"),
  });
  return bundlePromise;
};

const runRender = async (job: Job, inputProps: unknown): Promise<void> => {
  try {
    const serveUrl = await getBundle();
    const composition = await selectComposition({
      serveUrl,
      id: COMPOSITION_ID,
      inputProps: inputProps as Record<string, unknown>,
    });

    job.state = "rendering";
    await mkdir(OUT_DIR, { recursive: true });
    const outputLocation = path.join(OUT_DIR, `reel-${job.id}.mp4`);

    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation,
      inputProps: inputProps as Record<string, unknown>,
      onProgress: ({ progress }) => {
        job.progress = progress;
      },
    });

    job.outputFile = outputLocation;
    job.progress = 1;
    job.state = "done";
    console.log(`[render] job ${job.id} finished: ${outputLocation}`);
  } catch (err) {
    job.state = "error";
    job.error = err instanceof Error ? err.message : String(err);
    console.error(`[render] job ${job.id} failed:`, err);
  }
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Bun.serve({
  port: PORT,
  idleTimeout: 120,
  routes: {
    "/api/render": {
      POST: async (req) => {
        const parsed = reelSchema.safeParse(await req.json());
        if (!parsed.success) {
          return json(
            { error: parsed.error.issues[0]?.message ?? "Invalid props" },
            400,
          );
        }
        const id = crypto.randomUUID().slice(0, 8);
        const job: Job = { id, state: "bundling", progress: 0 };
        jobs.set(id, job);
        void runRender(job, parsed.data);
        return json({ id });
      },
    },
    "/api/render/:id": (req) => {
      const job = jobs.get(req.params.id);
      if (!job) {
        return json({ error: "Unknown job" }, 404);
      }
      const { id, state, progress, error } = job;
      return json({ id, state, progress, error });
    },
    "/api/render/:id/download": (req) => {
      const job = jobs.get(req.params.id);
      if (!job || job.state !== "done" || !job.outputFile) {
        return json({ error: "Not ready" }, 404);
      }
      return new Response(Bun.file(job.outputFile), {
        headers: {
          "Content-Type": "video/mp4",
          "Content-Disposition": 'attachment; filename="reel.mp4"',
        },
      });
    },
  },
  fetch: () => json({ error: "Not found" }, 404),
});

console.log(`[render] server listening on http://localhost:${PORT}`);
