import {
  BookHeart,
  Refrigerator,
  ShoppingBasket,
  Sparkles,
} from "lucide-react";

export type AppTab = "pantry" | "picks" | "passport" | "list";

interface BottomNavProps {
  activeTab: AppTab;
  pantryCount: number;
  remainingListCount: number;
  onSelectTab: (tab: AppTab) => void;
}

export function BottomNav({
  activeTab,
  pantryCount,
  remainingListCount,
  onSelectTab,
}: BottomNavProps) {
  const items: Array<{
    id: AppTab;
    label: string;
    icon: typeof Refrigerator;
    badge?: number;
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
    },
    {
      id: "list",
      label: "Shop",
      icon: ShoppingBasket,
      badge: remainingListCount > 0 ? remainingListCount : undefined,
    },
    { id: "passport", label: "Passport", icon: BookHeart },
  ];

  return (
    <nav aria-label="Primary navigation" className="dock">
      <div className="relative grid grid-cols-4">
        <span
          className="slider"
          style={{
            transform: `translateX(${items.findIndex((item) => item.id === activeTab) * 100}%)`,
          }}
        />
        {items.map(({ id, label, icon: Icon, badge }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              aria-label={label}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-xs font-bold transition ${
                active
                  ? "text-brand"
                  : "text-muted hover:bg-stone-50 hover:text-ink"
              }`}
            >
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {typeof badge === "number" ? (
                  <span
                    className={`absolute -right-3 -top-1.5 min-w-[18px] rounded-full px-1 text-center text-[10px] font-bold leading-4 ${
                      active ? "bg-sage text-white" : "bg-stone-200 text-ink"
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
