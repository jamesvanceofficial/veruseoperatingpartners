// Stage 73: what a deploy may remove, when it must stop, and the low-disk line on the Dashboard.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { biggest, bytes, GB, isOurs, oldImages, ourCache, parseCache, plainName, tooFull } from "../../../scripts/disk.mjs";
import { doNext, NEXT_MAX, type Need } from "@/modules/dashboard/needs";
import { diskNeed, recordDisk } from "./disk";

const id = (c: string) => c.repeat(25);
const entry = (c: string, parents: string[], description: string, size = "4.413GB") =>
  `ID:           ${id(c)}\n${parents.length ? `Parents:\n${parents.map((p) => ` - ${id(p)}`).join("\n")}\n` : ""}Created at:   2027-01-01 22:01:15 +0000 UTC\nReclaimable:  true\nSize:         ${size}\nDescription:  ${description}\nType:         regular`;

test("build leftovers: only COMPASS's marked ones, children first, never one another project is built on", () => {
  const records = parseCache([
    entry("a", [], "[verus-os-deps 2/4] WORKDIR /app"),
    entry("b", ["a"], "[verus-os-deps 3/4] COPY package.json package-lock.json ./"),
    entry("c", ["b"], "mount / from exec /bin/sh -c : verus-os-build; npm ci", "964MB"),
    entry("d", ["a"], "[build 3/5] COPY --from=deps /app/node_modules ./node_modules"),
    entry("e", ["d"], "mount / from exec /bin/sh -c npm run build"),
    entry("f", [], "local source for context"),
    entry("g", [], "[build 4/5] COPY verus-os ./"),
  ].join("\n\n"));
  assert.equal(records.length, 7);
  assert.deepEqual([records[1].parents, records[2].size], [[id("a")], 964e6]);
  // "a" is marked, but another project's layer stands on it.
  assert.deepEqual(ourCache(records).map((r: { id: string }) => r.id), [id("c"), id("b")]);
  for (const d of ["mount / from exec /bin/sh -c npm ci", "[build 4/5] COPY . .", "", "local source for context", "[runner 5/5] COPY verus-os-build"]) assert.equal(isOurs({ description: d }), false, d);
});

test("every build step carries the mark, so nothing we leave behind is unowned", () => {
  const file = readFileSync("Dockerfile", "utf8");
  for (const line of file.match(/^(FROM|RUN) .*$/gm)!) assert.match(line, /^FROM \S+ AS verus-os-(deps|build|runtime)$|^RUN : verus-os-build; /);
  assert.match(file, /^LABEL com\.verus-os\.project="verus-os"$/m);
  const ignored = readFileSync(".dockerignore", "utf8").split("\n");
  for (const dir of [".next", "node_modules", ".git"]) assert.ok(ignored.includes(dir), dir);
});

test("images: the running one and the one before it stay, and so does everyone else's", () => {
  const images = [{ id: "run", ours: true }, { id: "prev", ours: true }, { id: "old", ours: true }, { id: "old", ours: true }, { id: "theirs", ours: false }];
  assert.deepEqual(oldImages(images, ["run", "prev"]), ["old"]);
  assert.deepEqual(oldImages(images, ["run", null]), ["prev", "old"]);
});

test("no command in the deploy can reach another project", () => {
  const code = readFileSync("scripts/disk.mjs", "utf8") + readFileSync("deploy.sh", "utf8");
  assert.doesNotMatch(code, /(system|image|volume|network|container)["', ]+prune|--volumes|docker (rm|stop|kill|restart)\b/);
  const prunes = code.match(/"prune".*/g)!;
  assert.ok(prunes.length === 1 && prunes[0].includes("`id=${r.id}`"));
  const deploy = readFileSync("deploy.sh", "utf8");
  const at = (s: string) => deploy.indexOf(s);
  assert.ok(at("disk.mjs space") < at("docker compose build") && at("exit 1") < at("disk.mjs clean || ") && at("up -d") < at("exit 1"), "space first, clean up only after the live check");
});

test("under 8 GB a build stops and says what uses the space, in plain names", () => {
  const list = biggest([{ name: plainName("supabase/studio"), bytes: 2 * GB }, { name: plainName("/opt/supabase-official"), bytes: 7 * GB }, { name: plainName("/root/backups"), bytes: 13 * GB }]);
  assert.equal(tooFull(8 * GB, list), null);
  const stop = tooFull(7.9 * GB, list)!;
  assert.match(stop, /^Only 7\.9 GB of disk is free and a build needs 8 GB\. Nothing was built/);
  assert.match(stop, /Backups 13\.0 GB, Supabase 9\.0 GB/);
  for (const where of ["/opt/verus-os", "verus-os-verus-os", "/root/.npm", "/opt/google", "/root/frank-dev/some_tool.v2", "a".repeat(64), "20260819-140101-fairway-os"]) assert.doesNotMatch(plainName(where), /[/_]|[a-f0-9]{20}/, where);
  assert.deepEqual([bytes("421MB"), bytes("1.5GB"), bytes("0B"), bytes("8.284kB")], [421e6, 1.5e9, 0, 8284]);
});

test("low disk: shown under 15% free, names the largest users, and clears by itself", async () => {
  const users = { checked_at: "2027-01-02T00:00:00Z", biggest: [{ name: "Supabase", bytes: 17 * GB }, { name: "Backups", bytes: 13 * GB }, { name: "Apex Trader", bytes: 5 * GB }, { name: "COMPASS", bytes: GB }] };
  const low = diskNeed({ total_bytes: 200 * GB, free_bytes: 14.7 * GB }, users)!;
  assert.equal(low.line, "Server disk is low: 14 GB free.");
  assert.equal(low.why, "Using the most: Supabase 17 GB, Backups 13 GB, Apex Trader 5 GB. Measured");
  assert.match(diskNeed({ total_bytes: 200, free_bytes: 1 }, null)!.why, /measured at the next update/);
  assert.equal(diskNeed({ total_bytes: 200 * GB, free_bytes: 30 * GB }, users), null);
  assert.equal(diskNeed(null, users), null);

  const need = (n: number): Need => ({ id: `n${n}`, rank: 1, line: "", why: "", button: "x", href: "/" });
  const many = Array.from({ length: 9 }, (_, i) => need(i));
  const r = doNext({ rows: many, total: 9 }, null, [], low);
  assert.deepEqual([r.shown.length, r.shown[1].id, r.more], [NEXT_MAX, "disk", 3]);
  assert.deepEqual(doNext({ rows: [], total: 0 }, null, [], low), { shown: [low], more: 0 });
  assert.equal(doNext({ rows: many, total: 9 }, null, [], null).shown.some((n) => n.id === "disk"), false);

  let saved: Record<string, number> = {};
  const db = { from: () => ({ insert: async (row: Record<string, number>) => ((saved = row), { error: null }) }) };
  assert.equal(await recordDisk(db as never, async () => ({ blocks: 1000, bavail: 500, bsize: GB / 100 })), 5);
  assert.deepEqual(saved, { total_bytes: 1000 * (GB / 100), free_bytes: 500 * (GB / 100) });
});
