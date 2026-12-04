-- Helper to check whether the signed-in user has completed onboarding (avoids RLS recursion on profiles)
CREATE OR REPLACE FUNCTION public.has_profile(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = _user_id
  )
$$;
REVOKE EXECUTE ON FUNCTION public.has_profile(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_profile(uuid) TO authenticated, service_role;

-- 1. Lock server-derived clip likes_count on INSERT
REVOKE INSERT ON public.clips FROM authenticated;
GRANT INSERT (user_id, title, game_tag, video_path) ON public.clips TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_clip_defaults()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.likes_count := 0;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.enforce_clip_defaults() FROM public, anon, authenticated;
CREATE TRIGGER clips_enforce_defaults
  BEFORE INSERT ON public.clips
  FOR EACH ROW EXECUTE FUNCTION public.enforce_clip_defaults();

DROP POLICY IF EXISTS "Players upload their own clips" ON public.clips;
CREATE POLICY "Players upload their own clips" ON public.clips
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND likes_count = 0);

-- 2. Lock server-derived stream viewers_count on INSERT and UPDATE
REVOKE INSERT, UPDATE ON public.streams FROM authenticated;
GRANT INSERT (user_id, title, game_tag, room_name, is_live) ON public.streams TO authenticated;
GRANT UPDATE (title, game_tag, is_live, ended_at) ON public.streams TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_stream_server_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.viewers_count := 1;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.viewers_count := OLD.viewers_count;
    NEW.user_id := OLD.user_id;
    NEW.room_name := OLD.room_name;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.enforce_stream_server_fields() FROM public, anon, authenticated;
CREATE TRIGGER streams_enforce_server_fields
  BEFORE INSERT OR UPDATE ON public.streams
  FOR EACH ROW EXECUTE FUNCTION public.enforce_stream_server_fields();

DROP POLICY IF EXISTS "Players start their own streams" ON public.streams;
CREATE POLICY "Players start their own streams" ON public.streams
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND viewers_count = 1);

-- 3. Replace permissive USING (true) SELECT policies with onboarded-player predicates
DROP POLICY IF EXISTS "Signed-in players can browse profiles" ON public.profiles;
CREATE POLICY "Onboarded players can browse profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_profile(auth.uid()));

DROP POLICY IF EXISTS "Signed-in players view clips" ON public.clips;
CREATE POLICY "Onboarded players view clips" ON public.clips
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_profile(auth.uid()));

DROP POLICY IF EXISTS "Signed-in players view streams" ON public.streams;
CREATE POLICY "Onboarded players view live streams" ON public.streams
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (is_live = true AND public.has_profile(auth.uid())));

DROP POLICY IF EXISTS "Signed-in players read gaming news" ON public.gaming_news;
CREATE POLICY "Onboarded players read published gaming news" ON public.gaming_news
  FOR SELECT TO authenticated
  USING (published_at <= now() AND public.has_profile(auth.uid()));

-- 4. Bind direct storage.objects SELECT policies to the file owner
DROP POLICY IF EXISTS "Signed-in players view avatars" ON storage.objects;
CREATE POLICY "Players view their own avatars" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND owner_id = (SELECT auth.uid()::text)
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS "Signed-in players view clips files" ON storage.objects;
CREATE POLICY "Players view their own clips files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'clips'
    AND owner_id = (SELECT auth.uid()::text)
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );