import { Braise } from "../components/Braise";
import {
  AlertCircle,
  Check,
  Copy,
  Minus,
  Plus,
  Share2,
  Shield,
  Trash2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ShoppingItem, ShoppingList } from "../contracts/types.ts";
import { groupShoppingItemsByAisle } from "../domain/recipes.ts";

interface ShoppingListScreenProps {
  outfit: number;
  list: ShoppingList | null;
  conflictNotice: string | null;
  onToggleItem: (index: number) => Promise<void>;
  onChangeQty: (index: number, qty: number) => Promise<void>;
  onRemoveItem: (index: number) => Promise<void>;
  onClearChecked: () => Promise<void>;
  onAddManualItem: (item: ShoppingItem) => Promise<void>;
  onExportList: () => Promise<string>;
  onReloadConflict: () => Promise<void>;
  onOpenSettings: () => void;
}

const COMMON_UNITS = [
  "item",
  "whole",
  "can",
  "pack",
  "bag",
  "lb",
  "cup",
] as const;

export function ShoppingListScreen({
  outfit,
  list,
  conflictNotice,
  onToggleItem,
  onChangeQty,
  onRemoveItem,
  onClearChecked,
  onAddManualItem,
  onExportList,
  onReloadConflict,
  onOpenSettings,
}: ShoppingListScreenProps) {
  const [title, setTitle] = useState("");
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState("item");
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const items = list?.items ?? [];
  const checkedCount = items.filter((i) => i.checked).length;
  const remainingCount = items.length - checkedCount;
  const groups = groupShoppingItemsByAisle(items);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    await onAddManualItem({
      title: cleaned,
      qty: Math.max(1, qty),
      unit,
      checked: false,
    });
    setTitle("");
    setQty(1);
  };

  const handleShareOrCopy = async (preferCopy: boolean) => {
    if (!list || items.length === 0) return;
    try {
      const plainText = await onExportList();
      if (!preferCopy && typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: list.name ?? "What's For Dinner Shopping List",
          text: plainText,
        });
        setShareStatus("Opened share sheet");
      } else if (
        typeof navigator !== "undefined" &&
        navigator.clipboard?.writeText
      ) {
        await navigator.clipboard.writeText(plainText);
        setShareStatus("Copied plain-text list");
      } else {
        setShareStatus("List ready to copy");
      }
      setTimeout(() => setShareStatus(null), 2600);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setShareStatus("Could not share right now");
      setTimeout(() => setShareStatus(null), 2600);
    }
  };

  return (
    <div className="animate-screen-in space-y-4 pb-6">
      {/* Header Summary & Share Actions */}
      <section className="list-heading">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-herb">
              By aisle
            </p>
            <h2 className="mt-0.5 text-xl font-bold text-ink">Shopping List</h2>
            <p className="mt-0.5 text-xs text-muted">
              {remainingCount} to grab · {checkedCount} checked
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
          >
            <Shield className="h-3.5 w-3.5 text-herb" aria-hidden="true" />
            <span>Privacy</span>
          </button>
        </div>

        <div
          className="progress"
          role="progressbar"
          aria-label="Shopping complete"
          aria-valuenow={
            items.length ? Math.round((100 * checkedCount) / items.length) : 0
          }
        >
          <div
            style={{
              transform: `scaleX(${checkedCount / (items.length || 1)})`,
            }}
          />
        </div>
        <div className="share mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => handleShareOrCopy(false)}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-primary px-3 text-xs font-semibold text-white shadow-xs disabled:opacity-40"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>Share List</span>
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => handleShareOrCopy(true)}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-paper px-3.5 text-xs font-semibold text-ink disabled:opacity-40"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            disabled={checkedCount === 0}
            onClick={onClearChecked}
            className="flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-surface px-3 text-xs font-semibold text-muted disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear ({checkedCount})</span>
          </button>
        </div>

        {shareStatus && (
          <p
            role="status"
            className="mt-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900"
          >
            {shareStatus} — plain text only (no profile or allergen data).
          </p>
        )}
      </section>

      {/* Optimistic Concurrency 409 Banner */}
      {conflictNotice && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {conflictNotice}
          </span>
          <button
            type="button"
            onClick={onReloadConflict}
            className="min-h-[44px] shrink-0 rounded-xl bg-amber-900 px-3 text-xs font-semibold text-white"
          >
            Reload
          </button>
        </div>
      )}

      {/* Manual Add Form */}
      <section
        aria-label="Add shopping item"
        className="rounded-3xl border border-line bg-surface p-3.5 shadow-2xs"
      >
        <form onSubmit={handleManualSubmit} className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a grocery item"
              aria-label="Shopping item name"
              className="min-h-[46px] min-w-0 flex-1 rounded-2xl border border-stone-300 bg-paper px-3.5 text-sm text-ink placeholder:text-stone-400 focus:border-herb focus:bg-surface focus:outline-none"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-espresso px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted">Qty</span>
              <div className="flex items-center rounded-xl border border-stone-200 bg-paper">
                <button
                  type="button"
                  aria-label="Decrease shopping quantity"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="flex h-11 w-11 items-center justify-center text-ink"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-bold">{qty}</span>
                <button
                  type="button"
                  aria-label="Increase shopping quantity"
                  onClick={() => setQty((q) => q + 1)}
                  className="flex h-11 w-11 items-center justify-center text-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              aria-label="Shopping item unit"
              className="min-h-[44px] rounded-xl border border-stone-200 bg-paper px-2.5 text-xs font-semibold text-ink"
            >
              {COMMON_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </form>
      </section>

      {checkedCount > 0 && !remainingCount && (
        <div className="panel center">
          <Braise outfit={outfit} mood="cheering" />
          All gathered!
        </div>
      )}
      {groups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-300 bg-surface/80 p-8 text-center">
          <p className="text-sm font-bold text-ink">
            <Braise outfit={outfit} mood="calm" />
            Your shopping list is empty
          </p>
          <p className="mt-1 text-xs text-muted">
            Add missing ingredients from any recipe in one tap, or add items
            manually above.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {groups.map(({ aisle, entries }) => (
            <section
              key={aisle}
              aria-label={`${aisle} items`}
              className="rounded-3xl border border-line bg-surface p-3.5 shadow-2xs"
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <h3 className="aisle">{aisle}</h3>
                <span className="text-xs font-semibold text-stone-500">
                  {entries.filter((e) => !e.item.checked).length} left
                </span>
              </div>

              <ul className="space-y-1.5">
                {entries.map(({ index, item }) => (
                  <li
                    key={`${item.title}-${index}`}
                    className={`flex items-center justify-between gap-2 rounded-2xl px-2 py-1.5 transition ${
                      item.checked ? "bg-stone-50" : "bg-paper"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={item.checked}
                      onClick={() => onToggleItem(index)}
                      aria-label={`${item.checked ? "Uncheck" : "Check off"} ${item.title}`}
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition ${
                          item.checked
                            ? "border-herb bg-sage text-white"
                            : "border-stone-300 bg-surface"
                        }`}
                      >
                        {item.checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`grocery text-sm font-semibold capitalize ${
                            item.checked ? "text-stone-500" : "text-ink"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="block text-xs text-muted">
                          {item.qty} {item.unit}
                        </span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.title}`}
                        onClick={() =>
                          item.qty <= 1
                            ? onRemoveItem(index)
                            : onChangeQty(index, item.qty - 1)
                        }
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-surface text-ink"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.title}`}
                        onClick={() => onChangeQty(index, item.qty + 1)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-surface text-ink"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
