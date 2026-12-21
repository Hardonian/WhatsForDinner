import { useId } from "react";

function Leaf() {
  return (
    <>
      <path fill="#548443" d="M0 0Q-19-23 6-43Q21-14 0 0" />
      <path fill="#2b5a37" d="M0 0Q11-24 6-43Q21-14 0 0" />
      <path d="M0 5 5-32" stroke="#c2d780" fill="none" />
    </>
  );
}

function Tomato() {
  return (
    <>
      <path
        fill="#b7351f"
        d="M-28 0C-27-17-12-23 0-19 30-26 39 12 14 22-6 30-28 19-28 0"
      />
      <ellipse cx="-4" cy="-2" rx="24" ry="21" fill="#f2512e" />
      <path
        d="M-19-5Q-17-11-12-12"
        stroke="#ffad75"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
      <path
        fill="#234e33"
        d="m0-16-13-5 9 7-6 6 11-5 11 6-7-9 11-3-13-1 1-9-4 1Z"
      />
    </>
  );
}

export function MarketBag({ empty = false }: { empty?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 150"
      className={empty ? "empty-art" : "market"}
    >
      <ellipse cx="91" cy="138" rx="67" ry="7" fill="#23452b" opacity=".18" />
      <path d="M23 67 57 55 142 59 159 71Z" fill="#a35a29" />
      {!empty && (
        <>
          <g transform="rotate(25 127 58)">
            <rect
              x="111"
              y="2"
              width="32"
              height="100"
              rx="16"
              fill="#d07a29"
            />
            <rect x="111" y="2" width="26" height="94" rx="13" fill="#f7b849" />
            {[16, 34, 52].map((y) => (
              <path
                key={y}
                transform={`translate(111 ${y})`}
                d="M0 8Q7-5 22 0 11 1 5 14Z"
                fill="#ffebae"
              />
            ))}
          </g>
          {[-55, -19, 14, 49].map((a) => (
            <g key={a} transform={`translate(59 69) rotate(${a}) scale(1.45)`}>
              <Leaf />
            </g>
          ))}
          <g transform="translate(92 44) rotate(14)">
            <path
              d="M0 1Q-18-23-6-26L0-11Q0-36 9-32L6-12Q19-29 21-19L4 3"
              fill="#477636"
            />
            <path d="M-14 5Q-12-7 7-6T17 12L2 58Z" fill="#ff832b" />
            <path
              d="M-13 9H-1M8 18H15M-8 26H0"
              stroke="#ce4e15"
              strokeWidth="3"
            />
          </g>
          <g transform="translate(62 67) rotate(-12)">
            <Tomato />
          </g>
          <g transform="translate(117 79) rotate(47) scale(1.22)">
            <Leaf />
          </g>
          <circle cx="105" cy="76" r="21" fill="#ffda53" />
        </>
      )}
      <path fill="#d4914e" d="M23 66 42 72 51 139 33 133Z" />
      <path
        fill="#f4be79"
        d="M41 69l7 3 7-4 7 4 7-4 7 4 7-4 7 4 7-4 7 4 7-4 7 4 7-4 7 4 7-4 7 4 13-4-11 70H50Z"
      />
      <path
        d="M69 83Q70 126 98 126T129 83"
        stroke="#b96b32"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M69 82Q70 119 98 119T129 82"
        stroke="#fff1cb"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      {!empty && (
        <g transform="translate(38 121) scale(.9)">
          <Tomato />
        </g>
      )}
      <path
        fill="#e99e1b"
        d="M21 15q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M162 40q2 8 9 9-7 1-9 9-2-8-9-9 7-1 9-9"
      />
    </svg>
  );
}

