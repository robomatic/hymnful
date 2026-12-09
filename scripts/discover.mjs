#!/usr/bin/env node
// Finds new recordings of each hymn on MusicBrainz (https://musicbrainz.org), the open music database.
//
//   npm run discover                          all hymns: write candidates to data/discover-candidates.json
//   npm run discover -- --hymn the-first-noel one hymn (comma-separate for several)
//   npm run discover -- --limit 12            candidates per hymn (default 8)
//   npm run discover -- --apply               add the candidates you marked "add": true
//   npm run discover -- --add 3               shortcut: add the top 3 new candidates per hymn right away
//
// New recordings are added as "unreviewed". Verse coverage is checked separately (see README).
// MusicBrainz asks for at most one request per second and a User-Agent with contact details:
// set MB_CONTACT to your email or site URL, e.g. MB_CONTACT=you@example.com npm run discover

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = resolve(root, "data/christmas-hymns.json");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));

// ---------- arguments ----------
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const flag = (name) => args.includes(`--${name}`);
const OUT = resolve(root, opt("out", "data/discover-candidates.json"));
const LIMIT = Number(opt("limit", 8));
const ADD_TOP = opt("add") ? Number(opt("add")) : 0;
const MAX_WORKS = Number(opt("max-works", 3));
const ONLY = opt("hymn") ? new Set(opt("hymn").split(",").map((s) => s.trim())) : null;

if (flag("help") || flag("h")) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 12).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}

// ---------- helpers ----------
const log = (...m) => console.error(...m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const norm = (s) =>
  (s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
export const slug = (s) =>
  (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const loadData = () => JSON.parse(readFileSync(DATA, "utf8"));
const saveData = (d) => writeFileSync(DATA, JSON.stringify(d, null, 2) + "\n");

// ---------- MusicBrainz client (1 request/second, retries when busy) ----------
const UA = `ChristmasHymns/${pkg.version} ( ${process.env.MB_CONTACT || "https://github.com/christmas-hymns"} )`;
let last = 0;
async function mb(path) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = Math.max(0, last + 1100 - Date.now()) + (attempt ? 2500 * attempt : 0);
    if (wait) await sleep(wait);
    last = Date.now();
    let res;
    try {
      res = await fetch(`https://musicbrainz.org/ws/2/${path}${path.includes("?") ? "&" : "?"}fmt=json`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
      });
    } catch (e) {
      log(`  network error (${e.message}), retrying…`);
      continue;
    }
    if (res.ok) return res.json();
    if (res.status === 503 || res.status === 429) continue;
    throw new Error(`MusicBrainz ${res.status} for ${path}`);
  }
  throw new Error(`MusicBrainz kept saying it was busy: ${path}`);
}

// ---------- discovery ----------
async function findWorks(hymn) {
  if (hymn.musicbrainz?.works?.length) {
    return hymn.musicbrainz.works.map((id) => ({ id, title: hymn.title, saved: true }));
  }
  const titles = [hymn.title, ...(hymn.alt_titles ?? [])].filter((t) => /[a-z]/i.test(t));
  const want = new Set(titles.map(norm));
  const q = encodeURIComponent(titles.map((t) => `work:"${t.replace(/"/g, "")}"`).join(" OR "));
  const res = await mb(`work?query=${q}&limit=25`);
  return (res.works ?? [])
    .filter((w) => (!w.type || w.type === "Song") && [w.title, ...(w.aliases ?? []).map((a) => a.name)].some((t) => want.has(norm(t))))
    .slice(0, 6)
    .map((w) => ({ id: w.id, title: w.title }));
}

async function recordingsOfWork(workId) {
  const w = await mb(`work/${workId}?inc=recording-rels`);
  const perf = (w.relations ?? []).filter((r) => r.type === "performance" && r.recording);
  return perf.map((r) => ({ id: r.recording.id, title: r.recording.title, attrs: r.attributes ?? [], begin: r.begin ?? null, length: r.recording.length ?? null, video: r.recording.video ?? false }));
}

async function details(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const res = await mb(`recording?query=${encodeURIComponent(`rid:(${chunk.join(" OR ")})`)}&limit=100`);
    for (const r of res.recordings ?? []) out.set(r.id, r);
  }
  return out;
}

