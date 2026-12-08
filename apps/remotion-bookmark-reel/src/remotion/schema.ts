import { z } from "zod";

export const VIDEO_FPS = 30;
export const VIDEO_WIDTH = 1280;
export const VIDEO_HEIGHT = 720;

export const TITLE_DURATION = 90;
export const ITEM_DURATION = 90;
export const OUTRO_DURATION = 90;

export const itemSchema = z.object({
  title: z.string().min(1, "Each item needs a title or URL"),
  note: z.string().default(""),
  handle: z.string().default(""),
});

export const themeSchema = z.object({
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a hex color"),
  mode: z.enum(["dark", "light"]),
});

export const reelSchema = z.object({
  title: z.string().min(1),
  theme: themeSchema,
  items: z.array(itemSchema).min(1).max(6),
});

export type ReelItem = z.infer<typeof itemSchema>;
export type ReelTheme = z.infer<typeof themeSchema>;
export type ReelProps = z.infer<typeof reelSchema>;

/**
 * Title card + one card per item + outro. With the default timings a
 * 3-item reel is 15s and a 5-item reel is 20.5s at 30 fps.
 */
export const calculateReelDuration = (itemCount: number): number =>
  TITLE_DURATION + itemCount * ITEM_DURATION + OUTRO_DURATION;

export const defaultReelProps: ReelProps = {
  title: "Weekly Highlights",
  theme: { accent: "#38bdf8", mode: "dark" },
  items: [
    {
      title: "Something interesting",
      note: "A short note about why it mattered this week.",
      handle: "@someone",
    },
  ],
};
