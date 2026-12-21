import { useContext, useEffect, useRef, type ReactNode } from "react";
import { HearthEffects } from "./hearthEffects";

export function Foil({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { paused, flat } = useContext(HearthEffects)!;
  useEffect(() => {
    if (paused || flat) return;
    const el = ref.current!;
    let pointing = false;
    let origin: number | undefined;
    const clamp = (x: number) => Math.min(1, Math.max(-1, x));
    function tilt(x: number, y: number) {
      el.style.setProperty("--rx", -clamp(y) * 11 + "deg");
      el.style.setProperty("--ry", clamp(x) * 13 + "deg");
      el.style.setProperty(
        "--shine",
        50 + clamp(x) * 40 + "% " + (50 + clamp(y) * 40) + "%",
      );
    }
    function move(e: PointerEvent) {
      pointing = true;
      const r = el.getBoundingClientRect();
      tilt(
        ((e.clientX - r.left) * 2) / r.width - 1,
        ((e.clientY - r.top) * 2) / r.height - 1,
      );
    }
    function orient(e: DeviceOrientationEvent) {
      if (pointing || e.gamma === null || e.beta === null) return;
      origin ??= e.beta;
      tilt(e.gamma / 30, (e.beta - origin) / 30);
    }
    function reset() {
      pointing = false;
      tilt(0, 0);
    }
    let visible = false;
    function sync() {
      if (visible && !document.hidden)
        window.addEventListener("deviceorientation", orient);
      else window.removeEventListener("deviceorientation", orient);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(el);
    const events = new AbortController();
    const options = { signal: events.signal };
    document.addEventListener("visibilitychange", sync, options);
    el.addEventListener("pointermove", move, options);
    el.addEventListener("pointerdown", move, options);
    el.addEventListener("pointerleave", reset, options);
    el.addEventListener("pointercancel", reset, options);
    el.addEventListener("pointerup", reset, options);
    return () => {
      events.abort();
      observer.disconnect();
      window.removeEventListener("deviceorientation", orient);
      reset();
    };
  }, [flat, paused]);
  return (
    <div ref={ref} className={"foil " + className} data-flat={flat}>
      {children}
    </div>
  );
}