export function Dish({ title }: { title: string }) {
  const id = useId();
  const soup = /soup|curry/i.test(title);
  const noodles = /pasta|noodle|slaw/i.test(title);
  const beans = /black bean|taco/i.test(title);
  const citrus = /lime|lemon|rice bowl/i.test(title);
  const cubes = /potato|tofu|chicken/i.test(title);
  const base = soup
    ? "#db6624"
    : noodles
      ? "#e09733"
      : cubes
        ? "#895125"
        : "#edcc8e";
  return (
    <svg
      className="dish"
      viewBox="0 0 360 178"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={id}>
          <stop offset=".78" stopColor="#fff6df" />
          <stop offset=".88" stopColor="#d7c9ab" />
          <stop offset=".98" stopColor="#fffdf0" />
        </radialGradient>
      </defs>
      <rect
        width="360"
        height="178"
        fill={
          soup ? "#efbc93" : beans ? "#b9cba2" : noodles ? "#eaa576" : "#eac88f"
        }
      />
      <g transform="rotate(-21 70 100)" stroke="#fff9de" opacity=".5">
        <rect x="-15" y="-90" width="118" height="360" fill="#f9edd0" />
        {Array.from({ length: 12 }, (_, i) => (
          <path
            key={i}
            stroke="#bd6048"
            strokeWidth="7"
            opacity=".55"
            d={`M${i * 21 - 15} -50v330M-15 ${i * 21 - 30}h118`}
          />
        ))}
      </g>
      <g transform="translate(189 93)">
        <circle cy="8" r="115" fill="#693214" opacity=".25" />
        <circle r="114" fill={`url(#${id})`} />
        <circle r="107" stroke="#7c9c86" strokeWidth="2" fill="none" />
        <circle r="91" fill={base} />
        {Array.from({ length: noodles ? 26 : 110 }, (_, i) => {
          const r = Math.sqrt((i + 0.5) / (noodles ? 26 : 110)) * 78;
          return (
            <g
              key={i}
              transform={`rotate(${i * 137.5}) translate(${r} 0) rotate(${i * 29})`}
            >
              {noodles ? (
                <path
                  d="M-18 6C-16-24 24-15 14 0S-4 12-3 1 12-2 6 3"
                  fill="none"
                  stroke={i % 2 ? "#ffdd84" : "#fff1aa"}
                  strokeWidth="4"
                />
              ) : cubes ? (
                <>
                  <rect
                    x="-11"
                    y="-11"
                    width="24"
                    height="24"
                    rx="5"
                    fill="#bd6624"
                  />
                  <rect
                    x="-11"
                    y="-11"
                    width="20"
                    height="19"
                    rx="4"
                    fill={i % 2 ? "#ffcd69" : "#ed9738"}
                  />
                </>
              ) : (
                <>
                  <ellipse
                    rx="10"
                    ry="7"
                    fill={
                      beans && i % 3
                        ? "#452a27"
                        : soup
                          ? "#ef9235"
                          : i % 2
                            ? "#fff1c5"
                            : "#e3a34c"
                    }
                  />
                  <path
                    stroke="#fff"
                    opacity=".44"
                    d="M-6 0Q-5-4 1-4"
                    fill="none"
                    strokeWidth="2"
                  />
                </>
              )}
            </g>
          );
        })}
        {/salmon/i.test(title) && (
          <g transform="rotate(-28)">
            <rect
              x="-61"
              y="-29"
              width="122"
              height="58"
              rx="14"
              fill="#f58551"
            />
            {[-45, -25, -5, 15, 35].map((x) => (
              <path
                key={x}
                d={`M${x}-27l10 29-10 24`}
                fill="none"
                stroke="#ffd39e"
                strokeWidth="4"
              />
            ))}
          </g>
        )}
        {Array.from({ length: 9 }, (_, i) => (
          <g
            key={i}
            transform={`rotate(${i * 139}) translate(${18 + i * 6} 0)`}
          >
            {i % 3 === 0 && !soup ? (
              <g transform="scale(.55)">
                <Tomato />
              </g>
            ) : (
              <g transform="rotate(34) scale(.67)">
                <Leaf />
              </g>
            )}
          </g>
        ))}
        {/eggs/i.test(title) &&
          [-31, 33].map((x) => (
            <g key={x}>
              <ellipse cx={x} rx="31" ry="37" fill="#fff8db" />
              <circle cx={x} r="17" fill="#ffa20e" />
            </g>
          ))}
        {citrus && (
          <g transform="translate(49 -32) rotate(55)">
            <path
              d="M-34 0a34 34 0 0 0 68 0Z"
              fill="#d5e781"
              stroke="#527332"
              strokeWidth="5"
            />
            <path
              d="M-31 2H31M0 1V31M-22 22 0 1 22 22"
              fill="none"
              stroke="#fffad4"
              strokeWidth="3"
            />
          </g>
        )}
        {Array.from({ length: 50 }, (_, i) => (
          <rect
            key={i}
            transform={`rotate(${i * 138}) translate(${(i * 37) % 83} 0)`}
            width="5"
            height="2.5"
            rx="1"
            fill={i % 3 ? "#28582d" : "#fff6ce"}
          />
        ))}
      </g>
      <g transform="translate(316 120) rotate(25)">
        <Leaf />
        <g transform="rotate(60)">
          <Leaf />
        </g>
      </g>
    </svg>
  );
}
