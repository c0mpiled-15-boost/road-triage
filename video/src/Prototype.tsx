import type React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { SCENE_A_DURATION, SceneA } from "./scenes/SceneA";
import { SCENE_B_DURATION, SceneB } from "./scenes/SceneB";
import { SCENE_C_DURATION, SceneC } from "./scenes/SceneC";
import { SCENE_D_DURATION, SceneD } from "./scenes/SceneD";
import { SCENE_F_REAL_DURATION, SceneFReal } from "./scenes/SceneFReal";
import { SCENE_G_DURATION, SceneG } from "./scenes/SceneG";
import { FaceCam } from "./FaceCam";
import { NARRATION } from "./narration";
import { sec } from "./theme";

// 90秒版の全編（シナリオ: docs/demo/pitch-90s-scenario.md）
const scenes: Array<[React.FC, number]> = [
  [SceneA, SCENE_A_DURATION],
  [SceneB, SCENE_B_DURATION],
  [SceneC, SCENE_C_DURATION],
  [SceneD, SCENE_D_DURATION],
  [SceneFReal, SCENE_F_REAL_DURATION],
  [SceneG, SCENE_G_DURATION],
];

export const PROTOTYPE_DURATION = scenes.reduce((sum, [, d]) => sum + d, 0);

// ナレーション（本番の声）と左下の顔。時刻と字幕は narration.ts

const starts = scenes.map((_, i) =>
  scenes.slice(0, i).reduce((sum, [, d]) => sum + d, 0),
);

export const Prototype: React.FC = () => (
  <AbsoluteFill>
    {scenes.map(([Scene, duration], i) => (
      <Sequence key={starts[i]} from={starts[i]} durationInFrames={duration}>
        <Scene />
      </Sequence>
    ))}
    {NARRATION.map((line) => (
      <Sequence key={line.file} from={sec(line.at)}>
        <Audio src={staticFile(line.file)} />
      </Sequence>
    ))}
    <FaceCam />
  </AbsoluteFill>
);
