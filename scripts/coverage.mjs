#!/usr/bin/env node
// Validates data/christmas-hymns.json and computes verse coverage.
//   node scripts/coverage.mjs                -> validate + print report
//   node scripts/coverage.mjs --emit <file>  -> also write site-ready JSON with computed coverage
// Exit code 1 on validation errors, so this can gate CI and pull requests.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { coverageFor } from "./lib/coverage-core.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = resolve(root, "data/christmas-hymns.json");
const data = JSON.parse(readFileSync(dataPath, "utf8"));

const STATUSES = new Set(["unreviewed", "suggested", "verified", "double_verified", "instrumental"]);
const ATTEMPT_RESULTS = new Set(["suggested", "verified", "no_transcript", "not_found", "mismatch", "inconclusive"]);
const SYP_STATUSES = new Set(["verified", "unverified", "unavailable"]);
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

const hymnIds = new Set();
const recIds = new Set();
for (const h of data.hymns) {
  if (hymnIds.has(h.id)) err(h.id, "duplicate hymn id");
  hymnIds.add(h.id);
}

const rows = [];
for (const h of data.hymns) {
  const verseIds = new Set();
  for (const v of h.verses) {
    if (verseIds.has(v.id)) err(h.id, `duplicate verse id "${v.id}"`);
    verseIds.add(v.id);
  }
  if (!h.verses.some((v) => v.core)) err(h.id, "needs at least one core verse");
  if (!h.links?.full_verses) err(h.id, "missing links.full_verses");
  const syp = h.links?.sing_your_part ?? [];
  if (!Array.isArray(syp)) err(h.id, "links.sing_your_part must be a list of hymnal entries");
  else for (const e of syp) {
    if (!e.code || !e.number || !e.url || !e.hymnal) err(h.id, `sing_your_part entry needs hymnal, code, number and url: ${JSON.stringify(e)}`);
    if (!SYP_STATUSES.has(e.status)) err(h.id, `sing_your_part ${e.code} ${e.number}: unknown status "${e.status}"`);
  }

  for (const r of h.recordings) {
    const where = `${h.id} / ${r.id}`;
    if (recIds.has(r.id)) err(where, "duplicate recording id");
    recIds.add(r.id);
    if (!STATUSES.has(r.status)) err(where, `unknown status "${r.status}"`);
    for (const other of r.also_covers ?? []) if (!hymnIds.has(other)) err(where, `also_covers unknown hymn "${other}"`);

    // Medleys may reference verses from also_covers hymns as "<hymn-id>:<verse-id>".
    const own = [];
    const sungRefs = [...(r.verses_sung ?? []), ...(r.partial_verses ?? [])];
    for (const ref of sungRefs) {
      if (ref.includes(":")) {
        const [hid, vid] = ref.split(":");
        const other = data.hymns.find((x) => x.id === hid);
        if (!other || !(r.also_covers ?? []).includes(hid)) err(where, `"${ref}" must point to a hymn in also_covers`);
        else if (!other.verses.some((v) => v.id === vid)) err(where, `unknown verse "${ref}"`);
      } else {
        if (!verseIds.has(ref)) err(where, `unknown verse "${ref}"`);
        own.push(ref);
      }
    }
    for (const a of r.review_attempts ?? []) {
      if (!a.date || !a.method) err(where, "each review attempt needs a date and method");
      if (!ATTEMPT_RESULTS.has(a.result)) err(where, `review attempt has unknown result "${a.result}"`);
    }
    const reviewed = r.status === "verified" || r.status === "double_verified";
    if (reviewed && r.verses_sung == null) err(where, `status ${r.status} requires verses_sung`);
    if (reviewed && !r.evidence) err(where, `status ${r.status} requires evidence`);
    if (r.status === "double_verified" && (r.reviewed_by?.length ?? 0) < 2) err(where, "double_verified needs two reviewers");

    const cov = r.verses_sung == null || r.status === "instrumental"
      ? null
      : coverageFor(h, (r.verses_sung ?? []).filter((x) => !x.includes(":")), (r.partial_verses ?? []).filter((x) => !x.includes(":")));
    r.coverage = cov;
    rows.push({ hymn: h.title, hymnId: h.id, verses: h.verses, rec: r, artist: r.artist, status: r.status, coverage: cov });
  }
}

