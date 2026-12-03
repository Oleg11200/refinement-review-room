import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { MAX_GAME_TAG_LENGTH, validateClipFile } from "@/lib/options";

export type Profile = Tables<"profiles">;
export type Contacts = Tables<"profile_contacts">;
export type Match = Tables<"matches">;
export type Message = Tables<"messages">;
export type ClipRow = Tables<"clips">;
export type StreamRow = Tables<"streams">;
export type GamingNewsItem = Tables<"gaming_news">;

export type DiscoverFilters = { game?: string; lang?: string; platform?: string; mic?: string };

export const myProfileQuery = (userId: string) =>
  queryOptions({
    queryKey: ["profile", userId],
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

export const myContactsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["contacts", userId],
    queryFn: async (): Promise<Contacts | null> => {
      const { data, error } = await supabase
        .from("profile_contacts")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

export const discoverQuery = (userId: string, filters: DiscoverFilters) =>
  queryOptions({
    queryKey: ["discover", userId, filters],
    queryFn: async (): Promise<Profile[]> => {
      const args: { _game?: string; _language?: string; _platform?: string; _mic?: string } = {};
      if (filters.game) args._game = filters.game;
      if (filters.lang) args._language = filters.lang;
      if (filters.platform) args._platform = filters.platform;
      if (filters.mic) args._mic = filters.mic;
      const { data, error } = await supabase.rpc("discover_players", args);
      if (error) throw error;
      return data ?? [];
    },
  });

export type MatchListItem = { match: Match; other: Profile | null; lastMessage: Message | null };

export const matchesQuery = (userId: string) =>
  queryOptions({
    queryKey: ["matches", userId],
    queryFn: async (): Promise<MatchListItem[]> => {
      const { data: matches, error } = await supabase
        .from("matches")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (!matches || matches.length === 0) return [];
      const otherIds = matches.map((m) => (m.user_a === userId ? m.user_b : m.user_a));
      const [profilesRes, messagesRes] = await Promise.all([
        supabase.from("profiles").select("*").in("id", otherIds),
        supabase
          .from("messages")
          .select("*")
          .in(
            "match_id",
            matches.map((m) => m.id),
          )
          .order("created_at", { ascending: false })
          .limit(300),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (messagesRes.error) throw messagesRes.error;
      const profiles = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
      const last = new Map<string, Message>();
      for (const msg of messagesRes.data ?? []) {
        if (!last.has(msg.match_id)) last.set(msg.match_id, msg);
      }
      const items = matches.map((match) => ({
        match,
        other: profiles.get(match.user_a === userId ? match.user_b : match.user_a) ?? null,
        lastMessage: last.get(match.id) ?? null,
      }));
      const activity = (i: MatchListItem) => i.lastMessage?.created_at ?? i.match.created_at;
      return items.sort((a, b) => activity(b).localeCompare(activity(a)));
    },
  });

export type ChatInfo = { match: Match; other: Profile | null; contacts: Contacts | null };

export const chatQuery = (matchId: string, userId: string) =>
  queryOptions({
    queryKey: ["chat", matchId, userId],
    queryFn: async (): Promise<ChatInfo | null> => {
      const { data: match, error } = await supabase
        .from("matches")
        .select("*")
        .eq("id", matchId)
        .maybeSingle();
      if (error) throw error;
      if (!match) return null;
      const otherId = match.user_a === userId ? match.user_b : match.user_a;
      const [profileRes, contactsRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", otherId).maybeSingle(),
        supabase.from("profile_contacts").select("*").eq("user_id", otherId).maybeSingle(),
      ]);
      if (profileRes.error) throw profileRes.error;
      if (contactsRes.error) throw contactsRes.error;
      return { match, other: profileRes.data, contacts: contactsRes.data };
    },
  });

export const messagesQuery = (matchId: string) =>
  queryOptions({
    queryKey: ["messages", matchId],
    queryFn: async (): Promise<Message[]> => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("match_id", matchId)
        .order("created_at", { ascending: true })
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

export const avatarUrlQuery = (path: string) =>
  queryOptions({
    queryKey: ["avatar-url", path],
    staleTime: 50 * 60 * 1000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.storage.from("avatars").createSignedUrl(path, 3600);
      if (error) return null;
      return data.signedUrl;
    },
  });

/** Records Team Up or Skip. Returns the match id when both players chose Team Up. */
export async function recordSwipe(
  userId: string,
  targetId: string,
  action: "team_up" | "skip",
): Promise<string | null> {
  const { error } = await supabase
    .from("swipes")
    .upsert({ swiper_id: userId, target_id: targetId, action });
  if (error) throw error;
  if (action !== "team_up") return null;
  const { data, error: matchError } = await supabase
    .from("matches")
    .select("id")
    .or(
      `and(user_a.eq.${userId},user_b.eq.${targetId}),and(user_a.eq.${targetId},user_b.eq.${userId})`,
    )
    .maybeSingle();
  if (matchError) throw matchError;
  return data?.id ?? null;
}

export type ProfileFormValues = {
  nickname: string;
  avatar_url: string | null;
  bio: string;
  languages: string[];
  region: string;
  timezone: string;
  platform: string;
  mic: string;
  play_style: string;
  games: string[];
  discord: string;
  steam: string;
  game_id: string;
};

export async function saveProfile(userId: string, v: ProfileFormValues): Promise<void> {
  const { error } = await supabase.from("profiles").upsert({
    id: userId,
    nickname: v.nickname.trim(),
    avatar_url: v.avatar_url,
    bio: v.bio.trim(),
    languages: v.languages,
    region: v.region,
    timezone: v.timezone,
    platform: v.platform,
    mic: v.mic,
    play_style: v.play_style,
    games: v.games,
  });
  if (error) throw error;
  const { error: contactError } = await supabase.from("profile_contacts").upsert({
    user_id: userId,
    discord: v.discord.trim(),
    steam: v.steam.trim(),
    game_id: v.game_id.trim(),
  });
  if (contactError) throw contactError;
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, file, { contentType: file.type, cacheControl: "3600" });
  if (error) throw error;
  return path;
}

export type ClipItem = ClipRow & {
  author: Profile | null;
  signedUrl: string | null;
  likedByMe: boolean;
};

export type StreamItem = StreamRow & {
  author: Profile | null;
};

export const clipsQuery = (userId: string) =>
  queryOptions({
    queryKey: ["clips", userId],
    staleTime: 45 * 60 * 1000,
    queryFn: async (): Promise<ClipItem[]> => {
      const { data: clips, error } = await supabase
        .from("clips")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      if (!clips || clips.length === 0) return [];

      const userIds = Array.from(new Set(clips.map((c) => c.user_id)));
      const clipIds = clips.map((c) => c.id);
      const paths = clips.map((c) => c.video_path);

      const [profilesRes, likesRes, signedRes] = await Promise.all([
        supabase.from("profiles").select("*").in("id", userIds),
        supabase.from("clip_likes").select("clip_id").eq("user_id", userId).in("clip_id", clipIds),
        supabase.storage.from("clips").createSignedUrls(paths, 3600),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (likesRes.error) throw likesRes.error;

      const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
      const likedSet = new Set((likesRes.data ?? []).map((l) => l.clip_id));
      const signedMap = new Map<string, string>();
      for (const item of signedRes.data ?? []) {
        if (item.path && item.signedUrl) signedMap.set(item.path, item.signedUrl);
      }

      return clips.map((c) => ({
        ...c,
        author: profileMap.get(c.user_id) ?? null,
        signedUrl: signedMap.get(c.video_path) ?? null,
        likedByMe: likedSet.has(c.id),
      }));
    },
  });

export async function uploadClip(
  userId: string,
  file: File,
  title: string,
  gameTag: string,
): Promise<void> {
  const invalid = validateClipFile(file);
  if (invalid === "mime") throw new Error("Unsupported video format");
  if (invalid === "size") throw new Error("Video exceeds 50 MB");

  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
  const path = `${userId}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("clips")
    .upload(path, file, { contentType: file.type, cacheControl: "3600" });
  if (uploadError) throw uploadError;

  const { error: dbError } = await supabase.from("clips").insert({
    user_id: userId,
    title: title.trim().slice(0, 120),
    game_tag: gameTag.trim().slice(0, MAX_GAME_TAG_LENGTH) || null,
    video_path: path,
  });
  if (dbError) {
    await supabase.storage.from("clips").remove([path]);
    throw dbError;
  }
}

export async function toggleClipLike(userId: string, clipId: string, currentlyLiked: boolean): Promise<void> {
  if (currentlyLiked) {
    const { error } = await supabase
      .from("clip_likes")
      .delete()
      .eq("clip_id", clipId)
      .eq("user_id", userId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("clip_likes").insert({ clip_id: clipId, user_id: userId });
    if (error) throw error;
  }
}

export async function deleteClip(clipId: string, videoPath: string): Promise<void> {
  const { error } = await supabase.from("clips").delete().eq("id", clipId);
  if (error) throw error;
  await supabase.storage.from("clips").remove([videoPath]);
}

export const activeStreamsQuery = () =>
  queryOptions({
    queryKey: ["active-streams"],
    refetchInterval: 15000,
    queryFn: async (): Promise<StreamItem[]> => {
      const { data: streams, error } = await supabase
        .from("streams")
        .select("*")
        .eq("is_live", true)
        .order("started_at", { ascending: false });
      if (error) throw error;
      if (!streams || streams.length === 0) return [];

      const userIds = Array.from(new Set(streams.map((s) => s.user_id)));
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("*")
        .in("id", userIds);
      if (profilesError) throw profilesError;
      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));

      return streams.map((s) => ({
        ...s,
        author: profileMap.get(s.user_id) ?? null,
      }));
    },
  });

export async function startStream(userId: string, title: string, gameTag: string): Promise<StreamRow> {
  await supabase
    .from("streams")
    .update({ is_live: false, ended_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("is_live", true);

  const roomName = `teamfinder_${userId.slice(0, 8)}_${Date.now()}`;
  const { data, error } = await supabase
    .from("streams")
    .insert({
      user_id: userId,
      title: title.trim().slice(0, 120) || "Live gaming stream",
      game_tag: gameTag.trim().slice(0, MAX_GAME_TAG_LENGTH) || null,
      room_name: roomName,
      is_live: true,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function stopStream(streamId: string): Promise<void> {
  const { error } = await supabase
    .from("streams")
    .update({ is_live: false, ended_at: new Date().toISOString() })
    .eq("id", streamId);
  if (error) throw error;
}

export const gamingNewsQuery = () =>
  queryOptions({
    queryKey: ["gaming-news"],
    queryFn: async (): Promise<GamingNewsItem[]> => {
      const { data, error } = await supabase
        .from("gaming_news")
        .select("*")
        .order("published_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });