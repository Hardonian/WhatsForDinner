import {
  useContext,
  useEffect,
  useRef,
  type ReactNode,
  type PointerEvent,
} from "react";
import { HearthEffects } from "./hearthEffects";

export function SwipeCard({
  children,
  choose,
}: {
  children: ReactNode;
  choose: (yes: boolean) => void;
}) {
  const { reduced } = useContext(HearthEffects)!;
  const ref = useRef<HTMLElement>(null);
  const motion = useRef({
    x: 0,
    v: 0,
    goal: 0,
    start: 0,
    frame: 0,
    last: 0,
    exit: false,
    id: -1,
  });
  useEffect(() => {
    const m = motion.current;
    return () => cancelAnimationFrame(m.frame);
  }, []);
  function aim(goal: number, exit = false) {
    const m = motion.current;
    m.goal = goal;
    m.exit = exit;
    function paint(x: number) {
      const el = ref.current;
      if (!el) return;
      el.style.translate = x + "px";
      el.style.rotate = x / 15 + "deg";
      el.style.setProperty("--yes", String(Math.min(1, x / 56)));
      el.style.setProperty("--pass", String(Math.min(1, -x / 56)));
    }
    if (reduced) {
      if (exit) choose(goal > 0);
      else paint(goal);
      return;
    }
    // Integrate the damped spring in small steps, even after a slow frame.
    function step(now: number) {
      let remaining = Math.min((now - m.last) / 1000, 0.05);
      m.last = now;
      while (remaining > 0) {
        const dt = Math.min(0.008, remaining);
        m.v += (650 * (m.goal - m.x) - 36 * m.v) * dt;
        m.x += m.v * dt;
        remaining -= dt;
      }
      paint(m.x);
      const el = ref.current;
      if (!el) {
        m.frame = 0;
        return;
      }
      if (m.exit && Math.abs(m.x) > el.clientWidth + 30) {
        choose(m.goal > 0);
      } else if (Math.abs(m.x - m.goal) < 0.2 && Math.abs(m.v) < 2) {
        m.frame = 0;
        m.x = m.goal;
        m.v = 0;
        paint(m.goal);
      } else m.frame = requestAnimationFrame(step);
    }
    if (!m.frame) {
      m.last = performance.now();
      m.frame = requestAnimationFrame(step);
    }
  }
  function release(e: PointerEvent, cancel = false) {
    const m = motion.current;
    if (e.pointerId !== m.id) return;
    m.id = -1;
    const delta = e.clientX - m.start;
    if (cancel || Math.abs(delta) <= 55) aim(0);
    else aim(Math.sign(delta) * (ref.current!.clientWidth + 110), true);
  }
  return (
    <article
      ref={ref}
      className="pick vote animate-screen-in"
      onPointerDown={(e) => {
        const m = motion.current;
        if (!e.isPrimary || e.button !== 0 || m.exit) return;
        m.id = e.pointerId;
        m.start = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const m = motion.current;
        if (e.pointerId === m.id)
          aim(Math.max(-130, Math.min(130, e.clientX - m.start)));
      }}
      onPointerUp={(e) => release(e)}
      onLostPointerCapture={(e) => release(e, true)}
    >
      {children}
      <strong aria-hidden="true" className="decision yes">
        Yes
      </strong>
      <strong aria-hidden="true" className="decision pass">
        Pass
      </strong>
    </article>
  );
}
