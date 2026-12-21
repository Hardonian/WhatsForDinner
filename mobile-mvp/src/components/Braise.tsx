import { useId } from "react";
export function Braise({
  mood = "calm",
  outfit = 0,
}: {
  mood?: "calm" | "sleepy" | "excited" | "cheering";
  outfit?: number;
}) {
  const happy = mood === "cheering" || mood === "excited";
  const id = useId();
  return (
    <svg
      className={"braise " + mood}
      viewBox="0 0 120 115"
      role="img"
      aria-label={"Braise, " + mood}
    >
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#d78a46" />
          <stop offset=".3" stopColor="#ffdd91" />
          <stop offset=".74" stopColor="#f8bb66" />
          <stop offset="1" stopColor="#c57839" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="104" rx="40" ry="6" fill="#492009" opacity=".14" />
      <g
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="#67361d"
        strokeWidth="3"
      >
        <g className="steam" stroke="#b37850" fill="none" strokeWidth="4">
          <path d="M40 32q-8-5 0-12t0-12M73 28q-7-5 0-12t0-12" />
        </g>
        <path strokeWidth="8" d="M42 96l-5 5m40-5 5 5" />
        <path
          fill="#f9b15f"
          d={
            happy
              ? "M23 68Q-2 51 8 45Q18 40 24 56M97 68Q122 51 112 45Q102 40 96 56"
              : "M23 64Q1 82 18 83L26 78M97 64Q119 82 102 83L94 78"
          }
        />
        <path
          fill={`url(#${id})`}
          d="M18 48L22 86C23 104 96 104 98 86L102 48Z"
        />
        <path
          fill="none"
          stroke="#a15c29"
          strokeWidth="2"
          d="M22 82Q60 97 98 82"
        />
        <g transform={happy ? "rotate(-8 30 50)" : "rotate(0)"}>
          <path fill="#ffc572" d="M15 44C22 19 98 19 105 44V51Q60 67 15 51Z" />
          <path
            fill="none"
            stroke="#ad632c"
            strokeWidth="2"
            d="M16 43Q60 57 104 43M27 35l6 8m6-12 7 14m9-16 6 17m9-16 6 15m8-12 5 10"
          />
          <path fill="#d95531" d="M48 30Q46 15 60 15T72 30Z" />
          {outfit === 3 && (
            <g fill="#ce3431">
              <path d="M15 41Q60 53 105 41V51Q60 65 15 51Z" />
              <path d="M92 42Q68 26 80 19L92 36Q108 14 114 28Z" />
              <circle cx="92" cy="41" r="6" fill="#ffcc58" />
            </g>
          )}
          {outfit === 1 && (
            <path
              fill="#75a355"
              d="M60 28Q31 28 29 8Q51 4 60 23Q63 0 91 6Q89 24 60 28Z"
            />
          )}
          {outfit === 2 && (
            <path
              fill="#fff9e6"
              d="M39 34V22C20 13 40-1 49 9Q60-5 72 9C89 0 99 21 81 23V34Z"
            />
          )}
        </g>
        {outfit === 2 && (
          <path fill="#3e6b4f" d="M42 84Q60 89 78 84L84 96Q60 102 36 96Z" />
        )}
        <g fill="#402519" stroke="#402519" strokeWidth="4">
          {[41, 79].map((x) => (
            <g key={x} transform={`translate(${x} 69)`}>
              <ellipse cy="8" rx="7" ry="3.5" stroke="none" fill="#ed8858" />
              {happy ? (
                <path d="M-5 1q5-10 10 0" fill="none" />
              ) : mood === "sleepy" ? (
                <path d="M-4 0q4 4 8 0" fill="none" />
              ) : (
                <ellipse rx="2" ry="3" />
              )}
            </g>
          ))}
          <path
            d={happy ? "M54 71Q60 86 66 71Z" : "M55 74q5 6 10 0"}
            fill={happy ? "#dc5533" : "none"}
            strokeWidth="3"
          />
        </g>
      </g>
      {happy && (
        <path
          fill="#e19c20"
          d="M16 8q1 10 10 12-9 1-10 12Q14 22 5 20 14 18 16 8M102 11l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"
        />
      )}
    </svg>
  );
}

