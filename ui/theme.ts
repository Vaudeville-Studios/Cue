import { spotlight } from "./spotlight";

const root = document.documentElement;
const original = getComputedStyle(root).getPropertyValue("--brand").trim();
const repaint = spotlight();
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let target = original;
let frame = 0;

function linear(channel: number) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function applyAccent(value?: string) {
  const next = value ?? original;
  if (next === target) return;
  target = next;
  cancelAnimationFrame(frame);
  const from = getComputedStyle(root).getPropertyValue("--brand").trim();
  const sample = document.createElement("canvas");
  sample.width = sample.height = 1;
  const ctx = sample.getContext("2d", { willReadFrequently: true })!;
  const start = performance.now();
  const draw = (now: number) => {
    const t = motion.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 2400));
    const weight = 100 * t * t * (3 - 2 * t);
    ctx.fillStyle = t === 1 ? next : "color-mix(in oklch shorter hue, " + from + ", " + next + " " + weight + "%)";
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    root.toggleAttribute("data-tinted", t < 1 || next !== original);
    root.style.setProperty("--brand", t === 1 ? next : "rgb(" + [r,g,b].join(",") + ")");
    root.style.setProperty("--action-ink", luminance > 0.179 ? "var(--ink)" : "white");
    if (t < 1) frame = requestAnimationFrame(draw);
    else repaint?.();
  };
  draw(start);
}
