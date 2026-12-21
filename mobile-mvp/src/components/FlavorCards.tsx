import { useState } from "react";
import { COMMON_ALLERGENS, COMMON_CUISINES } from "../domain/recipes";
import {
  initial,
  type FlavorCard,
  type Playbox,
  type Update,
} from "../domain/hearth";
import { Braise } from "./Braise";

export function FlavorCards({
  box,
  update,
  start,
  allowed,
  household,
}: {
  box: Playbox;
  update: Update;
  start: () => void;
  allowed: boolean;
  household: string[];
}) {
  const [index, setIndex] = useState(0);
  const card = box.cards[index];
  const exclusions = [
    ...new Set([
      ...household,
      ...box.cards.slice(0, box.players).flatMap((c) => c.allergies),
    ]),
  ];
  const change = (patch: Partial<FlavorCard>) =>
    update({
      cards: box.cards.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    });
  function chips(key: "allergies" | "tastes", values: readonly string[]) {
    return (
      <div className="choices">
        {values.map((value) => {
          const active = card[key].includes(value);
          return (
            <button
              key={value}
              aria-pressed={active}
              onClick={() =>
                change({
                  [key]: active
                    ? card[key].filter((t) => t !== value)
                    : [...card[key], value],
                })
              }
            >
              {active ? "✓ " : ""}
              {value}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <div className="between">
        <div>
          <small>Dinner Duel</small>
          <h2>Flavor Cards</h2>
        </div>
        <Braise outfit={box.outfit} mood="excited" />
      </div>
      <div className="between">
        <b>Players</b>
        <div className="choices">
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              aria-pressed={box.players === n}
              onClick={() => {
                update({ players: n });
                setIndex(Math.min(index, n - 1));
              }}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="players">
        {box.cards.slice(0, box.players).map((c, i) => (
          <button
            key={i}
            aria-pressed={index === i}
            onClick={() => setIndex(i)}
          >
            <i style={{ background: c.color }} />
            {c.name || "Player " + (i + 1)}
          </button>
        ))}
      </div>
      <section className="panel flavor">
        <label>
          <small>Player {index + 1}</small>
          <input
            className="block w-full"
            value={card.name}
            maxLength={22}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <div className="choices">
          {initial.cards.map(({ color }, i) => (
            <button
              key={color}
              aria-label={["Ember", "Sage", "Plum", "Honey"][i]}
              aria-pressed={card.color === color}
              onClick={() => change({ color })}
            >
              <i style={{ background: color }} />
            </button>
          ))}
        </div>
        <div>
          <small>Exclude for everyone</small>
          {chips("allergies", COMMON_ALLERGENS)}
          {card.allergies.includes("review required") && (
            <button
              className="line"
              onClick={() =>
                change({
                  allergies: card.allergies.filter(
                    (a) => a !== "review required",
                  ),
                })
              }
            >
              Confirm reviewed exclusions
            </button>
          )}
        </div>
        <div>
          <small>Favorite flavors</small>
          {chips("tastes", COMMON_CUISINES)}
        </div>
      </section>
      <p>
        Review every card before playing.{" "}
        {exclusions.length ? (
          <>
            Everyone avoids <b>{exclusions.join(", ")}</b>.
          </>
        ) : (
          "No allergens flagged."
        )}{" "}
        Check labels and cross-contact.
      </p>
      {allowed ? (
        <button className="cta" onClick={start}>
          Start Duel
        </button>
      ) : (
        <p>
          No eligible deck. Try more cooking time or reset swaps in Tonight.
        </p>
      )}
    </>
  );
}
