// Stage 73. Run by deploy.sh on the server:
//   space    before a build: stops it when too little disk is free, and says what uses it
//   clean    after the live check passed: removes what COMPASS's own builds left behind
//   measure  saves what uses the most disk, for the Dashboard
// It removes only what carries COMPASS's own mark (see the Dockerfile), one item at a time by its ID.
// There is no server-wide prune in here and there must never be one.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

export const GB = 1024 ** 3;
export const NEEDED_GB = 8;
export const REPO = "verus-os-verus-os";
export const LABEL = "com.verus-os.project=verus-os";

/** `docker buildx du --verbose`, as records. */
export function parseCache(text) {
  return text.split(/\n\s*\n/).flatMap((block) => {
    const field = (name) => new RegExp(`^${name}:[ \\t]*(.*)$`, "m").exec(block)?.[1].trim() ?? "";
    const id = field("ID");
    if (!id) return [];
    const parents = /^Parents?:[ \t]*(.*(?:\n[ \t]+- .*)*)/m.exec(block)?.[1].match(/[a-z0-9]{20,}/g) ?? [];
    return [{ id, parents, description: field("Description"), size: bytes(field("Size")) }];
  });
}

const MARK = /^\[verus-os-(deps|build|runtime) |^mount \/ from exec \/bin\/sh -c : verus-os-build;/;
export const isOurs = (record) => MARK.test(record.description);

/** Our marked entries, children before parents. One that anything unmarked is built on stays. */
export function ourCache(records) {
  const ours = new Map(records.filter(isOurs).map((r) => [r.id, r]));
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of records) for (const p of r.parents) if (!ours.has(r.id) && ours.delete(p)) changed = true;
  }
  const depth = (r) => 1 + Math.max(0, ...r.parents.map((p) => (ours.has(p) ? depth(ours.get(p)) : 0)));
  return [...ours.values()].sort((a, b) => depth(b) - depth(a));
}

/** Images to remove: COMPASS's own, except the one running and the one before it. */
export const oldImages = (images, keep) => [...new Set(images.filter((i) => i.ours && !keep.includes(i.id)).map((i) => i.id))];

/** "1.545GB" as Docker writes it. */
export function bytes(text) {
  const [, n, unit] = /^([\d.]+)\s*([kKMGT]?)B/.exec(text) ?? [];
  return n ? Math.round(Number(n) * { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 }[unit]) : 0;
}

