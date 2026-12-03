import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Globe, LogOut } from "lucide-react";
import { toast } from "sonner";

import { ProfileForm } from "@/components/ProfileForm";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/head";
import { APP_LANGUAGES, useTranslation, type LanguageCode } from "@/lib/i18n";
import { myContactsQuery, myProfileQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_app/profile")({
  head: () => pageHead("Profile — TeamFinder", "Edit your player profile."),
  component: ProfilePage,
});

function ProfilePage() {
  const { userId, email } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { lang, setLang, t } = useTranslation();
  const profile = useQuery(myProfileQuery(userId));
  const contacts = useQuery(myContactsQuery(userId));

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  return (
    <main className="px-4 pt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">
            {t("profile_title_a")} <span className="text-neon">{t("profile_title_b")}</span>
          </h1>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void signOut()}>
          <LogOut /> {t("profile_sign_out")}
        </Button>
      </div>

      <div className="cyber-glass mt-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <label htmlFor="app-language" className="flex items-center gap-2 text-sm font-medium">
          <Globe className="size-4 text-primary" />
          {t("profile_app_lang")}
        </label>
        <select
          id="app-language"
          value={lang}
          onChange={(e) => setLang(e.target.value as LanguageCode)}
          className="h-9 rounded-lg border border-input bg-secondary/80 px-2.5 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {APP_LANGUAGES.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.flag} {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-5">
        {profile.data && contacts.isSuccess ? (
          <ProfileForm
            key={profile.data.updated_at}
            userId={userId}
            stepped={false}
            submitLabel={t("profile_save")}
            onSaved={() => toast.success(t("profile_saved"))}
            initial={{
              nickname: profile.data.nickname,
              avatar_url: profile.data.avatar_url,
              bio: profile.data.bio,
              languages: profile.data.languages,
              region: profile.data.region,
              timezone: profile.data.timezone,
              platform: profile.data.platform,
              mic: profile.data.mic,
              play_style: profile.data.play_style,
              games: profile.data.games,
              discord: contacts.data?.discord ?? "",
              steam: contacts.data?.steam ?? "",
              game_id: contacts.data?.game_id ?? "",
            }}
          />
        ) : (
          <div className="h-80 animate-pulse rounded-3xl border border-border bg-card/60" />
        )}
      </div>
    </main>
  );
}