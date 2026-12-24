import { useContext, useEffect, useRef } from "react";
import { HearthEffects } from "./hearthEffects";
import { sound } from "../audio/sound";
import { frameBudget } from "./frameBudget";
import { createHearth } from "./hearthRenderer";
import {
  recordContextLoss,
  reportRendererState,
} from "../monitors/runtimeGuard";

export default function Diorama({ celebrate }: { celebrate: boolean }) {
  const host = useRef<HTMLButtonElement>(null);
  const { counter, outfit, rescues, stamps, paused, fail } =
    useContext(HearthEffects)!;
  const state = useRef({ counter, outfit, rescues, stamps, paused });
  const sync = useRef<() => void>(() => {});
  useEffect(() => {
    state.current = { counter, outfit, rescues, stamps, paused };
    sync.current();
  }, [counter, outfit, rescues, stamps, paused]);

  useEffect(() => {
    const button = host.current!;
    // Each mount (including a StrictMode remount) owns a fresh context.
    const canvas = document.createElement("canvas");
    let gl: WebGL2RenderingContext | null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch {
      fail(true);
      return;
    }
    if (!gl) {
      fail(true);
      return;
    }
    let scene: ReturnType<typeof createHearth>;
    try {
      scene = createHearth(gl, celebrate);
    } catch {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      fail(true);
      return;
    }
    button.appendChild(canvas);
    let frame = 0,
      last = 0,
      visible = false,
      lost = false,
      warmed = false,
      warmupStart = 0,
      lastDraws = 0;
    const budget = frameBudget(({ fps, p95Ms, low }) => {
      reportRendererState(
        {
          rendererMode: "webgl2",
          qualityTier: low ? "half" : "full",
          fps,
          p95FrameMs: p95Ms,
          drawCalls: lastDraws,
        },
        900,
      );
    });
    function render(now: number) {
      const { counter, outfit, rescues, stamps } = state.current;
      // Some drivers compile on the first draw. Leave the SVG in place until
      // that draw completes, before starting the 1.2 second celebration.
      if (!warmed) {
        warmupStart = now;
        lastDraws = scene.draw(0, counter, outfit, rescues, stamps);
        warmed = true;
        frame = requestAnimationFrame(render);
        return;
      }
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
      const fade = budget(last ? now - last : 0);
      if (fade === 0 && !button.dataset.budget) button.dataset.budget = "half";
      if (!button.dataset.ready) {
        button.dataset.ready = "true";
        reportRendererState({
          rendererMode: "webgl2",
          qualityTier: "full",
          warmupMs: Math.max(0, Math.round(now - warmupStart)),
          drawCalls: lastDraws,
        });
      }
      last = now;
      lastDraws = scene.draw(dt, counter, outfit, rescues, stamps, fade);
      frame = requestAnimationFrame(render);
    }
    const update = () => {
      const show =
        !lost && visible && !document.hidden && !state.current.paused;
      if (show && !frame) frame = requestAnimationFrame(render);
      if (!show) {
        cancelAnimationFrame(frame);
        frame = last = 0;
      }
    };
    sync.current = update;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(button);
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.max(1, Math.round(button.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(button.clientHeight * ratio));
      scene.resize(canvas.width, canvas.height);
    });
    resize.observe(button);
    function onLoss() {
      lost = true;
      update();
      recordContextLoss();
      fail(true);
    }
    canvas.addEventListener("webglcontextlost", onLoss);
    document.addEventListener("visibilitychange", update);

    const { input } = scene;
    let drag:
      | {
          x: number;
          y: number;
          lastX: number;
          lastT: number;
          vx: number;
          id: number;
          distance: number;
        }
      | undefined;
    function down(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return;
      button.setPointerCapture(e.pointerId);
      const now = performance.now();
      drag = {
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastT: now,
        vx: 0,
        id: e.pointerId,
        distance: 0,
      };
    }
    function move(e: PointerEvent) {
      if (!e.isPrimary) return;
      const bounds = button.getBoundingClientRect();
      const clamp = (x: number) => Math.max(-1, Math.min(1, x));
      input.x = clamp((e.clientX - bounds.left - bounds.width / 2) / 65);
      input.y = clamp((bounds.top + bounds.height / 2 - e.clientY) / 45);
      if (!drag || e.pointerId !== drag.id) return;
      const now = performance.now();
      const dtMs = Math.max(8, now - drag.lastT);
      drag.vx = ((e.clientX - drag.lastX) / dtMs) * 14;
      drag.lastX = e.clientX;
      drag.lastT = now;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      drag.distance = Math.max(drag.distance, Math.hypot(x, y));
      input.yaw = Math.PI * clamp(x / 136);
      input.pitch = 0.22 * clamp(y / 70);
    }
    function reset() {
      drag = undefined;
      input.x = input.y = input.yaw = input.pitch = 0;
    }
    function up(e: PointerEvent) {
      if (drag?.id !== e.pointerId) return;
      if (drag.distance < 7) {
        const r = button.getBoundingClientRect();
        const propIdx = input.tap(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          (e.clientY - r.top) / r.height,
        );
        sound(propIdx >= 0 ? "clink" : "lid");
      } else if (Math.abs(drag.vx) > 0.6) {
        input.flick(drag.vx);
      }
      reset();
    }
    function leave() {
      if (!drag) reset();
    }
    const events = new AbortController();
    const options = { signal: events.signal };
    button.addEventListener(
      "click",
      (e) => {
        if (e.detail === 0) {
          input.tap();
          sound("lid");
        }
      },
      options,
    );
    button.addEventListener("pointerdown", down, options);
    button.addEventListener("pointermove", move, options);
    button.addEventListener("pointerup", up, options);
    button.addEventListener("pointerleave", leave, options);
    button.addEventListener("lostpointercapture", reset, options);
    return () => {
      sync.current = () => {};
      cancelAnimationFrame(frame);
      events.abort();
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", update);
      canvas.removeEventListener("webglcontextlost", onLoss);
      scene.dispose();
      if (!lost && !gl.isContextLost())
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
      delete button.dataset.ready;
    };
  }, [celebrate, fail]);
  return (
    <button
      type="button"
      className="diorama"
      ref={host}
      aria-label="Play with Braise. Drag to turn or tap to hop."
    />
  );
}
