import { ChevronDown, Pin, Plus, ShoppingBasket, X } from "lucide-react";
import { useState } from "react";
import {
  days,
  FRIDGE_EXPIRY_LABEL,
  type FridgeExpiryBucket,
  type FridgeItem,
  type Playbox,
  type Update,
} from "../domain/hearth";
import { ingredientNamesMatch } from "../domain/recipes";
import type { DinnerPick, Ingredient } from "../contracts/types";

const EXPIRY_BUCKETS: FridgeExpiryBucket[] = ["today", "2days", "week"];
const FALLBACK_QUICK_ITEMS = ["tomato", "spinach", "lime", "avocado", "carrot", "potato"];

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
  fridgeItems,
  pantry,
  update,
  sync,
  onAddFridgeItem,
  onRemoveFridgeItem,
  onCycleFridgeExpiry,
}: {
  pins: Playbox["pins"];
  fridgeItems: FridgeItem[];
  pantry: Ingredient[];
  update: Update;
  sync: () => Promise<string>;
  onAddFridgeItem: (name: string, expiry: FridgeExpiryBucket) => void;
  onRemoveFridgeItem: (item: FridgeItem) => void;
  onCycleFridgeExpiry: (item: FridgeItem) => void;
}) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState("");
  const [bucket, setBucket] = useState<FridgeExpiryBucket>("2days");

  const count = Object.keys(pins).length;
  const quickSuggestions = [
    ...pantry
      .filter((row) => (row.quantity ?? 0) > 0)
      .map((row) => row.ingredient),
    ...FALLBACK_QUICK_ITEMS,
  ]
    .filter(
      (name, idx, arr) =>
        arr.findIndex((other) => ingredientNamesMatch(other, name)) === idx &&
        !fridgeItems.some((item) => ingredientNamesMatch(item.name, name)),
    )
    .slice(0, 6);

  const submitDraft = () => {
    const clean = draft.trim();
    if (!clean) return;
    onAddFridgeItem(clean, bucket);
    setDraft("");
  };

  return (
    <details className="fridge">
      <summary>
        <Pin size={18} /> Fridge Board{" "}
        <span>
          {count} / 7
          {fridgeItems.length > 0 ? ` · ${fridgeItems.length} expiring` : ""}
        </span>
        <ChevronDown size={17} />
      </summary>

      {/* 7-Day Expiring Items -> 5 PM Pick Nudge */}
      <div className="fridge-expiring">
        <div className="between">
          <small>Expiring soon (nudges 5 PM pick)</small>
          <div className="expiry-picker" role="group" aria-label="Expiry window">
            {EXPIRY_BUCKETS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={bucket === opt}
                onClick={() => setBucket(opt)}
                className="expiry-chip"
                data-expiry={opt}
              >
                <i className="expiry-dot" aria-hidden="true" />
                {FRIDGE_EXPIRY_LABEL[opt]}
              </button>
            ))}
          </div>
        </div>

        <div className="fridge-add-row">
          <input
            type="text"
            value={draft}
            maxLength={32}
            placeholder="Tap to add expiring item (e.g. spinach)"
            aria-label="Add expiring fridge item"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitDraft();
              }
            }}
          />
          <button
            type="button"
            className="secondary fridge-add-btn"
            onClick={submitDraft}
            disabled={!draft.trim()}
            aria-label="Add expiring item"
          >
            <Plus size={16} /> Add
          </button>
        </div>

        {quickSuggestions.length > 0 && (
          <div className="fridge-quick" aria-label="Quick add expiring items">
            {quickSuggestions.map((name) => (
              <button
                key={name}
                type="button"
                className="fridge-quick-chip"
                onClick={() => onAddFridgeItem(name, bucket)}
              >
                + {name}
              </button>
            ))}
          </div>
        )}

        {fridgeItems.length > 0 && (
          <ul className="fridge-expiring-list" aria-label="Expiring fridge items">
            {fridgeItems.map((item) => (
              <li key={item.id} className="fridge-expiring-row">
                <button
                  type="button"
                  className="expiry-chip"
                  data-expiry={item.expiry}
                  aria-label={`Change expiry for ${item.name} (${FRIDGE_EXPIRY_LABEL[item.expiry]})`}
                  onClick={() => onCycleFridgeExpiry(item)}
                >
                  <i className="expiry-dot" aria-hidden="true" />
                  {FRIDGE_EXPIRY_LABEL[item.expiry]}
                </button>
                <span className="capitalize font-medium">{item.name}</span>
                <button
                  type="button"
                  className="fridge-remove-btn"
                  aria-label={`Remove expiring ${item.name}`}
                  onClick={() => onRemoveFridgeItem(item)}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 7-Day Meal Pin Ribbon */}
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
