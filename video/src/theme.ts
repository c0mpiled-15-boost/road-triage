import { loadFont } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

const inter = loadFont("normal", {
  weights: ["400", "600", "800"],
  subsets: ["latin"],
});
const mono = loadMono("normal", { weights: ["500"], subsets: ["latin"] });

export const FPS = 30;
export const sec = (s: number): number => Math.round(s * FPS);

// 路面と道路標示から取った配色
export const C = {
  paper: "#F3F0E8",
  ink: "#16191D",
  asphalt: "#2B2F35",
  asphaltLight: "#4A5058",
  line: "#D9D4C7",
  muted: "#8C9298",
  orange: "#F26B1D",
  white: "#FFFFFF",
} as const;

export const FONT = inter.fontFamily;
export const MONO = mono.fontFamily;

// Easing.cubic をメソッド参照で渡さないためのラッパー
export const cubic = (t: number): number => t * t * t;
