import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const signedMediaInputSchema = z.object({
  bucket: z.enum(["avatars", "clips"]),
  paths: z.array(z.string().min(1).max(500)).min(1).max(50),
});

/**
 * Issues short-lived signed URLs for private avatar/clip files only after verifying
 * the caller is authenticated and every requested path is either owned by the caller
 * or actively referenced by a visible profile/clip row.
 */
export const getSignedMediaUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(signedMediaInputSchema)
  .handler(async ({ data, context }): Promise<{ urls: Record<string, string> }> => {
    const uniquePaths = Array.from(new Set(data.paths));
    const ownPrefix = `${context.userId}/`;
    const ownPaths: string[] = [];
    const otherPaths: string[] = [];

    for (const path of uniquePaths) {
      if (path.includes("..")) continue;
      if (path.startsWith(ownPrefix)) ownPaths.push(path);
      else otherPaths.push(path);
    }

    const allowed = new Set<string>(ownPaths);

    if (otherPaths.length > 0) {
      const { data: myProfile } = await context.supabase
        .from("profiles")
        .select("id")
        .eq("id", context.userId)
        .maybeSingle();

      if (myProfile) {
        if (data.bucket === "avatars") {
          const { data: rows } = await context.supabase
            .from("profiles")
            .select("avatar_url")
            .in("avatar_url", otherPaths);
          for (const row of rows ?? []) {
            if (row.avatar_url) allowed.add(row.avatar_url);
          }
        } else {
          const { data: rows } = await context.supabase
            .from("clips")
            .select("video_path")
            .in("video_path", otherPaths);
          for (const row of rows ?? []) {
            if (row.video_path) allowed.add(row.video_path);
          }
        }
      }
    }

    const verifiedPaths = Array.from(allowed);
    if (verifiedPaths.length === 0) return { urls: {} };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from(data.bucket)
      .createSignedUrls(verifiedPaths, 3600);

    if (error) throw new Error("Failed to sign media URLs");

    const serverBase = process.env["SUPABASE_URL"]?.replace(/\/+$/, "");
    const publicBase = import.meta.env["VITE_SUPABASE_URL"]?.replace(/\/+$/, "");
    const urls: Record<string, string> = {};

    for (const item of signed ?? []) {
      if (!item.path || !item.signedUrl) continue;
      let url = item.signedUrl;
      if (serverBase && publicBase && serverBase !== publicBase && url.startsWith(`${serverBase}/`)) {
        url = publicBase + url.slice(serverBase.length);
      }
      urls[item.path] = url;
    }

    return { urls };
  });