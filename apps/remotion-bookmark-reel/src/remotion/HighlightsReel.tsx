import React from "react";
import {
  AbsoluteFill,
  Series,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  ITEM_DURATION,
  OUTRO_DURATION,
  TITLE_DURATION,
  type ReelItem,
  type ReelProps,
  type ReelTheme,
} from "./schema";

const FONT_STACK =
  "'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";

type Palette = {
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
};

const getPalette = (theme: ReelTheme): Palette =>
  theme.mode === "dark"
    ? {
        background: "#09090b",
        surface: "#18181b",
        text: "#fafafa",
        muted: "#a1a1aa",
        accent: theme.accent,
      }
    : {
        background: "#fafafa",
        surface: "#ffffff",
        text: "#18181b",
        muted: "#71717a",
        accent: theme.accent,
      };

const Backdrop: React.FC<{ palette: Palette }> = ({ palette }) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 90) * 40;
  return (
    <AbsoluteFill style={{ backgroundColor: palette.background }}>
      <div
        style={{
          position: "absolute",
          width: 700,
          height: 700,
          borderRadius: "50%",
          background: palette.accent,
          opacity: 0.12,
          filter: "blur(120px)",
          top: -250 + drift,
          right: -200,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 500,
          height: 500,
          borderRadius: "50%",
          background: palette.accent,
          opacity: 0.08,
          filter: "blur(100px)",
          bottom: -200 - drift,
          left: -150,
        }}
      />
    </AbsoluteFill>
  );
};

const TitleCard: React.FC<{ title: string; palette: Palette }> = ({
  title,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const underline = spring({
    frame: frame - 12,
    fps,
    config: { damping: 200 },
  });
  const exit = interpolate(
    frame,
    [durationInFrames - 12, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontFamily: FONT_STACK,
        opacity: exit,
      }}
    >
      <div
        style={{
          transform: `translateY(${(1 - enter) * 60}px)`,
          opacity: enter,
          textAlign: "center",
          padding: "0 90px",
        }}
      >
        <div
          style={{
            color: palette.muted,
            fontSize: 26,
            letterSpacing: 6,
            textTransform: "uppercase",
            marginBottom: 24,
          }}
        >
          This week&apos;s picks
        </div>
        <h1
          style={{
            color: palette.text,
            fontSize: 84,
            fontWeight: 800,
            margin: 0,
            lineHeight: 1.1,
          }}
        >
          {title}
        </h1>
        <div
          style={{
            height: 8,
            width: 320 * underline,
            background: palette.accent,
            borderRadius: 4,
            margin: "32px auto 0",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

const ItemCard: React.FC<{
  item: ReelItem;
  index: number;
  total: number;
  palette: Palette;
}> = ({ item, index, total, palette }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 16, mass: 0.8 } });
  const noteEnter = spring({
    frame: frame - 10,
    fps,
    config: { damping: 200 },
  });
  const exit = interpolate(
    frame,
    [durationInFrames - 10, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontFamily: FONT_STACK,
        opacity: exit,
      }}
    >
      <div
        style={{
          width: 880,
          background: palette.surface,
          borderRadius: 28,
          padding: "52px 60px",
          boxShadow: "0 30px 80px rgba(0,0,0,0.35)",
          border: `1px solid ${palette.accent}33`,
          transform: `translateX(${(1 - enter) * 480}px) rotate(${(1 - enter) * 3}deg)`,
          opacity: enter,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            marginBottom: 28,
          }}
        >
          <div
            style={{
              background: palette.accent,
              color: "#09090b",
              borderRadius: 999,
              fontWeight: 800,
              fontSize: 24,
              width: 52,
              height: 52,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {index + 1}
          </div>
          <div
            style={{
              color: palette.muted,
              fontSize: 22,
              letterSpacing: 3,
              textTransform: "uppercase",
            }}
          >
            Highlight {index + 1} of {total}
          </div>
        </div>
        <div
          style={{
            color: palette.text,
            fontSize: item.title.length > 60 ? 34 : 46,
            fontWeight: 750,
            lineHeight: 1.2,
            overflowWrap: "anywhere",
          }}
        >
          {item.title}
        </div>
        {item.note ? (
          <div
            style={{
              color: palette.muted,
              fontSize: 28,
              lineHeight: 1.45,
              marginTop: 22,
              opacity: noteEnter,
              transform: `translateY(${(1 - noteEnter) * 24}px)`,
            }}
          >
            {item.note}
          </div>
        ) : null}
        {item.handle ? (
          <div
            style={{
              color: palette.accent,
              fontSize: 24,
              fontWeight: 650,
              marginTop: 26,
              opacity: noteEnter,
            }}
          >
            {item.handle}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const Outro: React.FC<{ count: number; palette: Palette }> = ({
  count,
  palette,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });

  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        fontFamily: FONT_STACK,
      }}
    >
      <div
        style={{
          textAlign: "center",
          transform: `scale(${0.8 + enter * 0.2})`,
          opacity: enter,
        }}
      >
        <div
          style={{
            color: palette.accent,
            fontSize: 110,
            fontWeight: 850,
            lineHeight: 1,
          }}
        >
          {count}
        </div>
        <div
          style={{
            color: palette.text,
            fontSize: 44,
            fontWeight: 750,
            marginTop: 18,
          }}
        >
          {count === 1 ? "highlight" : "highlights"} this week
        </div>
        <div style={{ color: palette.muted, fontSize: 26, marginTop: 18 }}>
          See you next week
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const HighlightsReel: React.FC<ReelProps> = ({
  title,
  theme,
  items,
}) => {
  const palette = getPalette(theme);
  return (
    <AbsoluteFill>
      <Backdrop palette={palette} />
      <Series>
        <Series.Sequence durationInFrames={TITLE_DURATION}>
          <TitleCard title={title} palette={palette} />
        </Series.Sequence>
        {items.map((item, index) => (
          <Series.Sequence
            key={`${index}-${item.title}`}
            durationInFrames={ITEM_DURATION}
          >
            <ItemCard
              item={item}
              index={index}
              total={items.length}
              palette={palette}
            />
          </Series.Sequence>
        ))}
        <Series.Sequence durationInFrames={OUTRO_DURATION}>
          <Outro count={items.length} palette={palette} />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};
