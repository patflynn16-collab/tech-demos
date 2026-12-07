import React from "react";
import { Composition } from "remotion";
import { HighlightsReel } from "./HighlightsReel";
import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  calculateReelDuration,
  defaultReelProps,
  reelSchema,
} from "./schema";

export const COMPOSITION_ID = "HighlightsReel";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={HighlightsReel}
      schema={reelSchema}
      defaultProps={defaultReelProps}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      fps={VIDEO_FPS}
      durationInFrames={calculateReelDuration(defaultReelProps.items.length)}
      calculateMetadata={({ props }) => {
        const parsed = reelSchema.parse(props);
        return {
          props: parsed,
          durationInFrames: calculateReelDuration(parsed.items.length),
        };
      }}
    />
  );
};
