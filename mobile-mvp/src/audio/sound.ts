import type { Cue } from "./hearthAudio";
let enabled = false;
let rain = false;
let engine: typeof import("./hearthAudio") | undefined;
let session = 0;

export function enableSound(on: boolean) {
  enabled = on;
  if (!on) {
    session++;
    rain = false;
    engine?.close();
  }
}
async function play(cue: Cue | "rain") {
  if (!enabled) return;
  const id = session;
  try {
    engine ??= await import("./hearthAudio");
    if (enabled && id === session && (cue !== "rain" || rain)) engine.play(cue);
  } catch {
    /* Offline or unavailable audio. */
  }
}
export function sound(cue: Cue) {
  void play(cue);
}
export function ambience(on: boolean) {
  rain = on;
  if (on) void play("rain");
  else engine?.stopRain();
}
