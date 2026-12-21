import { createContext, useState, useSyncExternalStore } from "react";
import type { Playbox } from "../domain/hearth";

const motion = matchMedia("(prefers-reduced-motion: reduce)");
function subscribe(change: () => void) {
  motion.addEventListener("change", change);
  return () => motion.removeEventListener("change", change);
}

export function useHearthEffects(
  box: Playbox,
  paused: boolean,
  rescues: number,
) {
  const [failed, fail] = useState(false);
  const deviceReduced = useSyncExternalStore(subscribe, () => motion.matches);
  const reduced = deviceReduced || box.reduced;
  return {
    counter: box.counter,
    outfit: box.outfit,
    rescues,
    paused,
    reduced,
    flat: reduced || failed || !window.WebGL2RenderingContext,
    fail,
  };
}

export const HearthEffects = createContext<ReturnType<
  typeof useHearthEffects
> | null>(null);

// Two damped partials, synthesized only when the cook opts in.
export function ceramicChime() {
  if (!window.AudioContext) return;
  try {
    const context = new AudioContext();
    const now = context.currentTime;
    for (const frequency of [880, 2140]) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(
        frequency === 880 ? 0.045 : 0.014,
        now + 0.008,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      tone.connect(gain).connect(context.destination);
      tone.start(now);
      tone.stop(now + 0.4);
    }
    window.setTimeout(() => void context.close().catch(() => {}), 600);
  } catch {
    // A device audio policy must never interrupt a completed dinner.
  }
}
