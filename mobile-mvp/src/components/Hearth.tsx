import { lazy, Suspense, useContext, useEffect, useId, useState } from "react";
import "./hearth.css";
import { sound } from "../audio/sound";
import { Braise } from "./Braise";
import { ErrorBoundary } from "./ErrorBoundary";
import { HearthEffects } from "./hearthEffects";
import { counters } from "../domain/hearth";
import { reportRendererState } from "../monitors/runtimeGuard";

const Diorama = lazy(() =>
  import("./Diorama").catch(() => ({
    default: function Unavailable() {
      const { fail } = useContext(HearthEffects)!;
      useEffect(() => fail(true), [fail]);
      return <></>;
    },
  })),
);

// The window and worktop use the same illustration in both rendering paths.
function KitchenWindow() {
  const id = useId();
  return (
    <svg
      className="kitchen-view"
      viewBox="0 0 360 144"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + "sky"} x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset="1" stopColor="var(--horizon)" />
        </linearGradient>
        <linearGradient id={id + "wood"} x2="0" y2="1">
          <stop stopColor="#ffdf9c" />
          <stop offset=".1" stopColor="#e49d59" />
          <stop offset="1" stopColor="#a75536" />
        </linearGradient>
        <radialGradient id={id + "lamp"}>
          <stop stopColor="#ffe998" />
          <stop offset=".58" stopColor="#ff9849" />
          <stop offset="1" stopColor="#c93f26" />
        </radialGradient>
        <radialGradient id={id + "glow"}>
          <stop stopColor="#fff4bc" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffcb6d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="360" height="112" fill={"url(#" + id + "sky)"} />
      <circle cx="90" cy="37" r="57" fill={"url(#" + id + "glow)"} />
      <circle cx="90" cy="37" r="19" fill="#fff8ce" />
      <path
        fill="#fffae0"
        opacity=".65"
        d="M26 44q4-6 17-4 13-17 27 0 13-2 19 4zm186-23q5-5 12-4 11-14 24 0 12-1 15 4zm42 22q4-5 10-3 9-14 24-1 12-1 18 4z"
      />
      <path
        fill="var(--far)"
        d="M0 57Q32 40 62 62T136 50Q170 39 195 62T266 57Q304 22 360 60V115H0Z"
      />
      <path
        fill="var(--hill)"
        d="M0 59Q49 56 91 78T181 74T259 77Q290 57 360 59V115H0Z"
      />
      <path
        fill="var(--near)"
        d="M0 55Q26 48 42 75Q62 68 79 87T190 94Q220 80 256 90Q276 73 286 83Q320 53 360 65V112H0Z"
      />
      <g className="stars" fill="#fff5c8">
        {Array.from({ length: 24 }, (_, i) => (
          <circle
            key={i}
            cx={32 + i * 13}
            cy={5 + ((i * 17) % 49)}
            r={i % 3 === 0 ? 1.2 : 0.7}
          />
        ))}
      </g>
      <g className="drizzle" stroke="#deefff" strokeWidth="1.3">
        {Array.from({ length: 36 }, (_, i) => (
          <path key={i} d={`M${i * 11} ${((i * 37) % 112) - 10}l-6 14`} />
        ))}
      </g>
      <path
        d="M105 24q4-2 7 2 3-6 8-5m124 15q4-2 7 2 3-6 8-5"
        fill="none"
        stroke="#563227"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        fill="#562e24"
        d="M0 0h360v5H0zm0 0h14v105H0zm346 0h14v105h-14zM0 99h360v9H0zM56 0h5v101h-5zm243 0h5v101h-5z"
      />
      <path
        fill="#693827"
        opacity=".85"
        d="M0 30h58v3H0zm0 31h59v3H0zM302 30h58v3h-58zm0 31h58v3h-58zM34 0h3v100h-3zm289 0h3v100h-3z"
      />
      <path d="M0 5h360M0 103h360" stroke="#c57b43" strokeWidth="2" />
      <rect y="106" width="360" height="38" fill={"url(#" + id + "wood)"} />
      <path
        stroke="#72351e"
        opacity=".45"
        d="M0 119h360M0 136h360M84 106l-37 38m226-38 38 38M8 124h26m61 6h52m132-15h31m-68 14h32"
      />
      <path fill="var(--shade)" d="M0 106h360v38H0z" />
      <ellipse cx="180" cy="128" rx="65" ry="9" fill="#54231d" opacity=".42" />
      <ellipse
        cx="180"
        cy="125"
        rx="72"
        ry="20"
        fill={"url(#" + id + "glow)"}
      />
      <g className="sun-rays" fill="#fff6bd" opacity=".27">
        <path d="M47 5h32l94 101h-59zM87 5h9l99 101h-14z" />
      </g>
      <g className="flat-props">
        <ellipse cx="43" cy="118" rx="31" ry="5" fill="#512619" opacity=".32" />
        <path fill="#ffe4b0" d="M24 89h35l-5 25q-13 6-26 0Z" />
        <path
          fill="#ce5332"
          d="M21 88h41v7H21zM26 104l5-5 5 5 5-5 5 5 5-5 6 5-1 5-5-5-5 5-5-5-5 5-5-5-4 4z"
        />
        {[-64, -28, 4, 43, 72].map((angle, i) => (
          <g key={angle} transform={`translate(42 89) rotate(${angle})`}>
            <path
              fill={["#347051", "#78a645", "#316244", "#8fae43", "#467846"][i]}
              d="M0 0Q-21-14 0-36Q15-15 0 0"
            />
            <path stroke="#c5d66d" d="M0 0v-26" />
          </g>
        ))}
        <ellipse
          cx="309"
          cy="121"
          rx="31"
          ry="5"
          fill="#512619"
          opacity=".32"
        />
        <path d="M288 89h42l-4 27q-15 8-34 0Z" fill="#60998b" />
        <path
          d="M291 106q17 5 36 0m-36 5q17 5 36 0"
          stroke="#fff3ca"
          strokeWidth="2"
          fill="none"
        />
        <ellipse
          cx="309"
          cy="90"
          rx="20"
          ry="5"
          fill="#413127"
          stroke="#ffebbe"
          strokeWidth="3"
        />
        <path
          d="M309 92l-9-37m15 37 7-40"
          stroke="#743c26"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path d="M301 62l-1-7m21 4 1-7" stroke="#ffbf58" strokeWidth="4" />
      </g>
      <g className="lantern" transform="translate(279 27)">
        <circle r="43" fill={"url(#" + id + "glow)"} />
        <path stroke="#52291b" strokeWidth="3" d="M0-27v56" />
        <rect x="-8" y="-18" width="16" height="36" rx="2" fill="#652a1b" />
        <rect
          x="-14"
          y="-15"
          width="28"
          height="30"
          rx="10"
          fill={"url(#" + id + "lamp)"}
        />
        <path d="M-13-7h26M-14 0h28M-13 7h26" stroke="#b63a1e" opacity=".6" />
        <path fill="#dd4b2c" d="M-2 20h4l2 11h-8z" />
      </g>
    </svg>
  );
}

export function Hearth({ celebrate = false }: { celebrate?: boolean }) {
  const { counter, outfit, rescues, flat, reduced, fail } =
    useContext(HearthEffects)!;
  const [load, setLoad] = useState(celebrate);
  useEffect(() => {
    if (flat) {
      reportRendererState({
        rendererMode: reduced ? "reduced-motion" : "svg-fallback",
        qualityTier: "flat",
        fps: 0,
      });
      return;
    }
    if (load) return;
    const frame = requestAnimationFrame(() => setLoad(true));
    return () => cancelAnimationFrame(frame);
  }, [flat, load, reduced]);
  return (
    <div
      className="hearth"
      data-counter={counter}
      data-joy={celebrate}
      role="group"
      aria-label={counters[counter] + (rescues ? " · Pantry rescue" : "")}
    >
      <KitchenWindow />
      <Braise outfit={outfit} mood={celebrate ? "cheering" : "calm"} />
      {flat && (
        <button
          className="flat-tap"
          aria-label="Play with Braise"
          onClick={() => sound("lid")}
        />
      )}
      {!flat && load && (
        <ErrorBoundary scope="widget" onError={() => fail(true)}>
          <Suspense fallback={null}>
            <Diorama celebrate={celebrate} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
