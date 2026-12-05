import type React from "react";
import { Composition } from "remotion";
import { PROTOTYPE_DURATION, Prototype } from "./Prototype";
import { FPS } from "./theme";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Prototype"
    component={Prototype}
    durationInFrames={PROTOTYPE_DURATION}
    fps={FPS}
    width={1920}
    height={1080}
  />
);