const SKIP_TITLE = /karaoke|instrumental|medley|backing track|\//i;
const SKIP_ARTIST = /various artists|karaoke|\[unknown\]|\[anonymous\]/i;
const CHOIR = /choir|chorus|singers|chorale|cantorei|tabernacle|consort|voices/i;

export function toCandidate(rel, r, workTitle) {
  const artist = (r["artist-credit"] ?? []).map((a) => a.name + (a.joinphrase ?? "")).join("");
  const official = (r.releases ?? []).filter((x) => x.status === "Official");
  const years = [r["first-release-date"], rel.begin].map((d) => Number((d ?? "").slice(0, 4))).filter(Boolean);
  const year = years.length ? Math.min(...years) : null;
  const byDate = [...official].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const album =
    byDate.find((x) => x["release-group"]?.["primary-type"] === "Album" && (x.date ?? "").startsWith(String(year))) ??
    byDate.find((x) => x["release-group"]?.["primary-type"] === "Album") ??
    byDate[0];
  return {
    add: false,
    artist,
    title: r.title ?? rel.title,
    album: album?.title ?? null,
    year,
    releases: (r.releases ?? []).length,
    attributes: rel.attrs,
    length_seconds: (r.length ?? rel.length) ? Math.round((r.length ?? rel.length) / 1000) : null,
    mbid: r.id,
    url: `https://musicbrainz.org/recording/${r.id}`,
    work: workTitle,
  };
}

export function keep(c) {
  return c.artist && !c.attributes.some((a) => /instrumental|medley/.test(a)) && !SKIP_TITLE.test(c.title) && !SKIP_ARTIST.test(c.artist);
}

async function discoverHymn(hymn, data) {
  const existingMb = new Set(data.hymns.flatMap((h) => h.recordings.map((r) => r.musicbrainz?.recording)).filter(Boolean));
  const existingArtists = new Set(hymn.recordings.map((r) => slug(r.artist)));

  let works = await findWorks(hymn);
  if (!works.length) return { works: [], candidates: [] };
  // Measure each work, keep the biggest few (a hymn is often filed under several spellings).
  const sized = [];
  for (const w of works) {
    const recs = await recordingsOfWork(w.id);
    sized.push({ ...w, recordings: recs.length, recs });
  }
  sized.sort((a, b) => b.recordings - a.recordings);
  works = sized.filter((w) => w.recordings > 0).slice(0, w0(sized));

  const rels = new Map();
  for (const w of works) for (const r of w.recs) if (!rels.has(r.id)) rels.set(r.id, { ...r, workTitle: w.title });
  const info = await details([...rels.keys()]);

  const seenArtist = new Set();
  const candidates = [...rels.values()]
    .map((rel) => (info.has(rel.id) ? toCandidate(rel, info.get(rel.id), rel.workTitle) : null))
    .filter(Boolean)
    .filter(keep)
    .filter((c) => !existingMb.has(c.mbid) && !existingArtists.has(slug(c.artist)))
    .sort((a, b) => b.releases - a.releases || (a.year ?? 9999) - (b.year ?? 9999))
    .filter((c) => {
      const k = slug(c.artist);
      if (seenArtist.has(k)) return false;
      seenArtist.add(k);
      return true;
    })
    .slice(0, LIMIT);

  return { works: works.map(({ id, title, recordings }) => ({ id, title, recordings })), candidates };

  function w0(list) {
    return list[0]?.saved ? list.length : MAX_WORKS;
  }
}

