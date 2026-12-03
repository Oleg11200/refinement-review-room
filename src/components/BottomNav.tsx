import { Link } from "@tanstack/react-router";
import { Compass, Flame, MessagesSquare, Radio, UserRound } from "lucide-react";

import { useTranslation, type TranslationKeys } from "@/lib/i18n";

const TABS: ReadonlyArray<{
  to: "/discover" | "/live" | "/news" | "/matches" | "/profile";
  labelKey: keyof TranslationKeys;
  icon: typeof Compass;
  isLiveTab?: boolean;
}> = [
  { to: "/discover", labelKey: "nav_discover", icon: Compass },
  { to: "/live", labelKey: "nav_live", icon: Radio, isLiveTab: true },
  { to: "/news", labelKey: "nav_news", icon: Flame },
  { to: "/matches", labelKey: "nav_matches", icon: MessagesSquare },
  { to: "/profile", labelKey: "nav_profile", icon: UserRound },
];

export function BottomNav() {
  const { t } = useTranslation();

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 cyber-glass border-t border-primary/25 pb-safe"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5 items-center px-1">
        {TABS.map(({ to, labelKey, icon: Icon, isLiveTab }) => (
          <li key={to}>
            <Link
              to={to}
              className="group relative flex flex-col items-center gap-1 pt-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground transition-all hover:text-foreground"
              activeProps={{
                className: "!text-primary [&_svg]:drop-shadow-[0_0_10px_var(--primary)]",
              }}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`size-5 transition-transform duration-200 group-hover:scale-110 ${
                    isLiveTab ? "text-neon-pink" : ""
                  }`}
                />
                {isLiveTab && (
                  <span className="absolute -top-0.5 -right-1 flex size-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-neon-pink opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-neon-pink" />
                  </span>
                )}
              </div>
              <span className="truncate font-display uppercase tracking-wider">{t(labelKey)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}