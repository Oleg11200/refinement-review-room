import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Film, Gamepad2, Heart, Plus, Radio, StopCircle, Trash2, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { GoLiveModal, LocalVideoPreview, UploadClipModal, WatchStreamModal } from "@/components/LiveModals";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/head";
import { useTranslation } from "@/lib/i18n";
import {
  activeStreamsQuery,
  clipsQuery,
  deleteClip,
  recordSwipe,
  stopStream,
  toggleClipLike,
  type ClipItem,
  type StreamItem,
  type StreamRow,
} from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/_app/live")({
  head: () => pageHead("Live & Clips — TeamFinder", "Watch player streams, share highlights and squad up."),
  component: LiveAndClipsPage,
});

function LiveAndClipsPage() {
  const { userId } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const [tab, setTab] = useState<"streams" | "clips">("streams");
  const [showGoLiveModal, setShowGoLiveModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [myActiveStream, setMyActiveStream] = useState<StreamRow | null>(null);
  const [localMediaStream, setLocalMediaStream] = useState<MediaStream | null>(null);
  const [watchingStream, setWatchingStream] = useState<StreamItem | null>(null);
  const activeStreamIdRef = useRef<string | null>(null);

  const streams = useQuery(activeStreamsQuery());
  const clips = useQuery(clipsQuery(userId));

  useEffect(() => {
    activeStreamIdRef.current = myActiveStream?.id ?? null;
  }, [myActiveStream]);

  // Clean up live stream status if the streamer leaves this screen or closes the tab.
  useEffect(() => {
    const endIfActive = () => {
      if (activeStreamIdRef.current) {
        void stopStream(activeStreamIdRef.current);
        activeStreamIdRef.current = null;
      }
    };
    window.addEventListener("beforeunload", endIfActive);
    return () => {
      window.removeEventListener("beforeunload", endIfActive);
      endIfActive();
    };
  }, []);

  useEffect(() => {
    return () => localMediaStream?.getTracks().forEach((track) => track.stop());
  }, [localMediaStream]);

  const likeMutation = useMutation({
    mutationFn: (clip: ClipItem) => toggleClipLike(userId, clip.id, clip.likedByMe),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["clips", userId] }),
    onError: () => toast.error("Couldn't update like."),
  });

  const deleteMutation = useMutation({
    mutationFn: (clip: ClipItem) => deleteClip(clip.id, clip.video_path),
    onSuccess: () => {
      toast.success("Clip deleted");
      void queryClient.invalidateQueries({ queryKey: ["clips", userId] });
    },
    onError: () => toast.error("Couldn't delete clip."),
  });

  const handleTeamUp = async (targetUserId: string, nickname?: string) => {
    if (targetUserId === userId) {
      toast.info("That's your own profile.");
      return;
    }
    try {
      const matchId = await recordSwipe(userId, targetUserId, "team_up");
      if (matchId) {
        toast.success(`Squad formed with ${nickname || "player"}! Opening chat…`);
        await navigate({ to: "/chat/$matchId", params: { matchId } });
      } else {
        toast.success(`Team Up sent to ${nickname || "player"}!`);
      }
    } catch {
      toast.error("Couldn't send Team Up.");
    }
  };

  const handleStopStream = async () => {
    if (localMediaStream) {
      localMediaStream.getTracks().forEach((track) => track.stop());
      setLocalMediaStream(null);
    }
    if (myActiveStream) {
      const id = myActiveStream.id;
      activeStreamIdRef.current = null;
      try {
        await stopStream(id);
        toast.success("Stream ended");
      } catch {
        toast.error("Couldn't stop stream cleanly.");
      }
      setMyActiveStream(null);
      void queryClient.invalidateQueries({ queryKey: ["active-streams"] });
    }
  };

  return (
    <main className="px-4 pt-5">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-wider text-neon">{t("live_title")}</h1>
          <p className="text-xs text-muted-foreground">{t("live_subtitle")}</p>
        </div>
        <div className="shrink-0">
          {tab === "streams" ? (
            <Button size="sm" onClick={() => setShowGoLiveModal(true)} className="bg-neon-pink text-neon-pink-foreground shadow-glow-pink hover:bg-neon-pink/90">
              <Radio className="mr-1.5 size-4 animate-pulse" />
              {t("live_go_live")}
            </Button>
          ) : (
            <Button size="sm" onClick={() => setShowUploadModal(true)} className="bg-primary text-primary-foreground shadow-glow">
              <Plus className="mr-1 size-4" />
              {t("live_upload_clip")}
            </Button>
          )}
        </div>
      </header>

      <div className="cyber-glass mb-5 grid grid-cols-2 rounded-xl p-1">
        <button
          type="button"
          onClick={() => setTab("streams")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 font-display text-xs font-bold uppercase tracking-wider transition-all ${tab === "streams" ? "bg-neon-pink text-neon-pink-foreground shadow-glow-pink" : "text-muted-foreground hover:text-foreground"}`}
        >
          <Radio className="size-4" />
          {t("live_tab_streams")}
          {streams.data && streams.data.length > 0 && (
            <span className="rounded-full bg-background/30 px-1.5 py-0.5 text-[10px]">{streams.data.length}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("clips")}
          className={`flex items-center justify-center gap-2 rounded-lg py-2 font-display text-xs font-bold uppercase tracking-wider transition-all ${tab === "clips" ? "bg-primary text-primary-foreground shadow-glow" : "text-muted-foreground hover:text-foreground"}`}
        >
          <Film className="size-4" />
          {t("live_tab_clips")}
        </button>
      </div>

      {myActiveStream && (
        <div className="cyber-card mb-6 overflow-hidden rounded-2xl border-neon-pink/60">
          <div className="relative aspect-video bg-background">
            <LocalVideoPreview stream={localMediaStream} />
            <div className="absolute top-3 left-3 flex items-center gap-2">
              <Badge className="animate-live-pulse border-none bg-neon-pink font-display text-xs font-bold text-neon-pink-foreground">
                ● LIVE
              </Badge>
              {myActiveStream.game_tag && (
                <Badge variant="secondary" className="cyber-glass text-xs">{myActiveStream.game_tag}</Badge>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 p-3.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{myActiveStream.title}</p>
              <p className="truncate text-xs text-muted-foreground">Room: {myActiveStream.room_name}</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => void handleStopStream()}>
              <StopCircle className="mr-1.5 size-4" />
              Stop
            </Button>
          </div>
        </div>
      )}

      {tab === "streams" && (
        <div className="space-y-4">
          {streams.isPending ? (
            <div className="h-52 animate-pulse rounded-2xl bg-card/60" />
          ) : streams.data && streams.data.length > 0 ? (
            streams.data.map((item) => (
              <article key={item.id} onClick={() => setWatchingStream(item)} className="cyber-card group cursor-pointer overflow-hidden rounded-2xl">
                <div className="relative flex aspect-video items-center justify-center bg-gradient-to-br from-secondary via-background to-accent">
                  <div className="flex flex-col items-center gap-2 text-center">
                    <div className="flex size-14 items-center justify-center rounded-full bg-neon-pink/20 text-neon-pink ring-2 ring-neon-pink/50 transition-transform group-hover:scale-110">
                      <Radio className="size-7 animate-pulse" />
                    </div>
                    <span className="font-display text-xs uppercase tracking-widest text-primary">Tap to open room</span>
                  </div>
                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <Badge className="animate-live-pulse border-none bg-neon-pink font-display text-[11px] font-bold text-neon-pink-foreground">LIVE</Badge>
                    <span className="cyber-glass flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
                      <Users className="size-3 text-primary" />
                      {item.viewers_count || 1}
                    </span>
                  </div>
                  {item.game_tag && (
                    <Badge className="cyber-glass absolute bottom-3 left-3 border-primary/30 text-xs text-primary">
                      <Gamepad2 className="mr-1 size-3" />
                      {item.game_tag}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-foreground">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Streamer: <span className="font-semibold text-primary">{item.author?.nickname || "TeamFinder player"}</span>
                    </p>
                  </div>
                  {item.user_id !== userId && (
                    <Button
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTeamUp(item.user_id, item.author?.nickname);
                      }}
                      className="shrink-0 bg-neon text-xs font-bold text-primary-foreground shadow-glow"
                    >
                      <Users className="mr-1 size-3.5" />
                      {t("live_team_up")}
                    </Button>
                  )}
                </div>
              </article>
            ))
          ) : (
            <div className="cyber-card rounded-2xl p-8 text-center">
              <Radio className="mx-auto mb-3 size-10 text-muted-foreground" />
              <p className="font-display text-sm font-bold">{t("live_empty_streams")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("live_empty_streams_hint")}</p>
            </div>
          )}
        </div>
      )}

      {tab === "clips" && (
        <div className="space-y-4">
          {clips.isPending ? (
            <div className="h-52 animate-pulse rounded-2xl bg-card/60" />
          ) : clips.data && clips.data.length > 0 ? (
            clips.data.map((clip) => (
              <article key={clip.id} className="cyber-card overflow-hidden rounded-2xl">
                <div className="relative aspect-video bg-background">
                  {clip.signedUrl ? (
                    <video src={clip.signedUrl} controls playsInline className="h-full w-full object-contain" preload="metadata" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Video unavailable</div>
                  )}
                  {clip.game_tag && (
                    <Badge className="cyber-glass absolute top-3 left-3 border-primary/30 text-xs text-primary">
                      <Gamepad2 className="mr-1 size-3" />
                      {clip.game_tag}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold">{clip.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      By {clip.author?.nickname || "TeamFinder player"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      aria-label={clip.likedByMe ? "Unlike clip" : "Like clip"}
                      aria-pressed={clip.likedByMe}
                      disabled={likeMutation.isPending}
                      onClick={() => likeMutation.mutate(clip)}
                      className="inline-flex items-center gap-1 rounded-full border border-neon-pink/40 bg-neon-pink/10 px-2.5 py-1 text-xs font-semibold text-neon-pink transition-colors hover:bg-neon-pink/20"
                    >
                      <Heart className={`size-3.5 ${clip.likedByMe ? "fill-current" : ""}`} />
                      {clip.likes_count}
                    </button>
                    {clip.user_id === userId ? (
                      <button
                        type="button"
                        aria-label="Delete clip"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(clip)}
                        className="rounded-full p-1.5 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : (
                      <Button size="sm" onClick={() => void handleTeamUp(clip.user_id, clip.author?.nickname)} className="bg-neon text-xs font-bold text-primary-foreground shadow-glow">
                        {t("live_team_up")}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))
          ) : (
            <div className="cyber-card rounded-2xl p-8 text-center">
              <Film className="mx-auto mb-3 size-10 text-muted-foreground" />
              <p className="font-display text-sm font-bold">{t("live_empty_clips")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("live_empty_clips_hint")}</p>
            </div>
          )}
        </div>
      )}

      {showGoLiveModal && (
        <GoLiveModal
          userId={userId}
          onClose={() => setShowGoLiveModal(false)}
          onStarted={(stream, media) => {
            setMyActiveStream(stream);
            setLocalMediaStream(media);
            setShowGoLiveModal(false);
            void queryClient.invalidateQueries({ queryKey: ["active-streams"] });
          }}
        />
      )}
      {showUploadModal && (
        <UploadClipModal
          userId={userId}
          onClose={() => setShowUploadModal(false)}
          onUploaded={() => {
            setShowUploadModal(false);
            void queryClient.invalidateQueries({ queryKey: ["clips", userId] });
          }}
        />
      )}
      {watchingStream && (
        <WatchStreamModal
          stream={watchingStream}
          isOwn={watchingStream.user_id === userId}
          localMediaStream={watchingStream.user_id === userId ? localMediaStream : null}
          onClose={() => setWatchingStream(null)}
          onTeamUp={() => void handleTeamUp(watchingStream.user_id, watchingStream.author?.nickname)}
        />
      )}
    </main>
  );
}