export function applyCandidates(data, file) {
  const added = [];
  const existingMb = new Set(data.hymns.flatMap((h) => h.recordings.map((r) => r.musicbrainz?.recording)).filter(Boolean));
  const ids = new Set(data.hymns.flatMap((h) => h.recordings.map((r) => r.id)));
  for (const [hid, entry] of Object.entries(file.hymns ?? {})) {
    const hymn = data.hymns.find((h) => h.id === hid);
    if (!hymn) continue;
    if (entry.works?.length && !hymn.musicbrainz?.works?.length) {
      hymn.musicbrainz = { ...(hymn.musicbrainz ?? {}), works: entry.works.map((w) => w.id) };
    }
    const artists = new Set(hymn.recordings.map((r) => slug(r.artist)));
    for (const c of entry.candidates ?? []) {
      if (!c.add || existingMb.has(c.mbid) || artists.has(slug(c.artist))) continue;
      let id = slug(`${c.artist}-${c.title}-${c.year ?? ""}`);
      while (ids.has(id)) id += "-2";
      hymn.recordings.push({
        id,
        artist: c.artist,
        title: c.title,
        album: c.album ?? null,
        year: c.year ?? null,
        type: CHOIR.test(c.artist) ? "choir" : "vocal",
        verses_sung: null,
        partial_verses: [],
        added_material: null,
        status: "unreviewed",
        evidence: null,
        reviewed_by: [],
        last_checked: null,
        links: {},
        musicbrainz: { recording: c.mbid, url: c.url, attributes: c.attributes ?? [], length_seconds: c.length_seconds ?? null },
        source: "musicbrainz",
        ...(c.attributes?.includes("live") ? { notes: "MusicBrainz marks this as a live recording." } : {}),
      });
      ids.add(id);
      existingMb.add(c.mbid);
      artists.add(slug(c.artist));
      added.push(`${hymn.title}: ${c.artist}${c.year ? ` (${c.year})` : ""}`);
    }
  }
  return added;
}

// ---------- main ----------
async function main() {
  if (flag("apply")) {
    if (!existsSync(OUT)) {
      log(`No candidates file at ${OUT}. Run "npm run discover" first.`);
      process.exit(1);
    }
    const data = loadData();
    const added = applyCandidates(data, JSON.parse(readFileSync(OUT, "utf8")));
    saveData(data);
    console.log(added.length ? `Added ${added.length} recordings:\n  ${added.join("\n  ")}` : 'Nothing to add. Set "add": true on the candidates you want, then run this again.');
    console.log('Run "npm run validate" to check the data file.');
    return;
  }

  const data = loadData();
  const hymns = data.hymns.filter((h) => !ONLY || ONLY.has(h.id));
  if (ONLY && hymns.length !== ONLY.size) {
    log(`Unknown hymn id(s): ${[...ONLY].filter((id) => !data.hymns.some((h) => h.id === id)).join(", ")}`);
    process.exit(1);
  }
  log(`Searching MusicBrainz for ${hymns.length} hymn(s). This takes about a minute per popular hymn.`);
  if (!process.env.MB_CONTACT) log("Tip: set MB_CONTACT=<your email or site> so MusicBrainz knows who is asking.");

  const result = {
    generated: new Date().toISOString(),
    how_to_use: 'Set "add": true on each recording you want, then run: npm run discover -- --apply',
    hymns: {},
  };
  for (const h of hymns) {
    process.stderr.write(`• ${h.title}… `);
    try {
      const r = await discoverHymn(h, data);
      if (ADD_TOP) r.candidates.forEach((c, i) => (c.add = i < ADD_TOP));
      result.hymns[h.id] = r;
      log(r.works.length ? `${r.candidates.length} new (from ${r.works.map((w) => `${w.title}: ${w.recordings}`).join(", ")})` : "not found on MusicBrainz");
    } catch (e) {
      log(`error: ${e.message}`);
      result.hymns[h.id] = { error: e.message, works: [], candidates: [] };
    }
  }
  writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");

  const total = Object.values(result.hymns).reduce((n, h) => n + h.candidates.length, 0);
  console.log(`\n${total} new candidate recordings written to ${OUT.replace(root + "/", "")}`);
  for (const [hid, h] of Object.entries(result.hymns)) {
    if (!h.candidates.length) continue;
    console.log(`\n${data.hymns.find((x) => x.id === hid).title}`);
    for (const c of h.candidates) console.log(`  ${c.add ? "[add] " : ""}${c.artist} — ${c.title}${c.year ? ` (${c.year})` : ""}${c.album ? `, ${c.album}` : ""}   ${c.releases} releases`);
  }

  if (ADD_TOP) {
    const added = applyCandidates(data, result);
    saveData(data);
    console.log(`\nAdded the top ${ADD_TOP} per hymn: ${added.length} recordings. Run "npm run validate" to check.`);
  } else {
    console.log('\nNext: open the candidates file, set "add": true on the ones you want, then run: npm run discover -- --apply');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    log(e.message);
    process.exit(1);
  });
}
