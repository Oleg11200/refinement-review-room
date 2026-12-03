import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Calendar, ExternalLink, Flame, Gamepad2, Sparkles } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { pageHead } from "@/lib/head";
import { useTranslation, type TranslationKeys } from "@/lib/i18n";
import { gamingNewsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_app/news")({
  head: () => pageHead("News — TeamFinder", "Latest game releases, DLCs, patches and squad updates."),
  component: NewsPage,
});

type NewsCategory = "all" | "release" | "dlc" | "patch" | "esports";

const CATEGORY_TABS: ReadonlyArray<{ value: NewsCategory; labelKey: keyof TranslationKeys }> = [
  { value: "all", labelKey: "news_all" },
  { value: "release", labelKey: "news_release" },
  { value: "dlc", labelKey: "news_dlc" },
  { value: "patch", labelKey: "news_patch" },
  { value: "esports", labelKey: "news_esports" },
];

const CATEGORY_KEY: Record<string, keyof TranslationKeys> = {
  release: "news_release",
  dlc: "news_dlc",
  patch: "news_patch",
  esports: "news_esports",
};

function NewsPage() {
  const { lang, t } = useTranslation();
  const [selectedCategory, setSelectedCategory] = useState<NewsCategory>("all");
  const news = useQuery(gamingNewsQuery());

  const list = news.data ?? [];
  const filtered =
    selectedCategory === "all"
      ? list
      : list.filter((item) => item.category.toLowerCase() === selectedCategory);

  return (
    <main className="px-4 pt-5">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Flame className="size-5 shrink-0 text-neon-pink drop-shadow-[0_0_8px_var(--neon-pink)]" />
            <h1 className="truncate text-2xl font-bold tracking-wider text-neon">{t("news_title")}</h1>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("news_subtitle")}</p>
        </div>
        <div className="cyber-glass shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold text-primary">
          LIVE FEED
        </div>
      </header>

      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1">
        {CATEGORY_TABS.map(({ value, labelKey }) => {
          const active = selectedCategory === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => setSelectedCategory(value)}
              className={`shrink-0 rounded-full px-4 py-1.5 font-display text-xs font-semibold uppercase tracking-wider transition-all ${
                active
                  ? "bg-primary text-primary-foreground shadow-glow"
                  : "cyber-glass text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(labelKey)}
            </button>
          );
        })}
      </div>

      {news.isPending && (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-card/60" />
          ))}
        </div>
      )}

      {news.isError && (
        <div className="cyber-card rounded-2xl p-6 text-center">
          <p className="text-sm text-muted-foreground">Couldn't load news right now.</p>
          <button type="button" className="mt-3 font-semibold text-primary" onClick={() => void news.refetch()}>
            Try again
          </button>
        </div>
      )}

      {news.isSuccess && filtered.length === 0 && (
        <div className="cyber-card rounded-2xl p-8 text-center text-sm text-muted-foreground">
          No updates in this category yet.
        </div>
      )}

      <div className="space-y-4">
        {filtered.map((item) => {
          const catKey = CATEGORY_KEY[item.category.toLowerCase()];
          const catLabel = catKey ? t(catKey) : item.category;
          return (
            <article key={item.id} className="cyber-card overflow-hidden rounded-2xl">
              {item.cover_url && (
                <div className="relative h-44 w-full overflow-hidden">
                  <img
                    src={item.cover_url}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
                  <div className="absolute top-3 left-3">
                    <Badge className="border-none bg-neon-pink px-2.5 py-0.5 font-display text-[11px] font-bold uppercase text-neon-pink-foreground shadow-glow-pink">
                      <Sparkles className="mr-1 size-3" />
                      {catLabel}
                    </Badge>
                  </div>
                  <div className="absolute bottom-2.5 left-3 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Gamepad2 className="size-3.5" />
                    <span>{item.game_title}</span>
                  </div>
                </div>
              )}

              <div className="p-4">
                <h2 className="text-base font-bold leading-snug text-foreground">{item.title}</h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{item.summary}</p>

                <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-primary" />
                    {new Date(item.published_at).toLocaleDateString(lang, {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>

                  {item.source_url && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      {t("news_read_more")} <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}