// Landing's two angular ray bands. A small canvas keeps the GPU free for inference.
export function spotlight() {
  const canvas = document.querySelector<HTMLCanvasElement>("#spotlight");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  canvas.width = 384;
  canvas.height = 216;
  let tilt = 0;
  let frame = 0;
  function paint() {
    const t = motion.matches ? 0 : performance.now() / 1000;
    const band = (angle: number, a: number, b: number, speed: number) =>
      (0.75 +
        0.15 * Math.sin(angle * a + t * speed) +
        0.2 * Math.cos(-angle * b + t * speed)) *
      (0.8 + 0.2 * Math.sin(t * speed * 3));
    ctx!.clearRect(0, 0, 384, 216);
    ctx!.fillStyle = getComputedStyle(canvas!).getPropertyValue("--brand").trim();
    for (let x = -512; x < 512; x++) {
      const angle = Math.cos(Math.atan2(x, 240) - tilt);
      ctx!.globalAlpha =
        Math.pow(Math.max(0, (angle - 0.5) * 2), 1 / 1.1) *
        (0.5 * band(angle, 36.2214, 21.11349, 0.3) +
          0.4 * band(angle, 22.3991, 18.0234, 0.22));
      ctx!.beginPath();
      ctx!.moveTo(192, -24);
      ctx!.lineTo(192 + x, 216);
      ctx!.lineTo(194 + x, 216);
      ctx!.fill();
    }
  }
  function refresh() {
    clearInterval(frame);
    if (document.hidden) return;
    tilt = 0;
    paint();
    if (!motion.matches) frame = window.setInterval(paint, 100);
  }
  document.addEventListener("pointermove", (event) => {
    tilt = (event.clientX / innerWidth - 0.5) * 0.05;
  });
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  refresh();
  return paint;
}
