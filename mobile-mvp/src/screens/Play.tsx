import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Heart,
  X,
  Download,
  Clock,
  ShoppingBasket,
  Utensils,
  Globe2,
  Leaf,
  Handshake,
  LockKeyhole,
} from "lucide-react";
import { Dish } from "../components/FoodArt";
import { Braise, Produce } from "../components/Braise";
import {
  branches,
  counters,
  match,
  outfits,
  type Playbox,
  type Update,
} from "../domain/hearth";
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
  outfit,
  children,
}: {
  title: string;
  detail: string;
  outfit: number;
  children: React.ReactNode;
}) {
  return (
    <section className="showtime animate-screen-in">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37) % 100) + "%",
              animationDelay: (i % 7) * 0.1 + "s",
              background: ["#d94f30", "#3e6b4f", "#9b79bc", "#d99b26"][i % 4],
            }}
          />
        ))}
      </div>
      <Braise mood="cheering" outfit={outfit} />
      <small>{detail}</small>
      <h2>{title}</h2>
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

export function Duel({
  deck,
  back,
  select,
  outfit,
}: GameProps & { deck: DinnerPick[]; select: (pick: DinnerPick) => void }) {
  const [round, set] = useState(0);
  const [votes, vote] = useState<string[]>([]);
  const [winner, win] = useState<DinnerPick>();
  const [handoff, pass] = useState(false);
  const start = useRef(0);
  const [drag, move] = useState(0);
  const card = deck[round % 5];
  function choose(yes: boolean) {
    move(0);
    if (round < 5 && yes) vote([...votes, card.id]);
    if (round >= 5 && match(votes, card.id, yes)) {
      win(card);
      return;
    }
    if (round === 4) pass(true);
    set(round + 1);
  }
  return (
    <div className="stage animate-screen-in">
      <div className="between">
        <Back back={back} />
        {!winner && round < 10 && <Countdown seconds={60} />}
      </div>
      {winner ? (
        <Reveal
          title="It’s a match!"
          detail="Dinner Duel  /  Showtime"
          outfit={outfit}
        >
          <Dish title={winner.title} />
          <h3>{winner.title}</h3>
          <button className="cta" onClick={() => select(winner)}>
            Let’s Cook This
          </button>
        </Reveal>
      ) : handoff || round === 10 ? (
        <section className="panel center">
          <Braise mood="excited" outfit={outfit} />
          <h2>{handoff ? "Pass the phone" : "No match this round"}</h2>
          <p>
            {handoff
              ? "Player 2, pick your favourites. The first shared yes wins."
              : "Your pantry picks are still waiting."}
          </p>
          <button
            className="cta"
            onClick={() => (handoff ? pass(false) : back())}
          >
            {handoff ? "Player 2 ready" : "Back to picks"}
          </button>
        </section>
      ) : (
        <>
          <small>
            Dinner Duel · Player {round < 5 ? 1 : 2} · {(round % 5) + 1} / 5
          </small>
          <h2>Would you cook this?</h2>
          <article
            key={round}
            className="pick vote animate-screen-in"
            style={{ translate: drag + "px", rotate: drag / 12 + "deg" }}
            onPointerDown={(e) => {
              if (!e.isPrimary) return;
              start.current = e.clientX;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                move(Math.min(100, Math.max(-100, e.clientX - start.current)));
            }}
            onPointerCancel={() => move(0)}
            onPointerUp={(e) => {
              if (!e.isPrimary) return;
              const delta = e.clientX - start.current;
              if (Math.abs(delta) > 55) choose(delta > 0);
              else move(0);
            }}
          >
            <div className="plating">
              <Dish title={card.title} />
            </div>
            <span className="time">{card.cook_time_minutes} min</span>
            <h3>{card.title}</h3>
            <p>{card.ingredients.join(" · ")}</p>
            {card.allergen_flags.length > 0 && (
              <b>Contains {card.allergen_flags.join(", ")}</b>
            )}
          </article>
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
  return (
    <div className="stage animate-screen-in">
      <div className="between">
        <Back back={back} />
        <Countdown seconds={600} />
      </div>
      <small>After-Hours Showdown</small>
      <h2>Mystery Basket</h2>
      <section className="panel center">
        <Braise mood="excited" outfit={outfit} />
        <h3>Outsmart the Wilt Gremlin</h3>
        <p>
          Give these three a second act. Can you turn one into a topping and
          bring the others together in a bowl?
        </p>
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

export function Postcard({ names }: { names: string[] }) {
  const ref = useRef<SVGSVGElement>(null);
  function download() {
    if (!ref.current) return;
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(ref.current)], {
        type: "image/svg+xml",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "hearthline-basket.svg";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  return (
    <>
      <svg
        ref={ref}
        viewBox="0 0 320 208"
        className="postcard"
        role="img"
        aria-label="Mystery Basket postcard"
      >
        <defs>
          <linearGradient id="pearl" x2="1" y2="1">
            <stop stopColor="#f8eaff" />
            <stop offset=".55" stopColor="#fff8e8" />
            <stop offset="1" stopColor="#ffc8a8" />
          </linearGradient>
        </defs>
        <rect width="320" height="208" rx="16" fill="url(#pearl)" />
        <rect
          x="9"
          y="9"
          width="302"
          height="190"
          rx="10"
          fill="none"
          stroke="#956344"
          strokeDasharray="4 3"
        />
        <g textAnchor="middle" fill="#482819" fontFamily="Georgia,serif">
          <text x="160" y="34" fontSize="12" letterSpacing="3">
            HEARTHLINE
          </text>
          <path d="M103 88a57 34 0 0 0 114 0" fill="#cc4829" />
          {names.map((n, i) => (
            <g key={n} transform={`translate(${96 + i * 42} 51)`}>
              <svg width="48" height="44">
                <Produce name={n} />
              </svg>
            </g>
          ))}
          <text x="160" y="148" fontSize="24">
            The midnight trio
          </text>
          <text
            x="160"
            y="175"
            fontSize={Math.min(13, 495 / names.join(" • ").length)}
          >
            {names.join(" • ")}
          </text>
        </g>
      </svg>
      <button className="cta" onClick={download}>
        <Download size={18} />
        Download postcard
      </button>
    </>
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
export function Passport({
  box,
  update,
  gallery,
  select,
}: {
  box: Playbox;
  update: Update;
  gallery: DinnerPick[];
  select: (pick: DinnerPick) => void;
}) {
  return (
    <div className="stage animate-screen-in">
      <small>
        {box.stamps.length} of 6 stamps · {box.dishes.length} dishes
      </small>
      <h2>Flavor Passport</h2>
      <div className="tiles stamps">
        {branches.map((b, i) => {
          const Icon = icons[i];
          const has = box.stamps.includes(b);
          return (
            <div className={has ? "earned" : ""} key={b}>
              <span>
                <Icon />
              </span>
              {b}
              <p>{has ? "Stamped" : hints[i]}</p>
            </div>
          );
        })}
      </div>
      {box.dishes.length > 0 && <p>Cooked here · {box.dishes.join(" · ")}</p>}
      <section className="panel">
        <div className="between">
          <div>
            <h3>Make it yours</h3>
            <p>Each new stamp unlocks a look.</p>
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
        <article className="panel nook" key={p.id}>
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
        </article>
      ))}
    </div>
  );
}
