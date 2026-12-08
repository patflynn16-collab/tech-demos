import { useMemo, useState } from "react";
import { Player } from "@remotion/player";
import { Clapperboard, Download, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import sampleReel from "@/data/sample-reel.json";
import { STATIC_DEMO } from "@/lib/static-demo";
import { HighlightsReel } from "@/remotion/HighlightsReel";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  calculateReelDuration,
  reelSchema,
  themeSchema,
  type ReelProps,
} from "@/remotion/schema";
import { useRenderJob } from "@/hooks/use-render-job";

const ACCENTS = [
  { name: "Sky", value: "#38bdf8" },
  { name: "Violet", value: "#a78bfa" },
  { name: "Emerald", value: "#34d399" },
  { name: "Amber", value: "#fbbf24" },
  { name: "Rose", value: "#fb7185" },
];

const MAX_ITEMS = 6;

const emptyItem = { title: "", note: "", handle: "" };

export default function App() {
  const [reel, setReel] = useState<ReelProps>(
    () => reelSchema.parse(sampleReel),
  );
  const render = useRenderJob();

  const parsed = useMemo(() => reelSchema.safeParse(reel), [reel]);
  // The Player always needs valid props, so fill blanks with placeholders
  // while the user is mid-edit.
  const preview = useMemo<ReelProps>(() => {
    if (parsed.success) {
      return parsed.data;
    }
    return {
      title: reel.title.trim() || "Weekly Highlights",
      theme: themeSchema.safeParse(reel.theme).success
        ? reel.theme
        : { accent: "#38bdf8", mode: "dark" },
      items: reel.items.map((item) => ({
        ...item,
        title: item.title.trim() || "…",
      })),
    };
  }, [parsed, reel]);
  const durationInFrames = calculateReelDuration(preview.items.length);
  const seconds = (durationInFrames / VIDEO_FPS).toFixed(1);

  const setItem = (
    index: number,
    patch: Partial<ReelProps["items"][number]>,
  ) => {
    setReel((prev) => ({
      ...prev,
      items: prev.items.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
          <Clapperboard className="size-5 text-primary" />
          <div className="flex flex-col">
            <h1 className="text-base font-semibold leading-tight">
              Bookmark Reel
            </h1>
            <p className="text-xs text-muted-foreground">
              Turn X posts and notes into a weekly highlights video
            </p>
          </div>
          <Badge variant="secondary" className="ml-auto">
            {preview.items.length} items · {seconds}s
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Reel</CardTitle>
              <CardDescription>Title and look of the video</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="reel-title">Reel title</FieldLabel>
                  <Input
                    id="reel-title"
                    value={reel.title}
                    onChange={(e) =>
                      setReel((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Weekly Highlights"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field>
                    <FieldLabel>Background</FieldLabel>
                    <Select
                      value={reel.theme.mode}
                      onValueChange={(mode) =>
                        setReel((prev) => ({
                          ...prev,
                          theme: {
                            ...prev.theme,
                            mode: mode as ReelProps["theme"]["mode"],
                          },
                        }))
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="dark">Dark</SelectItem>
                          <SelectItem value="light">Light</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel>Accent</FieldLabel>
                    <div className="flex items-center gap-2">
                      {ACCENTS.map((accent) => (
                        <button
                          key={accent.value}
                          type="button"
                          title={accent.name}
                          aria-label={`Accent ${accent.name}`}
                          onClick={() =>
                            setReel((prev) => ({
                              ...prev,
                              theme: { ...prev.theme, accent: accent.value },
                            }))
                          }
                          className={cn(
                            "size-6 rounded-full border transition-transform",
                            reel.theme.accent === accent.value
                              ? "scale-110 ring-2 ring-ring ring-offset-2 ring-offset-background"
                              : "hover:scale-105",
                          )}
                          style={{ backgroundColor: accent.value }}
                        />
                      ))}
                    </div>
                  </Field>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Items</CardTitle>
              <CardDescription>
                One animated card per item — paste an X post URL or write a
                short note
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {reel.items.map((item, index) => (
                <div
                  key={index}
                  className="flex flex-col gap-3 rounded-lg border p-4"
                >
                  <div className="flex items-center justify-between">
                    <Badge variant="outline">Item {index + 1}</Badge>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove item ${index + 1}`}
                      disabled={reel.items.length <= 1}
                      onClick={() =>
                        setReel((prev) => ({
                          ...prev,
                          items: prev.items.filter((_, i) => i !== index),
                        }))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <FieldGroup>
                    <Field data-invalid={item.title.trim() === "" || undefined}>
                      <FieldLabel htmlFor={`item-title-${index}`}>
                        Title or URL
                      </FieldLabel>
                      <Input
                        id={`item-title-${index}`}
                        value={item.title}
                        aria-invalid={item.title.trim() === "" || undefined}
                        onChange={(e) =>
                          setItem(index, { title: e.target.value })
                        }
                        placeholder="https://x.com/… or a short headline"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`item-note-${index}`}>
                        Note
                      </FieldLabel>
                      <Textarea
                        id={`item-note-${index}`}
                        value={item.note}
                        rows={2}
                        onChange={(e) =>
                          setItem(index, { note: e.target.value })
                        }
                        placeholder="Why it made the cut this week"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`item-handle-${index}`}>
                        Handle (optional)
                      </FieldLabel>
                      <Input
                        id={`item-handle-${index}`}
                        value={item.handle}
                        onChange={(e) =>
                          setItem(index, { handle: e.target.value })
                        }
                        placeholder="@someone"
                      />
                    </Field>
                  </FieldGroup>
                </div>
              ))}
              <Button
                variant="outline"
                disabled={reel.items.length >= MAX_ITEMS}
                onClick={() =>
                  setReel((prev) => ({
                    ...prev,
                    items: [...prev.items, { ...emptyItem }],
                  }))
                }
              >
                <Plus data-icon="inline-start" />
                Add item
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Preview</CardTitle>
              <CardDescription>
                Live Remotion player — {seconds}s at {VIDEO_FPS} fps
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-lg border">
                <Player
                  component={HighlightsReel}
                  inputProps={preview}
                  durationInFrames={durationInFrames}
                  fps={VIDEO_FPS}
                  compositionWidth={VIDEO_WIDTH}
                  compositionHeight={VIDEO_HEIGHT}
                  style={{ width: "100%" }}
                  controls
                  loop
                  autoPlay
                  // The reel has no audio; a muted player lets browsers
                  // allow autoplay.
                  initiallyMuted
                />
              </div>
              {!parsed.success ? (
                <p className="mt-3 text-sm text-destructive">
                  {parsed.error.issues[0]?.message} — the preview fills in
                  placeholders until it&apos;s fixed.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Render</CardTitle>
              <CardDescription>
                Renders an MP4 on the local Bun server with @remotion/renderer
              </CardDescription>
            </CardHeader>
            {STATIC_DEMO ? (
              <CardContent className="flex flex-col gap-3">
                <p className="text-sm">
                  Rendering runs locally:{" "}
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                    bun run dev
                  </code>
                </p>
                <p className="text-xs text-muted-foreground">
                  This hosted demo is static, so the MP4 render server isn&apos;t
                  available. Clone the repo and run{" "}
                  <code className="font-mono">bun install && bun run dev</code>{" "}
                  in apps/remotion-bookmark-reel to render this reel to a real
                  MP4 with @remotion/renderer.
                </p>
              </CardContent>
            ) : (
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Button
                  onClick={() => render.start(preview)}
                  disabled={render.isRunning || !parsed.success}
                >
                  <Clapperboard data-icon="inline-start" />
                  {render.isRunning ? "Rendering…" : "Render MP4"}
                </Button>
                {render.downloadUrl ? (
                  <Button
                    variant="outline"
                    render={<a href={render.downloadUrl} download="reel.mp4" />}
                  >
                    <Download data-icon="inline-start" />
                    Download reel.mp4
                  </Button>
                ) : null}
              </div>
              {render.isRunning || render.downloadUrl ? (
                <div className="flex flex-col gap-2">
                  <Progress value={Math.round(render.progress * 100)} />
                  <p className="text-sm text-muted-foreground">
                    {render.statusText}
                  </p>
                </div>
              ) : null}
              {render.error ? (
                <p className="text-sm text-destructive">{render.error}</p>
              ) : null}
              <Separator />
              <p className="text-xs text-muted-foreground">
                The first render downloads Chrome Headless Shell for Remotion
                — it can take a minute.
              </p>
            </CardContent>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
