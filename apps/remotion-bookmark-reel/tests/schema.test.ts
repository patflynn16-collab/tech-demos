import { describe, expect, test } from "bun:test";
import sampleReel from "../src/data/sample-reel.json";
import {
  ITEM_DURATION,
  OUTRO_DURATION,
  TITLE_DURATION,
  VIDEO_FPS,
  calculateReelDuration,
  reelSchema,
} from "../src/remotion/schema";

describe("reelSchema", () => {
  test("accepts the bundled sample JSON", () => {
    const result = reelSchema.safeParse(sampleReel);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items.length).toBe(4);
      expect(result.data.theme.mode).toBe("dark");
    }
  });

  test("rejects an empty item list and bad accent colors", () => {
    expect(
      reelSchema.safeParse({
        title: "Reel",
        theme: { accent: "#38bdf8", mode: "dark" },
        items: [],
      }).success,
    ).toBe(false);
    expect(
      reelSchema.safeParse({
        title: "Reel",
        theme: { accent: "sky-blue", mode: "dark" },
        items: [{ title: "One" }],
      }).success,
    ).toBe(false);
  });

  test("fills in defaults for note and handle", () => {
    const parsed = reelSchema.parse({
      title: "Reel",
      theme: { accent: "#38bdf8", mode: "light" },
      items: [{ title: "Just a title" }],
    });
    expect(parsed.items[0]).toEqual({
      title: "Just a title",
      note: "",
      handle: "",
    });
  });
});

describe("calculateReelDuration", () => {
  test("is title + items + outro", () => {
    expect(calculateReelDuration(4)).toBe(
      TITLE_DURATION + 4 * ITEM_DURATION + OUTRO_DURATION,
    );
  });

  test("keeps 3-5 item reels in the 15-20s target range", () => {
    const secondsFor = (count: number) =>
      calculateReelDuration(count) / VIDEO_FPS;
    expect(secondsFor(3)).toBeGreaterThanOrEqual(15);
    expect(secondsFor(5)).toBeLessThanOrEqual(21);
  });
});
