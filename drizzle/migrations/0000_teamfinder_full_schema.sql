-- updated_at helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  nickname text NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 24),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 500),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 200),
  languages text[] NOT NULL DEFAULT '{}' CHECK (cardinality(languages) <= 10),
  region text NOT NULL DEFAULT '' CHECK (char_length(region) <= 40),
  timezone text NOT NULL DEFAULT '' CHECK (char_length(timezone) <= 60),
  platform text NOT NULL DEFAULT 'pc' CHECK (platform IN ('pc','mobile','console','crossplay')),
  mic text NOT NULL DEFAULT 'mic_on' CHECK (mic IN ('mic_on','no_mic')),
  play_style text NOT NULL DEFAULT 'casual' CHECK (play_style IN ('competitive','casual','fun')),
  games text[] NOT NULL DEFAULT '{}' CHECK (cardinality(games) <= 20),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profiles_platform_idx ON public.profiles (platform);
CREATE INDEX profiles_mic_idx ON public.profiles (mic);
CREATE INDEX profiles_languages_idx ON public.profiles USING gin (languages);
CREATE INDEX profiles_created_idx ON public.profiles (created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in players can browse profiles" ON public.profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Players create their own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid() AND is_demo = false);
CREATE POLICY "Players edit their own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid() AND is_demo = false);
CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- SWIPES
CREATE TABLE public.swipes (
  swiper_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('team_up','skip')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (swiper_id, target_id),
  CHECK (swiper_id <> target_id)
);
CREATE INDEX swipes_target_idx ON public.swipes (target_id);
GRANT SELECT, INSERT, UPDATE ON public.swipes TO authenticated;
GRANT ALL ON public.swipes TO service_role;
ALTER TABLE public.swipes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players see their own choices" ON public.swipes
  FOR SELECT TO authenticated USING (swiper_id = auth.uid());
CREATE POLICY "Players record their own choices" ON public.swipes
  FOR INSERT TO authenticated WITH CHECK (swiper_id = auth.uid());
CREATE POLICY "Players change their own choices" ON public.swipes
  FOR UPDATE TO authenticated USING (swiper_id = auth.uid()) WITH CHECK (swiper_id = auth.uid());

-- MATCHES
CREATE TABLE public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX matches_user_b_idx ON public.matches (user_b);
GRANT SELECT ON public.matches TO authenticated;
GRANT ALL ON public.matches TO service_role;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players see their own squads" ON public.matches
  FOR SELECT TO authenticated USING (auth.uid() IN (user_a, user_b));

-- Create a match when both players chose Team Up (sample players team up back automatically)
CREATE OR REPLACE FUNCTION public.handle_swipe()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  mutual boolean;
BEGIN
  IF NEW.action <> 'team_up' THEN
    RETURN NEW;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.swipes s
    WHERE s.swiper_id = NEW.target_id AND s.target_id = NEW.swiper_id AND s.action = 'team_up'
  ) OR EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = NEW.target_id AND p.is_demo
  ) INTO mutual;
  IF mutual THEN
    INSERT INTO public.matches (user_a, user_b)
    VALUES (LEAST(NEW.swiper_id, NEW.target_id), GREATEST(NEW.swiper_id, NEW.target_id))
    ON CONFLICT (user_a, user_b) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_swipe() FROM public, anon, authenticated;
CREATE TRIGGER swipes_handle_match AFTER INSERT OR UPDATE ON public.swipes
  FOR EACH ROW EXECUTE FUNCTION public.handle_swipe();

-- CONTACT IDS (visible to owner and matched players only)
CREATE TABLE public.profile_contacts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  discord text NOT NULL DEFAULT '' CHECK (char_length(discord) <= 60),
  steam text NOT NULL DEFAULT '' CHECK (char_length(steam) <= 60),
  game_id text NOT NULL DEFAULT '' CHECK (char_length(game_id) <= 60),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profile_contacts TO authenticated;
GRANT ALL ON public.profile_contacts TO service_role;
ALTER TABLE public.profile_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner and matched players see contact IDs" ON public.profile_contacts
  FOR SELECT TO authenticated USING (
    user_id = auth.uid() OR EXISTS (
      SELECT 1 FROM public.matches m
      WHERE (m.user_a = auth.uid() AND m.user_b = profile_contacts.user_id)
         OR (m.user_b = auth.uid() AND m.user_a = profile_contacts.user_id)
    )
  );
CREATE POLICY "Players add their own contact IDs" ON public.profile_contacts
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Players edit their own contact IDs" ON public.profile_contacts
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER profile_contacts_set_updated_at BEFORE UPDATE ON public.profile_contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- MESSAGES
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_match_created_idx ON public.messages (match_id, created_at);
CREATE INDEX messages_sender_idx ON public.messages (sender_id);
GRANT SELECT, INSERT ON public.messages TO authenticated;
GRANT ALL ON public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Matched players read their chat" ON public.messages
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.matches m WHERE m.id = messages.match_id AND auth.uid() IN (m.user_a, m.user_b))
  );