const NAMES = [
  [/verus-os/, "COMPASS"], [/supabase|postgrest|kong|imgproxy|timberio/, "Supabase"], [/^\/root\/backups|db-backups/, "Backups"],
  [/oil-oasis|verus-compass/, "VERUS Energy Partners"], [/verus-trading|\/root\/verus-/, "Verus Trading"], [/apex/, "Apex Trader"], [/etrax/, "etrax"],
  [/leadflow/, "W2D LeadFlow"], [/radiant/, "Radiant Moments"], [/rbl/, "RBL Safety"], [/wired2day/, "Wired2Day"], [/vandl/, "Vandl"], [/massave/, "Massave Run Club"],
  [/fairway/, "Fairway OS"], [/trading-lab/, "Trading Lab"], [/^\/root\/\.|^\/root\/(go|botenv)$/, "Tools and their downloads"], [/^\/usr|^\/var\/log/, "The server itself"],
];
/** A name a person knows, never a folder or a code. */
export function plainName(where) {
  const known = NAMES.find(([pattern]) => pattern.test(where));
  if (known) return known[1];
  const last = where.replace(/:.*$/, "").split("/").filter(Boolean).at(-1) ?? "";
  return /^[a-f0-9]{24,}$/.test(last) || !last ? "Other" : last.replace(/^\.+/, "").replace(/[-_.]+/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Sizes by name, largest first. */
export function biggest(parts) {
  const sum = new Map();
  for (const p of parts) sum.set(p.name, (sum.get(p.name) ?? 0) + p.bytes);
  return [...sum].map(([name, b]) => ({ name, bytes: b })).sort((a, b) => b.bytes - a.bytes);
}
export const inWords = (list, n = 6) => list.slice(0, n).map((u) => `${u.name} ${(u.bytes / GB).toFixed(1)} GB`).join(", ");

/** Null: enough room. Otherwise the sentence that stops the build. */
export const tooFull = (free, list) => (free >= NEEDED_GB * GB ? null : `Only ${(free / GB).toFixed(1)} GB of disk is free and a build needs ${NEEDED_GB} GB. Nothing was built and the live site was not touched. Using the most: ${inWords(list)}.`);

// ---------- the server ----------

const run = (cmd, args, timeout = 60_000) =>
  new Promise((done, fail) => execFile(cmd, args, { maxBuffer: 64 * 1024 ** 2, timeout }, (err, out, errOut) => (err && !(cmd === "du" && out) ? fail(new Error(errOut.trim().split("\n")[0] || err.message)) : done(out))));
const freeSpace = async () => {
  const s = await statfs("/");
  return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
};
const readCache = async () => parseCache(await run("docker", ["buildx", "du", "--verbose"]));

/** Read only. What can't be read in time is left out, never guessed. */
async function measure() {
  const inside = (dir) => (existsSync(dir) ? readdirSync(dir).map((n) => `${dir}/${n}`) : []);
  const folders = [...inside("/opt"), ...inside("/root").filter((d) => d !== "/root/frank-dev"), ...inside("/root/frank-dev"), ...inside("/docker"), "/usr", "/var/log", "/tmp"].filter((d) => existsSync(d));
  const [docker, cache, sizes] = await Promise.all([run("docker", ["system", "df", "-v", "--format", "json"]).then((t) => JSON.parse(t)), readCache(), run("du", ["-xsk", ...folders], 90_000)]);
  return biggest([
    ...docker.Images.map((i) => ({ name: plainName(i.Repository), bytes: bytes(i.UniqueSize) })),
    ...docker.Volumes.map((v) => ({ name: plainName(v.Name), bytes: bytes(v.Size) })),
    ...cache.map((c) => ({ name: isOurs(c) ? "COMPASS" : "Build leftovers of other projects", bytes: c.size })),
    ...sizes.trim().split("\n").map((l) => l.split("\t")).map(([kb, dir]) => ({ name: plainName(dir), bytes: Number(kb) * 1024 })),
  ]);
}

async function clean() {
  const say = (text) => console.log(`[clean up] ${text}`);
  const before = (await freeSpace()).free;
  const idOf = (name) => run("docker", ["image", "inspect", name, "--format", "{{.Id}}"]).then((t) => t.trim(), () => null);
  const running = (await run("docker", ["inspect", "verus-os", "--format", "{{.Image}}"])).trim();
  // deploy.sh named the image that was live before this deploy. The same image again: the older rollback copy stays.
  const was = await idOf(`${REPO}:before`);
  if (was && was !== running) await run("docker", ["tag", was, `${REPO}:previous`]);
  if (was) await run("docker", ["rmi", `${REPO}:before`]);
  const previous = await idOf(`${REPO}:previous`);

  const list = async (filter) => (await run("docker", ["images", "-a", "--no-trunc", "--filter", filter, "--format", "{{.ID}}"])).split("\n").filter(Boolean).map((id) => ({ id, ours: true }));
  const images = [...(await list(`label=${LABEL}`)), ...(await list(`reference=${REPO}`))];
  let removed = 0;
  for (const id of oldImages(images, [running, previous])) await run("docker", ["rmi", id]).then(() => removed++, (err) => say(`An old image stayed: ${err.message}`));

  const ours = ourCache(await readCache());
  for (const r of ours) await run("docker", ["builder", "prune", "-af", "--filter", `id=${r.id}`]).catch((err) => say(`A build leftover stayed: ${err.message}`));
  const left = ourCache(await readCache()).length;

  // Old output of builds and test runs in this folder. Not while a dev server is using it.
  for (const dir of [".next/cache", ...(existsSync(".next/dev/lock") ? [] : [".next/dev"])]) rmSync(dir, { recursive: true, force: true });

  const after = (await freeSpace()).free;
  say(`Removed ${removed} old image${removed === 1 ? "" : "s"} and ${ours.length - left} build leftovers of COMPASS. Kept the running version${previous ? " and the one before it" : ""}.`);
  say(`${((after - before) / GB).toFixed(1)} GB freed. ${(after / GB).toFixed(1)} GB is free now.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const what = process.argv[2];
  if (what === "space") {
    const { free } = await freeSpace();
    const stop = free < NEEDED_GB * GB ? tooFull(free, await measure().catch(() => [])) : null;
    console.log(`[disk] ${stop ?? `${(free / GB).toFixed(1)} GB is free. Going on.`}`);
    if (stop) process.exit(1);
  } else if (what === "clean") {
    await clean();
  } else if (what === "measure") {
    const list = await measure();
    const { free, total } = await freeSpace();
    console.log(`[disk] ${(free / GB).toFixed(1)} GB free. Using the most: ${inWords(list, 10)}.`);
    const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
    if (!url || !key) throw new Error("the database settings are missing");
    const { error } = await createClient(url, key, { auth: { persistSession: false } }).from("disk_checks").insert({ total_bytes: total, free_bytes: free, biggest: list.slice(0, 5) });
    if (error) throw new Error(error.message);
  } else {
    console.error("Use: space, clean or measure");
    process.exit(2);
  }
}
