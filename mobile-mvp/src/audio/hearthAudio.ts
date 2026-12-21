export type Cue = "lid" | "clink" | "chord";
let context: AudioContext | undefined;
let loop: AudioBufferSourceNode | undefined;
let noise: AudioBuffer | undefined;

function visibility() {
  const ctx = context;
  if (!ctx) return;
  try {
    void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
  } catch {
    /* Interrupted by the OS. */
  }
}
export function stopRain() {
  try {
    loop?.stop();
  } catch {
    /* Already stopped. */
  }
  loop = undefined;
}
export function close() {
  stopRain();
  if (context) {
    document.removeEventListener("visibilitychange", visibility);
    try {
      void context.close().catch(() => {});
    } catch {
      /* Device closed it first. */
    }
  }
  noise = context = undefined;
}

function note(
  ctx: AudioContext,
  freq: number,
  level: number,
  offset: number,
  duration: number,
  drop = 1,
) {
  const t = ctx.currentTime + offset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * drop, t + duration);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(level, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.00001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration);
}
function mist(ctx: AudioContext, ambient: boolean) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++)
      samples[i] =
        (Math.random() * 2 - 1) *
        (1 + 0.18 * Math.sin((6 * Math.PI * i) / samples.length));
  }
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const level = ctx.createGain();
  source.buffer = noise;
  source.loop = ambient;
  filter.type = ambient ? "lowpass" : "bandpass";
  filter.frequency.value = ambient ? 1250 : 4600;
  const t = ctx.currentTime + 0.045;
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(
    ambient ? 0.043 : 0.056,
    t + (ambient ? 0.6 : 0.082),
  );
  source.connect(filter).connect(level).connect(ctx.destination);
  source.start(t);
  if (ambient) loop = source;
  else {
    level.gain.exponentialRampToValueAtTime(0.00001, t + 0.64);
    source.stop(t + 0.65);
  }
}
export function play(cue: Cue | "rain") {
  try {
    if (typeof AudioContext === "undefined" || document.hidden) return;
    if (!context) {
      context = new AudioContext();
      document.addEventListener("visibilitychange", visibility);
    }
    const ctx = context;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    switch (cue) {
      case "clink":
        note(ctx, 1012, 0.033, 0, 0.26);
        note(ctx, 2470, 0.009, 0.002, 0.19);
        break;
      case "lid":
        note(ctx, 625, 0.07, 0, 0.107, 0.37);
        note(ctx, 1030, 0.024, 0.028, 0.082, 0.52);
        mist(ctx, false);
        break;
      case "chord":
        [392, 493.88, 587.33, 880, 987.77].forEach((hz, i) => {
          note(ctx, hz, 0.048 - i * 0.006, i * 0.061, 0.92);
          note(ctx, 2.01 * hz, 0.012, i * 0.061, 0.29);
        });
        break;
      case "rain":
        if (!loop) mist(ctx, true);
        break;
    }
  } catch {
    close();
  }
}
