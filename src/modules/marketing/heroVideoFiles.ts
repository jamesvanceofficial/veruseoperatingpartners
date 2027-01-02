// Server-only. The entry video for the top of Home (Stage 74). It shows from the first deploy that has both files in
// public/videos/hero; until then the hero stays as it is. entry.jpg is the still shown before it plays.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { HeroVideoFiles } from "./HeroVideo";

export function heroVideoFiles(root = join(/* turbopackIgnore: true */ process.cwd(), "public")): HeroVideoFiles | null {
  const has = (name: string) => existsSync(join(root, "videos", "hero", name));
  return has("entry.mp4") && has("entry.webm") ? { mp4: "/videos/hero/entry.mp4", webm: "/videos/hero/entry.webm", ...(has("entry.jpg") ? { poster: "/videos/hero/entry.jpg" } : {}) } : null;
}