CREATE POLICY "Matched players send messages" ON public.messages
  FOR INSERT TO authenticated WITH CHECK (
    sender_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.matches m WHERE m.id = messages.match_id AND auth.uid() IN (m.user_a, m.user_b))
  );

-- CLIPS
CREATE TABLE public.clips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  game_tag text CHECK (game_tag IS NULL OR char_length(game_tag) <= 40),
  video_path text NOT NULL CHECK (char_length(video_path) BETWEEN 1 AND 500),
  likes_count integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clips_created_idx ON public.clips (created_at DESC);
CREATE INDEX clips_user_idx ON public.clips (user_id);
GRANT SELECT, INSERT, DELETE ON public.clips TO authenticated;
GRANT ALL ON public.clips TO service_role;
ALTER TABLE public.clips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in players view clips" ON public.clips
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Players upload their own clips" ON public.clips
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Players delete their own clips" ON public.clips
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- CLIP LIKES
CREATE TABLE public.clip_likes (
  clip_id uuid NOT NULL REFERENCES public.clips(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clip_id, user_id)
);
CREATE INDEX clip_likes_user_idx ON public.clip_likes (user_id);
GRANT SELECT, INSERT, DELETE ON public.clip_likes TO authenticated;
GRANT ALL ON public.clip_likes TO service_role;
ALTER TABLE public.clip_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Players view their own clip likes" ON public.clip_likes
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Players like clips" ON public.clip_likes
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Players unlike clips" ON public.clip_likes
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.sync_clip_likes_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.clips SET likes_count = likes_count + 1 WHERE id = NEW.clip_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.clips SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.clip_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_clip_likes_count() FROM public, anon, authenticated;
CREATE TRIGGER clip_likes_sync_count AFTER INSERT OR DELETE ON public.clip_likes
  FOR EACH ROW EXECUTE FUNCTION public.sync_clip_likes_count();

-- STREAMS
CREATE TABLE public.streams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  game_tag text CHECK (game_tag IS NULL OR char_length(game_tag) <= 40),
  room_name text NOT NULL UNIQUE CHECK (char_length(room_name) BETWEEN 1 AND 120),
  is_live boolean NOT NULL DEFAULT true,
  viewers_count integer NOT NULL DEFAULT 1 CHECK (viewers_count >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX streams_live_started_idx ON public.streams (is_live, started_at DESC);
CREATE INDEX streams_user_idx ON public.streams (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.streams TO authenticated;
GRANT ALL ON public.streams TO service_role;
ALTER TABLE public.streams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in players view streams" ON public.streams
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Players start their own streams" ON public.streams
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Players update their own streams" ON public.streams
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Players delete their own streams" ON public.streams
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- GAMING NEWS
CREATE TABLE public.gaming_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 1000),
  category text NOT NULL DEFAULT 'release' CHECK (category IN ('release','dlc','patch','esports')),
  game_title text NOT NULL CHECK (char_length(btrim(game_title)) BETWEEN 1 AND 120),
  cover_url text CHECK (cover_url IS NULL OR char_length(cover_url) <= 500),
  source_url text CHECK (source_url IS NULL OR char_length(source_url) <= 500),
  published_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gaming_news_published_idx ON public.gaming_news (published_at DESC);
GRANT SELECT ON public.gaming_news TO authenticated;
GRANT ALL ON public.gaming_news TO service_role;
ALTER TABLE public.gaming_news ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in players read gaming news" ON public.gaming_news
  FOR SELECT TO authenticated USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.matches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.streams;

-- DISCOVERY: players I have not chosen on yet, with optional filters
CREATE OR REPLACE FUNCTION public.discover_players(
  _game text DEFAULT NULL,
  _language text DEFAULT NULL,
  _platform text DEFAULT NULL,
  _mic text DEFAULT NULL
)
RETURNS SETOF public.profiles
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT p.* FROM public.profiles p
  WHERE p.id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.swipes s WHERE s.swiper_id = auth.uid() AND s.target_id = p.id)
    AND (_language IS NULL OR _language = '' OR p.languages @> ARRAY[_language])
    AND (_platform IS NULL OR _platform = '' OR p.platform = _platform)
    AND (_mic IS NULL OR _mic = '' OR p.mic = _mic)
    AND (_game IS NULL OR btrim(_game) = '' OR EXISTS (
      SELECT 1 FROM unnest(p.games) g WHERE position(lower(btrim(_game)) IN lower(g)) > 0
    ))
  ORDER BY p.is_demo, p.updated_at DESC
  LIMIT 50
$$;
REVOKE EXECUTE ON FUNCTION public.discover_players(text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.discover_players(text, text, text, text) TO authenticated, service_role;

-- STORAGE POLICIES (private buckets: avatars & clips)
CREATE POLICY "Signed-in players view avatars" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'avatars');
CREATE POLICY "Players upload their own avatar" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Players replace their own avatar" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Players delete their own avatar" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Signed-in players view clips files" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'clips');
CREATE POLICY "Players upload their own clips" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'clips' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Players replace their own clips" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'clips' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'clips' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Players delete their own clips" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'clips' AND (storage.foldername(name))[1] = auth.uid()::text);