export function Produce({ name }: { name: string }) {
  const n = name.toLowerCase();
  const citrus = /lime|lemon|orange/.test(n);
  const bulb = /onion|garlic/.test(n);
  const color = /bean/.test(n)
    ? /white/.test(n)
      ? "#ead7bc"
      : "#643b36"
    : /rice|garlic/.test(n)
      ? "#fff9dd"
      : /tomato|apple|pepper/.test(n)
        ? "#ea5534"
        : /lime|spinach|avocado/.test(n)
          ? "#83a444"
          : /carrot/.test(n)
            ? "#fa822c"
            : /potato/.test(n)
              ? "#d5995c"
              : "#f4c75d";
  return (
    <svg viewBox="0 0 76 65" aria-hidden="true">
      <ellipse cx="39" cy="58" rx="29" ry="5" fill="#462e14" opacity=".12" />
      {/avocado/.test(n) ? (
        <g transform="rotate(21 38 34)">
          <path
            d="M17 40Q19 29 27 14C32 2 46 2 50 14Q57 30 59 40C64 66 11 66 17 40"
            fill="#d5e687"
            stroke="#356744"
            strokeWidth="5"
          />
          <circle cx="38" cy="40" r="12" fill="#ab6033" />
          <path
            d="M30 39q2-6 7-6"
            stroke="#f0b678"
            strokeWidth="3"
            fill="none"
          />
        </g>
      ) : /spinach|basil|lettuce/.test(n) ? (
        <g>
          {[-43, 37, 0].map((angle, i) => (
            <g key={angle} transform={`rotate(${angle} 38 54)`}>
              <path
                fill={["#49743a", "#345932", "#76a54a"][i]}
                d="M38 51C18 46 19 16 38 5C56 12 59 45 38 51"
              />
              <path
                stroke="#d6e391"
                strokeWidth="2"
                d="M38 58V15M28 30l10 8 10-8"
                fill="none"
              />
            </g>
          ))}
        </g>
      ) : /oil|sauce/.test(n) ? (
        <g stroke="#684724" strokeWidth="1.5">
          <path
            fill="#d8e7c3"
            d="M30 9h16v10q0 4 7 10v24q0 5-5 5H28q-5 0-5-5V29q7-6 7-10Z"
          />
          <path
            fill="#dfae32"
            stroke="none"
            d="M25 30h26v23q0 3-4 3H29q-4 0-4-3Z"
          />
          <rect x="28" y="5" width="20" height="9" rx="3" fill="#49734b" />
          <circle cx="38" cy="42" r="10" fill="#fff9d4" />
          <path
            d="M32 47Q29 36 44 36Q46 49 32 47"
            stroke="none"
            fill="#42703f"
          />
        </g>
      ) : /bean|rice|chickpea|lentil|milk/.test(n) ? (
        <g stroke="#865339" strokeWidth="2">
          <rect x="17" y="12" width="42" height="45" rx="10" fill="#f5ecd4" />
          <rect x="16" y="7" width="44" height="10" rx="4" fill="#619075" />
          <rect
            x="21"
            y="22"
            width="34"
            height="31"
            rx="6"
            fill={color}
            stroke="none"
          />
          {Array.from({ length: 12 }, (_, i) => (
            <ellipse
              key={i}
              transform={`translate(${26 + (i % 4) * 8} ${28 + Math.floor(i / 4) * 9}) rotate(${i * 43})`}
              rx="3.5"
              ry={/chickpea/.test(n) ? 3.5 : 2}
              fill="#fff2bc"
              strokeWidth=".6"
              opacity=".65"
            />
          ))}
          <path d="M22 22v20" stroke="white" opacity=".7" strokeWidth="4" />
        </g>
      ) : (
        <g transform="rotate(18 38 35)">
          <path
            d={
              /carrot/.test(n)
                ? "M22 23Q24 11 50 19Q59 23 38 62Q23 44 22 23"
                : bulb
                  ? "M39 7C39 23 63 20 61 41C58 66 12 64 15 37Q17 26 39 7"
                  : "M13 35C13 7 60 7 62 35C65 65 11 67 13 35"
            }
            fill={color}
            stroke="#9c5f2b"
            strokeWidth="1.6"
          />
          {citrus ? (
            <path
              d="M17 36h41M38 18v36M23 23l29 26M23 50l29-27"
              stroke="#fff8ad"
              strokeWidth="2.5"
            />
          ) : (
            <path
              d="M22 35Q23 27 29 26"
              stroke="#fff"
              opacity=".6"
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
            />
          )}
          {!bulb && !/potato/.test(n) && (
            <path
              fill="#346342"
              d="M38 18Q16 22 18 6Q31 4 37 15Q38 1 55 3Q55 17 38 18"
            />
          )}
        </g>
      )}
    </svg>
  );
}
