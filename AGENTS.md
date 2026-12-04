<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## TeamFinder rules
- Signed-in pages live under `src/routes/_authenticated/`; tabbed pages (with the bottom nav) under `_authenticated/_app/`, which redirects players without a profile to `/onboarding`. Why: one gate for sign-in, one for onboarding.
- Data is read and written from the browser with the Supabase client plus React Query (`src/lib/queries.ts`); access is enforced by RLS and explicit `GRANT`s on every public table. Why: every table is per-user and RLS-scoped.
- Matches are created only by the `handle_swipe` trigger and clip likes counts only by `sync_clip_likes_count`; clients never write `matches` or `clips.likes_count` directly. Why: prevents forging matches or counts.
- Contact IDs live in `profile_contacts`, readable only by the owner and matched players; never add them to `profiles`. Why: profiles are visible to every signed-in player.
- Both `avatars` and `clips` storage buckets are private with owner-only `storage.objects` SELECT policies; `getSignedMediaUrls` (`src/lib/media.functions.ts`) verifies DB linkage and issues short-lived signed URLs for onboarded players. Why: prevents arbitrary storage file enumeration while letting players view avatars and clips.
- App UI language is managed by `LanguageProvider` (`src/lib/i18n.tsx`) in `src/routes/__root.tsx`, hydrating `localStorage`/browser preference in `useEffect`. Why: avoids SSR hydration mismatches.
- Live table updates go through `useTableInserts` (`src/hooks/use-table-inserts.ts`). Why: one place owns channel naming and cleanup.
