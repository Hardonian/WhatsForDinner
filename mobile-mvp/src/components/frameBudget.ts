// A single shader compilation or tab switch should never change quality.
// Require a majority of late frames over a full sample, then ease out the
// surplus particles. Keep that budget for the lifetime of this scene.
export function frameBudget() {
  let samples = 0,
    late = 0,
    low = false,
    fade = 1;
  return (ms: number) => {
    if (ms <= 0) {
      samples = late = 0;
      return fade;
    }
    if (!low) {
      if (ms > 24) late++;
      if (++samples === 24) {
        low = late >= 16;
        samples = late = 0;
      }
    }
    if (low) fade = Math.max(0, fade - Math.min(ms, 50) / 450);
    return fade;
  };
}
