import { describe, expect, it } from "vitest";

import {
  addGameTag,
  MAX_CLIP_SIZE_BYTES,
  MAX_GAMES,
  removeGameTag,
  validateClipFile,
} from "@/lib/options";

describe("game selector tags", () => {
  it("accepts any custom game name, cleaned up", () => {
    expect(addGameTag([], "  My   Indie  Game ")).toEqual(["My Indie Game"]);
  });

  it("uses the popular game's spelling when the typed name matches one", () => {
    expect(addGameTag([], "fortnite")).toEqual(["Fortnite"]);
  });

  it("does not add the same game twice, whatever the capitalisation", () => {
    expect(addGameTag(["Valorant"], " valorant ")).toEqual(["Valorant"]);
  });

  it("ignores empty input", () => {
    expect(addGameTag(["Valorant"], "   ")).toEqual(["Valorant"]);
  });

  it("stops at the maximum number of games", () => {
    const full = Array.from({ length: MAX_GAMES }, (_, i) => `Game ${i}`);
    expect(addGameTag(full, "One More")).toHaveLength(MAX_GAMES);
  });

  it("removes a tag", () => {
    expect(removeGameTag(["Valorant", "Dota 2"], "valorant")).toEqual(["Dota 2"]);
  });
});

describe("clip upload validation", () => {
  it("accepts valid MP4 videos under 50 MB", () => {
    const file = new File(["ok"], "clutch.mp4", { type: "video/mp4" });
    expect(validateClipFile(file)).toBeNull();
  });

  it("rejects unsupported MIME types", () => {
    const file = new File(["bad"], "doc.pdf", { type: "application/pdf" });
    expect(validateClipFile(file)).toBe("mime");
  });

  it("rejects files over 50 MB", () => {
    const file = new File(["x"], "huge.mp4", { type: "video/mp4" });
    Object.defineProperty(file, "size", { value: MAX_CLIP_SIZE_BYTES + 1 });
    expect(validateClipFile(file)).toBe("size");
  });
});