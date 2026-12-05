import type React from "react";
import {
  Freeze,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { NARRATION } from "./narration";
import { C, sec } from "./theme";

// 話し手の顔を左下に小さく重ねる。各セリフの間だけ、収録と同じ箇所の映像を流す。
// 次のセリフまでの間が短いときは最後のコマで止めて出したままにし、ちらつきを防ぐ。
const SRC = staticFile("face/voices-face.mp4");
const SIZE = 156;
const LEFT = 18;
const BOTTOM = 18;
/** これより短い間は出したままにする（秒） */
const HOLD_GAP = 1.6;
/** 話し終わってから消すまで（秒） */
const TAIL = 0.3;
const FADE = 6;

interface Window {
  readonly from: number;
  readonly play: number;
  readonly total: number;
  readonly faceFrom: number;
  readonly fadeIn: boolean;
  readonly fadeOut: boolean;
}

const held = NARRATION.map((line, i) => {
  const next = NARRATION[i + 1];
  return next !== undefined && next.at - (line.at + line.duration) < HOLD_GAP;
});

const WINDOWS: ReadonlyArray<Window> = NARRATION.map((line, i) => {
  const next = NARRATION[i + 1];
  const end =
    held[i] && next !== undefined ? next.at : line.at + line.duration + TAIL;
  return {
    from: sec(line.at),
    play: sec(line.duration),
    total: sec(end) - sec(line.at),
    faceFrom: line.faceFrom,
    fadeIn: i === 0 || !held[i - 1],
    fadeOut: !held[i],
  };
});

const Bubble: React.FC<{ w: Window; children: React.ReactNode }> = ({
  w,
  children,
}) => {
  const frame = useCurrentFrame();
  const fadeIn = w.fadeIn
    ? interpolate(frame, [0, FADE], [0, 1], { extrapolateRight: "clamp" })
    : 1;
  const fadeOut = w.fadeOut
    ? interpolate(frame, [w.total - FADE, w.total], [1, 0], {
        extrapolateLeft: "clamp",
      })
    : 1;
  const opacity = Math.min(fadeIn, fadeOut);
  return (
    <div
      style={{
        position: "absolute",
        left: LEFT,
        bottom: BOTTOM,
        width: SIZE,
        height: SIZE,
        borderRadius: "50%",
        overflow: "hidden",
        border: `4px solid ${C.white}`,
        boxShadow: "0 10px 28px rgba(0,0,0,0.28)",
        background: C.ink,
        opacity,
        transform: `scale(${0.92 + 0.08 * opacity})`,
        transformOrigin: "left bottom",
      }}
    >
      {children}
    </div>
  );
};

const Face: React.FC<{ faceFrom: number }> = ({ faceFrom }) => (
  <OffthreadVideo
    src={SRC}
    startFrom={sec(faceFrom)}
    muted
    style={{ width: "100%", height: "100%", objectFit: "cover" }}
  />
);

export const FaceCam: React.FC = () => (
  <>
    {WINDOWS.map((w) => (
      <Sequence key={w.from} from={w.from} durationInFrames={w.total}>
        <Bubble w={w}>
          <Sequence durationInFrames={w.play}>
            <Face faceFrom={w.faceFrom} />
          </Sequence>
          {w.total > w.play ? (
            <Sequence from={w.play}>
              <Freeze frame={w.play - 1}>
                <Face faceFrom={w.faceFrom} />
              </Freeze>
            </Sequence>
          ) : null}
        </Bubble>
      </Sequence>
    ))}
  </>
);
