// A single shader compilation or tab switch should never change quality.
// Require a majority of late frames over a full sample, then ease out the
// surplus particles. Keep that budget for the lifetime of this scene.
export function frameBudget(
  onSample?: (stats: { fps: number; p95Ms: number; low: boolean }) => void,
) {
  let samples = 0,
    late = 0,
    low = false,
    fade = 1;
  const windowMs = new Float32Array(24);
  return (ms: number) => {
    if (ms <= 0) {
      samples = late = 0;
      return fade;
    }
    windowMs[samples] = ms;
    if (!low && ms > 24) late++;
    if (++samples === 24) {
      if (!low) {
        low = late >= 16;
      }
      if (onSample) {
        const sorted = Array.from(windowMs).sort((a, b) => a - b);
        const sum = sorted.reduce((acc, v) => acc + v, 0);
        const avg = sum / sorted.length;
        const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
        onSample({
          fps: avg > 0 ? Math.min(120, Math.round(1000 / avg)) : 0,
          p95Ms: Number(p95.toFixed(1)),
          low,
        });
      }
      samples = late = 0;
    }
    if (low) fade = Math.max(0, fade - Math.min(ms, 50) / 450);
    return fade;
  };
}
