import { useContext, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Heart,
  X,
  Clock,
  ShoppingBasket,
  Utensils,
  Globe2,
  Leaf,
  Handshake,
  LockKeyhole,
} from "lucide-react";
import { HearthEffects } from "../components/hearthEffects";
import { FlavorCards } from "../components/FlavorCards";
import { sound } from "../audio/sound";
import { Hearth } from "../components/Hearth";
import { Foil } from "../components/Foil";
import { SwipeCard } from "../components/SwipeCard";
import { Dish } from "../components/FoodArt";
import { Braise, Produce } from "../components/Braise";
import {
  branches,
  counters,
  props,
  outfits,
  type Playbox,
  type Update,
} from "../domain/hearth";
import { computeKitchenImpact } from "../domain/impact";
import { formatShoppingListExport } from "../domain/recipes";
import type { DinnerPick, Ingredient } from "../contracts/types";

function Countdown({ seconds }: { seconds: number }) {
  const [end] = useState(() => Date.now() + seconds * 1000);
  const [left, set] = useState(seconds);
  useEffect(() => {
    const id = setInterval(
      () => set(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
      250,
    );
    return () => clearInterval(id);
  }, [end]);
  return (
    <span className="time">
      <Clock size={15} />
      {left
        ? Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")
        : "Take your time"}
    </span>
  );
}

export function Reveal({
  title,
  detail,
  stamps = [],
  children,
}: {
  title: string;
  detail: string;
  stamps?: string[];
  children: React.ReactNode;
}) {
  return (
    <section className="showtime animate-screen-in">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--drift": (((i * 37) % 100) - 50) * 3.8 + "px",
                animationDelay: (i % 7) * 0.1 + "s",
                background: ["#d94f30", "#3e6b4f", "#9b79bc", "#d99b26"][i % 4],
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <Hearth celebrate />
      <h2>{title}</h2>
      <small>{detail}</small>
      {stamps.length > 0 && (
        <div className="tiles stamps awarded">
          {stamps.map((name) => (
            <Stamp name={name} key={name} />
          ))}
        </div>
      )}
      {children}
    </section>
  );
}

interface GameProps {
  outfit: number;
  back: () => void;
}
function Back({ back }: { back: () => void }) {
  return (
    <button className="line" onClick={back}>
      <ArrowLeft size={17} /> Tonight
    </button>
  );
}

function pulse(pattern: number | number[] = 10) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* Haptics are optional. */
  }
}

