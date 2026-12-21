import {
  ChefHat,
  Refrigerator,
  ShoppingBasket,
  Sparkles,
} from "lucide-react";

export type AppTab = "pantry" | "picks" | "cook" | "list";

interface BottomNavProps {
  activeTab: AppTab;
  pantryCount: number;
  remainingListCount: number;
  hasActiveRecipe: boolean;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({
  activeTab,
  pantryCount,
  remainingListCount,
  hasActiveRecipe,
  onSelectTab,
}: BottomNavProps) {
  const items: Array<{
    id: AppTab;
    label: string;
    icon: typeof Refrigerator;
    badge?: number | "dot";
  }> = [
    {
      id: "pantry",
      label: "Pantry",
      icon: Refrigerator,
      badge: pantryCount > 0 ? pantryCount : undefined,
    },
    {
      id: "picks",
      label: "Tonight",
      icon: Sparkles,
      badge: 3,
    },
    {
      id: "cook",
      label: "Cook",
      icon: ChefHat,
      badge: hasActiveRecipe ? "dot" : undefined,
    },
    {
      id: "list",
      label: "List",
      icon: ShoppingBasket,
      badge: remainingListCount > 0 ? remainingListCount : undefined,
    },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom sticky bottom-0 z-30 border-t border-[#EAE4DC] bg-white/95 px-2 pt-1.5 backdrop-blur-md"
    >
      <div className="grid grid-cols-4 gap-1">
        {items.map(({ id, label, icon: Icon, badge }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-bold transition ${
                active
                  ? "bg-emerald-50 text-[#1B6B4A]"
                  : "text-[#57534E] hover:bg-stone-50 hover:text-[#1C1917]"
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {badge === "dot" ? (
                  <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-[#C2410C]" />
                ) : typeof badge === "number" ? (
                  <span
                    className={`absolute -right-3 -top-1.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-4 ${
                      active
                        ? "bg-[#1B6B4A] text-white"
                        : "bg-stone-200 text-[#1C1917]"
                    }`}
                  >
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
