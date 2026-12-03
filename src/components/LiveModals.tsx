import { Heart, MonitorUp, Video, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_GAME_TAG_LENGTH, validateClipFile } from "@/lib/options";
import { startStream, uploadClip, type StreamItem, type StreamRow } from "@/lib/queries";

export function LocalVideoPreview({ stream }: { stream: MediaStream | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [stream]);
  return <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain" />;
}

export function GoLiveModal({
  userId,
  onClose,
  onStarted,
}: {
  userId: string;
  onClose: () => void;
  onStarted: (stream: StreamRow, media: MediaStream) => void;
}) {
  const [title, setTitle] = useState("");
  const [gameTag, setGameTag] = useState("");
  const [sourceType, setSourceType] = useState<"camera" | "screen">("camera");
  const [loading, setLoading] = useState(false);

  const handleLaunch = async () => {
    setLoading(true);
    let media: MediaStream | null = null;
    try {
      media =
        sourceType === "camera"
          ? await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
          : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const streamObj = await startStream(userId, title || "Looking for teammates live", gameTag);
      toast.success("You are live!");
      onStarted(streamObj, media);
    } catch {
      media?.getTracks().forEach((track) => track.stop());
      toast.error("Couldn't access camera/screen or start stream.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-md">
      <div className="cyber-glass w-full max-w-sm rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-neon">GO LIVE</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label htmlFor="stream-title" className="mb-1 block text-xs font-semibold text-muted-foreground">Stream title</label>
            <Input id="stream-title" maxLength={120} placeholder="Night ranked grind, LF support" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="stream-game" className="mb-1 block text-xs font-semibold text-muted-foreground">Game</label>
            <Input id="stream-game" maxLength={MAX_GAME_TAG_LENGTH} placeholder="CS2, Dota 2, Valorant, Apex…" value={gameTag} onChange={(e) => setGameTag(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSourceType("camera")}
              className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition-all ${sourceType === "camera" ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
            >
              <Video className="size-5" />
              Camera
            </button>
            <button
              type="button"
              onClick={() => setSourceType("screen")}
              className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition-all ${sourceType === "screen" ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"}`}
            >
              <MonitorUp className="size-5" />
              Game screen
            </button>
          </div>
          <Button
            type="button"
            disabled={loading}
            onClick={() => void handleLaunch()}
            className="mt-2 w-full bg-neon-pink font-display font-bold uppercase tracking-wider text-neon-pink-foreground shadow-glow-pink hover:bg-neon-pink/90"
          >
            {loading ? "Connecting…" : "Start stream"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function UploadClipModal({
  userId,
  onClose,
  onUploaded,
}: {
  userId: string;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [title, setTitle] = useState("");
  const [gameTag, setGameTag] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please choose a video file.");
      return;
    }
    const invalid = validateClipFile(file);
    if (invalid === "mime") {
      toast.error("Only MP4, WebM or MOV videos are supported.");
      return;
    }
    if (invalid === "size") {
      toast.error("Video must be under 50 MB.");
      return;
    }
    if (!title.trim()) {
      toast.error("Please enter a clip title.");
      return;
    }
    setUploading(true);
    try {
      await uploadClip(userId, file, title, gameTag);
      toast.success("Clip published!");
      onUploaded();
    } catch {
      toast.error("Couldn't upload clip. Check the file size and try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-md">
      <div className="cyber-glass w-full max-w-sm rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-neon">UPLOAD CLIP</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="size-5" />
          </button>
        </div>
        <div className="space-y-3">
          <div>
            <label htmlFor="clip-title" className="mb-1 block text-xs font-semibold text-muted-foreground">Highlight title</label>
            <Input id="clip-title" maxLength={120} placeholder="1v5 clutch on Mirage!" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="clip-game" className="mb-1 block text-xs font-semibold text-muted-foreground">Game</label>
            <Input id="clip-game" maxLength={MAX_GAME_TAG_LENGTH} placeholder="CS2, Valorant, Fortnite…" value={gameTag} onChange={(e) => setGameTag(e.target.value)} />
          </div>
          <div>
            <label htmlFor="clip-file" className="mb-1 block text-xs font-semibold text-muted-foreground">Video file (MP4 / WebM / MOV, up to 50 MB)</label>
            <Input id="clip-file" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="cursor-pointer" />
          </div>
          <Button
            type="button"
            disabled={uploading}
            onClick={() => void handleUpload()}
            className="mt-2 w-full bg-primary font-display font-bold uppercase tracking-wider text-primary-foreground shadow-glow"
          >
            {uploading ? "Uploading…" : "Publish clip"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function WatchStreamModal({
  stream,
  isOwn,
  localMediaStream,
  onClose,
  onTeamUp,
}: {
  stream: StreamItem;
  isOwn: boolean;
  localMediaStream: MediaStream | null;
  onClose: () => void;
  onTeamUp: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4 backdrop-blur-md">
      <div className="cyber-glass w-full max-w-md overflow-hidden rounded-2xl">
        <div className="relative flex aspect-video flex-col items-center justify-center bg-gradient-to-br from-background via-card to-secondary p-6 text-center">
          <button type="button" aria-label="Close" onClick={onClose} className="absolute top-3 right-3 z-10 rounded-full bg-background/70 p-1.5 text-foreground hover:bg-background">
            <X className="size-5" />
          </button>
          <Badge className="animate-live-pulse absolute top-3 left-3 z-10 border-none bg-neon-pink font-display text-xs text-neon-pink-foreground">
            ● LIVE
          </Badge>
          {isOwn && localMediaStream ? (
            <div className="absolute inset-0">
              <LocalVideoPreview stream={localMediaStream} />
            </div>
          ) : (
            <>
              <p className="font-display text-sm font-bold uppercase text-primary">Room: {stream.room_name}</p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                Live room active. Connect a WebRTC media server (e.g. LiveKit) to relay multi-viewer video feeds.
              </p>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold">{stream.title}</h3>
            <p className="text-xs text-muted-foreground">
              Streamer: <span className="text-primary">{stream.author?.nickname || "TeamFinder player"}</span>
            </p>
          </div>
          {!isOwn && (
            <Button onClick={onTeamUp} className="bg-neon font-bold text-primary-foreground shadow-glow">
              <Heart className="mr-1.5 size-4 fill-current" />
              Team Up
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}