type PinAction = (pick: DinnerPick) => React.ReactNode;
export function Duel({
  deck,
  back,
  select,
  outfit,
  box,
  update,
  household,
  pin,
}: GameProps & {
  deck: DinnerPick[];
  select: (pick: DinnerPick) => void;
  box: Playbox;
  update: Update;
  household: string[];
  pin: PinAction;
}) {
  const [started, start] = useState(false);
  const [dealtDeck, setDealtDeck] = useState<DinnerPick[]>([]);
  const [round, set] = useState(0);
  const [votes, vote] = useState<Record<string, number>>({});
  const [winner, win] = useState<DinnerPick>();
  const [handoff, pass] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const activeDeck = dealtDeck.length > 0 ? dealtDeck : deck;
  const player = activeDeck.length ? Math.floor(round / activeDeck.length) : 0;
  const active = box.cards[player];
  const card = activeDeck.length ? activeDeck[round % activeDeck.length] : undefined;
  const done = !activeDeck.length || player >= box.players;
  function choose(yes: boolean) {
    if (!card) return;
    const count = (votes[card.id] ?? 0) + Number(yes);
    if (count === box.players) {
      pulse([14, 40, 20]);
      sound("chord");
      win(card);
      window.scrollTo(0, 0);
      return;
    }
    pulse();
    vote({ ...votes, [card.id]: count });
    if ((round + 1) % activeDeck.length === 0 && player + 1 < box.players)
      pass(true);
    set(round + 1);
  }
  async function copyMissing(pick: DinnerPick) {
    const text = formatShoppingListExport(pick.missing_items);
    if (!text) return;
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      /* Clipboard may be unavailable in restricted contexts. */
    }
    setCopied(true);
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="stage animate-screen-in">
      <div className="between">
        <Back back={back} />
        {started && !winner && !done && <Countdown seconds={60} />}
      </div>
      {!started ? (
        <FlavorCards
          box={box}
          update={update}
          household={household}
          allowed={deck.length > 0}
          deckCount={deck.length}
          start={() => {
            if (!deck.length) return;
            setDealtDeck(deck);
            set(0);
            vote({});
            pass(false);
            start(true);
            window.scrollTo(0, 0);
          }}
        />
      ) : winner ? (
        <Reveal title="It’s a match!" detail="Dinner Duel  /  Showtime">
          <Foil className="winner">
            <Dish title={winner.title} />
            <h3>{winner.title}</h3>
            <div className="duel-winner-meta">
              <span className="time">
                <Clock size={14} aria-hidden="true" />
                {winner.cook_time_minutes} min
              </span>
              <span>
                {winner.matched_ingredients.length}/{winner.ingredients.length}{" "}
                on hand
              </span>
            </div>
            <div className="duel-braise-note">
              <Braise mood="cheering" outfit={outfit} />
              <span>
                Braise approves — unanimous {box.players}-player pick!
              </span>
            </div>
          </Foil>
          <section
            className="duel-missing"
            aria-label="Missing ingredients checklist"
          >
            <div className="between">
              <b>
                {winner.missing_items.length > 0
                  ? `Missing Ingredients (${winner.missing_items.length})`
                  : "All ingredients on hand!"}
              </b>
              {winner.missing_items.length > 0 && (
                <button
                  type="button"
                  className="line"
                  onClick={() => void copyMissing(winner)}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Copied!" : "Copy list"}
                </button>
              )}
            </div>
            {winner.missing_items.length > 0 && (
              <ul>
                {winner.missing_items.map((item) => (
                  <li key={item.title}>
                    <span className="capitalize">{item.title}</span>
                    <span>
                      {item.qty} {item.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="duel-disclaimer">
            Verify labels, allergens, and cross-contact before cooking.
          </p>
          {pin(winner)}
          <button className="cta" onClick={() => select(winner)}>
            Let’s Cook This
          </button>
        </Reveal>
      ) : handoff || done || !card ? (
        <section className="panel center">
          <Braise mood="excited" outfit={outfit} />
          <h2>{handoff ? "Pass the phone" : "No match this round"}</h2>
          <p>
            {handoff
              ? (active.name || "Player " + (player + 1)) +
                ", pick your favorites. The first unanimous yes wins."
              : "Your pantry picks are still waiting."}
          </p>
          <button
            className="cta"
            onClick={() => (handoff ? pass(false) : back())}
          >
            {handoff ? "Player " + (player + 1) + " ready" : "Back to picks"}
          </button>
        </section>
      ) : (
        <>
          <small>
            <i className="player-dot" style={{ background: active.color }} />{" "}
            {active.name || "Player " + (player + 1)} ·{" "}
            {(round % activeDeck.length) + 1} / {activeDeck.length}
          </small>
          <h2>Would you cook this?</h2>
          <SwipeCard key={round} choose={choose}>
            <div className="plating">
              <Dish title={card.title} />
            </div>
            <span className="time">{card.cook_time_minutes} min</span>
            <h3>{card.title}</h3>
            <p>{card.ingredients.join(" · ")}</p>
            {card.allergen_flags.length > 0 && (
              <b>Contains {card.allergen_flags.join(", ")}</b>
            )}
          </SwipeCard>
          <div className="pair">
            <button className="secondary" onClick={() => choose(false)}>
              <X />
              Pass
            </button>
            <button className="cta" onClick={() => choose(true)}>
              <Heart />
              Yes
            </button>
          </div>
          <p className="text-center">Swipe left to pass or right for yes.</p>
        </>
      )}
    </div>
  );
}

export function Basket({
  items,
  back,
  outfit,
  finish,
}: GameProps & { items: Ingredient[]; finish: () => void }) {
  const { rescues } = useContext(HearthEffects)!;
  return (
    <div className="stage animate-screen-in">
      <div className="between">
        <Back back={back} />
        <Countdown seconds={600} />
      </div>
      <small>After-Hours Showdown</small>
      <h2>Mystery Basket</h2>
      <section className="panel center challenge">
        <div className="cloche" aria-hidden="true">
          <div className="dome" />
          {Array.from({ length: 12 }, (_, i) => (
            <i
              key={i}
              style={{
                left: 5 + ((i * 37) % 87) + "%",
                animationDelay: 0.51 + (i % 4) * 0.07 + "s",
              }}
            />
          ))}
        </div>
        <Braise mood="excited" outfit={outfit} />
        {rescues ? (
          <>
            <h3>Outsmart the Wilt Gremlin</h3>
            <p>
              Give these three a second act. Can you turn one into a topping and
              bring the others together in a bowl?
            </p>
          </>
        ) : (
          <>
            <h3>The Takeout Temptation</h3>
            <p>
              Make a house special with these three. Give it a name worthy of a
              spot on the menu.
            </p>
          </>
        )}
        <div className="tiles">
          {items.map((i) => (
            <div key={i.id}>
              <Produce name={i.ingredient} />
              {i.ingredient}
            </div>
          ))}
        </div>
      </section>
      <p className="rounded-2xl bg-amber-50 p-4 text-amber-950">
        Check freshness, labels, allergens and dietary needs. Take as long as
        you need to cook safely.
      </p>
      <p>Finishing uses one pantry unit of each item.</p>
      <button className="cta" onClick={finish}>
        Basket cleared!
      </button>
    </div>
  );
}

const icons = [Clock, Leaf, Utensils, Globe2, Handshake, ShoppingBasket];
const hints = [
  "Cook in 15 min or less",
  "Use a rescue item",
  "Cook a saucy dish",
  "Cook two cuisines",
  "Cook a match",
  "Clear a basket",
];
function Stamp({ name }: { name: string }) {
  const Icon = icons[branches.findIndex((b) => b === name)];
  return (
    <Foil className="earned">
      <span>
        <Icon />
      </span>
      {name}
      <p>Stamped</p>
    </Foil>
  );
}
export function Passport({
  box,
  update,
  gallery,
  favorites,
  pin,
  select,
}: {
  box: Playbox;
  update: Update;
  gallery: DinnerPick[];
  favorites: DinnerPick[];
  pin: PinAction;
  select: (pick: DinnerPick) => void;
}) {
  const impact = computeKitchenImpact(box);
  return (
    <div className="stage animate-screen-in">
      <small>
        {impact.rankTitle} · {box.stamps.length} of 6 stamps ·{" "}
        {box.dishes.length} {box.dishes.length === 1 ? "dish" : "dishes"}
      </small>
      <h2>Flavor Passport</h2>
      <Hearth />
      <section className="panel" aria-label="Kitchen impact summary">
        <div className="between">
          <div>
            <small>Kitchen Impact</small>
            <h3>{impact.rankTitle}</h3>
          </div>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">
            ~${impact.estimatedDollarsSaved} saved
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-paper p-2">
            <b className="block text-base text-ink">{impact.mealsCooked}</b>
            <span className="text-xs text-muted">Cooked</span>
          </div>
          <div className="rounded-2xl bg-paper p-2">
            <b className="block text-base text-ink">
              {impact.estimatedFoodSavedLbs} lb
            </b>
            <span className="text-xs text-muted">Rescued</span>
          </div>
          <div className="rounded-2xl bg-paper p-2">
            <b className="block text-base text-ink">{impact.cuisinesExplored}</b>
            <span className="text-xs text-muted">Cuisines</span>
          </div>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Passport mastery progress"
          aria-valuenow={impact.progressPct}
        >
          <div style={{ transform: `scaleX(${impact.progressPct / 100})` }} />
        </div>
        <p>{impact.nextMilestoneLabel}</p>
      </section>
      <p>
        {box.stamps.length
          ? "On the shelf · " + props.slice(0, box.stamps.length).join(" · ")
          : "Earn a stamp to put a tiny herb pot on your shelf."}
      </p>
      <div className="tiles stamps">
        {branches.map((b, i) => {
          const Icon = icons[i];
          if (box.stamps.includes(b)) return <Stamp key={b} name={b} />;
          return (
            <div key={b}>
              <span>
                <Icon />
              </span>
              {b}
              <p>{hints[i]}</p>
            </div>
          );
        })}
      </div>
      {favorites.length > 0 && (
        <details className="fridge">
          <summary>
            <Heart size={17} /> Passport favorites{" "}
            <span>{favorites.length}</span>
          </summary>
          {favorites.map((p) => (
            <div key={p.title} className="center">
              <b>{p.title}</b>
              {pin(p)}
            </div>
          ))}
        </details>
      )}
      <section className="panel">
        <div className="between">
          <div>
            <h3>Make it yours</h3>
            <p>Collect stamps to unlock new looks.</p>
          </div>
          <Braise
            outfit={box.outfit}
            mood={box.stamps.length ? "excited" : "calm"}
          />
        </div>
        {[counters, outfits].map((group, g) => (
          <div key={g}>
            <small>{g ? "Braise" : "Kitchen counter"}</small>
            <div className="choices">
              {group.map((label, i) => {
                const required = i ? i * 2 - g : 0;
                const locked = box.stamps.length < required;
                return (
                  <button
                    key={label}
                    disabled={locked}
                    aria-pressed={(g ? box.outfit : box.counter) === i}
                    onClick={() => update(g ? { outfit: i } : { counter: i })}
                  >
                    {locked && (
                      <>
                        <LockKeyhole size={13} />
                        {required} ·{" "}
                      </>
                    )}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>
      <h3>Cook’s Nook</h3>
      {!gallery.length && <p>No postcards match your current preferences.</p>}
      {gallery.slice(0, 2).map((p) => (
        <Foil key={p.id}>
          <article className="panel nook">
            <Dish title={p.title} />
            <small>Made with pantry swaps</small>
            <h3>{p.title}</h3>
            <p>
              {p.matched_ingredients.length}/{p.ingredients.length} on hand ·{" "}
              {p.cook_time_minutes} min
            </p>
            <button className="secondary" onClick={() => select(p)}>
              Try with my pantry
            </button>
            {pin(p)}
          </article>
        </Foil>
      ))}
    </div>
  );
}
