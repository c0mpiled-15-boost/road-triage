import type React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { SCENE_A_DURATION, SceneA } from "./scenes/SceneA";
import { SCENE_B_DURATION, SceneB } from "./scenes/SceneB";
import { SceneC } from "./scenes/SceneC";
import { sec } from "./theme";

// 試作: 90秒版の 0:00–0:27（シーンA〜C）
export const PROTOTYPE_DURATION = sec(27);

const A = 0;
const B = SCENE_A_DURATION;
const C0 = SCENE_A_DURATION + SCENE_B_DURATION;

// 仮ナレーション（macOS Samantha）: [開始秒, ファイル]
const narration: Array<[number, string]> = [
  [0.4, "audio/a1.wav"],
  [8.3, "audio/b1.wav"],
  [15.3, "audio/b2.wav"],
  [17.3, "audio/c1.wav"],
  [23.3, "audio/c2.wav"],
];

export const Prototype: React.FC = () => (
  <AbsoluteFill>
    <Sequence from={A} durationInFrames={SCENE_A_DURATION}>
      <SceneA />
    </Sequence>
    <Sequence from={B} durationInFrames={SCENE_B_DURATION}>
      <SceneB />
    </Sequence>
    <Sequence from={C0}>
      <SceneC />
    </Sequence>
    {narration.map(([at, src]) => (
      <Sequence key={src} from={sec(at)}>
        <Audio src={staticFile(src)} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
