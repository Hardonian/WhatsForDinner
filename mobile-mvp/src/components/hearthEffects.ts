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
    stamps: box.stamps.length,
    quiet: box.quiet,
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