-- SAMPLE PLAYERS so the feed is not empty at launch
INSERT INTO public.profiles (id, nickname, bio, languages, region, timezone, platform, mic, play_style, games, is_demo) VALUES
  ('00000000-0000-4000-8000-000000000001', 'NovaStrike', 'Ranked grinder, IGL when needed. Evenings CET.', ARRAY['English','German'], 'Europe', 'Europe/Berlin', 'pc', 'mic_on', 'competitive', ARRAY['Valorant','Counter-Strike 2','Apex Legends'], true),
  ('00000000-0000-4000-8000-000000000002', 'PixelMochi', 'Cozy co-op nights, zero tilt.', ARRAY['English','Japanese'], 'Asia', 'Asia/Tokyo', 'console', 'no_mic', 'casual', ARRAY['Minecraft','Stardew Valley','Fortnite'], true),
  ('00000000-0000-4000-8000-000000000003', 'RiftWalker', 'Jungle main looking for a duo.', ARRAY['English','Spanish'], 'South America', 'America/Sao_Paulo', 'pc', 'mic_on', 'competitive', ARRAY['League of Legends','Dota 2'], true),
  ('00000000-0000-4000-8000-000000000004', 'TapTapTara', 'Mobile squads on lunch breaks.', ARRAY['English','Hindi'], 'Asia', 'Asia/Kolkata', 'mobile', 'mic_on', 'fun', ARRAY['PUBG Mobile','Mobile Legends','Brawl Stars'], true),
  ('00000000-0000-4000-8000-000000000005', 'GhostOfKyiv', 'Tactical shooters and extraction runs.', ARRAY['Ukrainian','English','Polish'], 'Europe', 'Europe/Kyiv', 'pc', 'mic_on', 'competitive', ARRAY['Escape from Tarkov','Rainbow Six Siege','Counter-Strike 2'], true),
  ('00000000-0000-4000-8000-000000000006', 'LootGoblin', 'Here for memes and loot.', ARRAY['English','French'], 'North America', 'America/Toronto', 'crossplay', 'no_mic', 'fun', ARRAY['Fortnite','Rocket League','Among Us'], true),
  ('00000000-0000-4000-8000-000000000007', 'AquaVex', 'Support main, shot-calls politely.', ARRAY['English','Korean'], 'Asia', 'Asia/Seoul', 'pc', 'mic_on', 'casual', ARRAY['Overwatch 2','Valorant','Genshin Impact'], true),
  ('00000000-0000-4000-8000-000000000008', 'SandstormSam', 'Weekend raids, chill vibes.', ARRAY['English','Arabic'], 'Middle East', 'Asia/Dubai', 'console', 'mic_on', 'casual', ARRAY['Call of Duty: Warzone','EA Sports FC','Destiny 2'], true);

INSERT INTO public.profile_contacts (user_id, discord, steam, game_id) VALUES
  ('00000000-0000-4000-8000-000000000001', 'novastrike', 'NovaStrike', 'Nova#EUW1'),
  ('00000000-0000-4000-8000-000000000002', 'pixelmochi', '', 'Mochi-7731'),
  ('00000000-0000-4000-8000-000000000003', 'riftwalker', '', 'RiftWalker#BR1'),
  ('00000000-0000-4000-8000-000000000004', 'taptaptara', '', '5123998771'),
  ('00000000-0000-4000-8000-000000000005', 'ghostofkyiv', 'GhostOfKyiv', ''),
  ('00000000-0000-4000-8000-000000000006', 'lootgoblin', '', 'LootGoblin_NA'),
  ('00000000-0000-4000-8000-000000000007', 'aquavex', 'AquaVex', 'Aqua#KR1'),
  ('00000000-0000-4000-8000-000000000008', 'sandstormsam', '', 'SandstormSam');

-- SAMPLE GAMING NEWS
INSERT INTO public.gaming_news (title, summary, category, game_title, cover_url, source_url, published_at) VALUES
  (
    'Крупное сюжетное DLC: Новая зона и кооперативные рейды',
    'Разработчики представили расширение с новой сюжетной веткой на 15 часов, кибер-имплантами и режимом для отряда из 3 игроков.',
    'dlc',
    'Cyberpunk 2077: Phantom Expansion',
    '/images/news-dlc.jpg',
    NULL,
    now()
  ),
  (
    'Релиз нового тактического шутера с кроссплеем',
    'Открыты рейтинговые серверы первого сезона. Идеальный повод собрать постоянный сквад и протестировать новые карты.',
    'release',
    'Neon Vanguard',
    '/images/news-release.jpg',
    NULL,
    now() - interval '1 day'
  ),
  (
    'Патч 4.2: Ребаланс классов и голосовой чат в лобби',
    'Обновление ускоряет подбор тиммейтов, добавляет новые облики и улучшает стабильность соединения в рейтинговых матчах.',
    'patch',
    'Apex / Valorant / CS2',
    '/images/news-patch.jpg',
    NULL,
    now() - interval '2 days'
  );