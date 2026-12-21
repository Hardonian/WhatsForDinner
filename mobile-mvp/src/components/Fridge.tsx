import { ChevronDown, Pin, ShoppingBasket, X } from "lucide-react";
import { useState } from "react";
import { days, type Playbox, type Update } from "../domain/hearth";
import type { DinnerPick } from "../contracts/types";

export function PinMeal({
  pick,
  pins,
  update,
}: {
  pick: DinnerPick;
  pins: Playbox["pins"];
  update: Update;
}) {
  const [expanded, show] = useState(false);
  const pinned = days.filter((d) => pins[d]?.title === pick.title);
  return (
    <div className="pin-meal">
      <button
        className="line"
        aria-expanded={expanded}
        onClick={() => show(!expanded)}
      >
        <Pin size={15} />
        {pinned.length
          ? "Pinned · " + pinned.join(", ")
          : "Pin to Fridge Board"}
      </button>
      {expanded && (
        <div className="choices">
          {days.map((day) => (
            <button
              key={day}
              aria-pressed={pinned.includes(day)}
              aria-label={day + (pins[day] ? " · occupied" : "")}
              onClick={() => {
                const next = { ...pins };
                if (pinned.includes(day)) delete next[day];
                else next[day] = pick;
                update({ pins: next });
              }}
            >
              {day}
              {pins[day] && !pinned.includes(day) ? " •" : ""}
            </button>
          ))}
          <span>Tap to pin or unpin. A dot means you’ll replace a meal.</span>
        </div>
      )}
    </div>
  );
}

export function Fridge({
  pins,
  update,
  sync,
}: {
  pins: Playbox["pins"];
  update: Update;
  sync: () => Promise<string>;
}) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const count = Object.keys(pins).length;
  return (
    <details className="fridge">
      <summary>
        <Pin size={18} /> Fridge Board <span>{count} / 7</span>
        <ChevronDown size={17} />
      </summary>
      <div className="ribbon">
        {days.map((day) => (
          <span key={day} className={pins[day] ? "pinned" : ""}>
            {day}
          </span>
        ))}
      </div>
      {!count && (
        <p>
          Pin a pick, a Duel winner or a Cook’s Nook favorite to plan your week.
        </p>
      )}
      {days.map(
        (day) =>
          pins[day] && (
            <div key={day} className="fridge-row">
              <b>{day}</b>
              {pins[day].title}
              <button
                aria-label={"Unpin " + day}
                onClick={() => {
                  const next = { ...pins };
                  delete next[day];
                  update({ pins: next });
                  setStatus("");
                }}
              >
                <X size={16} />
              </button>
            </div>
          ),
      )}
      <button
        className="cta"
        disabled={!count || pending}
        onClick={async () => {
          setPending(true);
          try {
            setStatus(await sync());
          } catch {
            setStatus("Couldn’t sync. Check your connection and retry.");
          } finally {
            setPending(false);
          }
        }}
      >
        <ShoppingBasket size={17} /> Sync Week to Shop
      </button>
      <p role="status">{status}</p>
    </details>
  );
}