// ---- report ----
const pct = (x) => (x == null ? "—" : `${Math.round(x * 100)}%`);
const byStatus = rows.reduce((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
console.log(`Hymns: ${data.hymns.length}   Recordings: ${rows.length}`);
console.log("By status:", byStatus);
const viaMedley = new Set(data.hymns.flatMap((h) => h.recordings.flatMap((r) => r.also_covers ?? [])));
const noRecs = data.hymns.filter((h) => h.recordings.length === 0 && !viaMedley.has(h.id)).map((h) => h.id);
if (noRecs.length) console.log(`Hymns with no recordings yet (${noRecs.length}):`, noRecs.join(", "));
const sypMissing = data.hymns.filter((h) => !(h.links.sing_your_part ?? []).some((e) => e.status === "verified")).map((h) => h.id);
if (sypMissing.length) console.log(`No Sing Your Part link yet (${sypMissing.length}):`, sypMissing.join(", "));
const tried = rows.filter((r) => (r.rec.review_attempts ?? []).length);
if (tried.length) {
  const lastResult = (r) => r.rec.review_attempts.at(-1).result;
  const failed = tried.filter((r) => !["suggested", "verified"].includes(lastResult(r)));
  console.log(`Review attempts: ${tried.length} recordings tried, ${failed.length} without a result yet` + (failed.length ? ` (${failed.map((r) => `${r.artist}, ${r.hymn}: ${lastResult(r)}`).join("; ")})` : ""));
}
const isChecked = (r) => r.status === "verified" || r.status === "double_verified";
const reviewed = rows.filter((r) => r.coverage && isChecked(r));
if (reviewed.length) {
  console.log("\nCoverage (checked recordings):");
  for (const r of reviewed.sort((a, b) => b.coverage.ratio - a.coverage.ratio))
    console.log(`  ${pct(r.coverage.ratio).padStart(4)}  ${r.hymn} — ${r.artist} (${r.coverage.label})${r.status === "double_verified" ? " ✓✓" : " ✓"}`);
}

// Suggestions waiting for someone to listen and confirm (see README: "Checking which verses a recording sings").
const pending = rows.filter((r) => r.status === "suggested");
if (pending.length) {
  console.log(`\nWaiting for a check (${pending.length}):`);
  for (const r of pending) {
    const ev = r.rec.evidence ?? {};
    const name = (id) => {
      const v = r.verses.find((x) => x.id === id);
      return v ? `v${v.n} ${id}` : id;
    };
    console.log(`  ${r.hymn} — ${r.artist} [${r.hymnId}]`);
    console.log(`    Suggested: ${r.coverage ? r.coverage.label : "no verses listed"}`);
    console.log(`    Sung: ${(r.rec.verses_sung ?? []).map(name).join(", ") || "none"}`
      + ((r.rec.partial_verses ?? []).length ? `   Partly: ${r.rec.partial_verses.map(name).join(", ")}` : ""));
    if (ev.verse_starts) console.log(`    Listen at: ${Object.entries(ev.verse_starts).map(([id, t]) => `${t} (${name(id)})`).join(", ")}`);
    if (ev.source) console.log(`    Source: ${ev.source}`);
    if (ev.notes) console.log(`    Notes: ${ev.notes}`);
  }
}

if (errors.length) {
  console.error(`\n${errors.length} validation error(s):`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log("\nValidation passed.");

const emitIdx = process.argv.indexOf("--emit");
if (emitIdx > -1) {
  const out = resolve(process.cwd(), process.argv[emitIdx + 1] ?? "site-data.json");
  writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
  console.log(`Wrote ${out}`);
}
