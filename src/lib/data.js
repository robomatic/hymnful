import raw from "../../data/christmas-hymns.json";
import { coverageFor, refsFor, REVIEWED } from "../../scripts/lib/coverage-core.mjs";

export const SEASONS = [
  { id: "advent", name: "Advent", blurb: "Hymns of waiting and promise, sung in the four weeks before Christmas." },
  { id: "christmas", name: "Christmas", blurb: "Hymns of the birth of Jesus, sung from Christmas Eve through the twelve days." },
  { id: "epiphany", name: "Epiphany", blurb: "Hymns of the Magi and the light shown to the nations, sung from January 6." },
];
export const seasonName = (id) => SEASONS.find((s) => s.id === id)?.name ?? id;

export const slugify = (s) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** "STILLE NACHT / MUELLER" -> "Stille Nacht / Mueller" (set in a small-caps face on the page). */
export const tuneCase = (s) => (s ?? "").toLowerCase().replace(/(^|[\s/(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

const byId = new Map(raw.hymns.map((h) => [h.id, h]));

function entryFor(rec, hymn, homeHymn) {
  const isHome = hymn.id === homeHymn.id;
  const { sung, partial } = refsFor(rec, hymn.id, isHome);
  const reviewed = REVIEWED.has(rec.status) && rec.verses_sung != null;
  return {
    ...rec,
    artistSlug: slugify(rec.artist),
    hymnId: hymn.id,
    homeHymnId: homeHymn.id,
    isMedley: Boolean(rec.also_covers?.length) || !isHome,
    sung,
    partial,
    reviewed,
    coverage: reviewed ? coverageFor(hymn, sung, partial) : null,
  };
}

// ---- review attempts (shown to curators in `npm run dev` only) ----
export const ATTEMPT_OK = new Set(["suggested", "verified"]);
export const METHOD_LABEL = { youtube_transcript: "YouTube transcript", listened: "Listened", lyrics: "Lyrics", whisper: "Audio transcription", other: "Other" };
export const RESULT_LABEL = { suggested: "verses suggested", verified: "verified", no_transcript: "no transcript", not_found: "not found", mismatch: "wrong recording", inconclusive: "inconclusive" };
export function attemptSummary(recordings) {
  const tried = recordings.filter((r) => (r.review_attempts ?? []).length);
  const failed = tried.filter((r) => !ATTEMPT_OK.has(r.review_attempts.at(-1).result));
  return { tried: tried.length, failed: failed.length, ok: tried.length - failed.length };
}

const statusRank = { double_verified: 0, verified: 1, suggested: 2, unreviewed: 3, instrumental: 4 };

export const hymns = raw.hymns.map((h) => {
  const own = h.recordings.map((r) => entryFor(r, h, h));
  const viaMedley = raw.hymns
    .filter((other) => other.id !== h.id)
    .flatMap((other) => other.recordings.filter((r) => r.also_covers?.includes(h.id)).map((r) => entryFor(r, h, other)));
  const recordings = [...own, ...viaMedley].sort(
    (a, b) =>
      (b.coverage?.ratio ?? -1) - (a.coverage?.ratio ?? -1) ||
      statusRank[a.status] - statusRank[b.status] ||
      (a.year ?? 9999) - (b.year ?? 9999),
  );
  const best = recordings.filter((r) => r.coverage).sort((a, b) => b.coverage.ratio - a.coverage.ratio)[0] ?? null;
  const hymnals = (h.links.sing_your_part ?? []).filter((e) => e.status === "verified");
  return { ...h, recordings, best, hymnals, attempts: attemptSummary(recordings), coreCount: h.verses.filter((v) => v.core).length };
});

export const getHymn = (id) => hymns.find((h) => h.id === id);
export const hymnTitle = (id) => byId.get(id)?.title ?? id;

/** Artists, each with every recording entry across hymns (a medley appears once per hymn it covers). */
export const artists = (() => {
  const map = new Map();
  for (const h of hymns) {
    for (const r of h.recordings) {
      if (!map.has(r.artistSlug)) map.set(r.artistSlug, { slug: r.artistSlug, name: r.artist, entries: [] });
      map.get(r.artistSlug).entries.push({ hymn: h, rec: r });
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
})();

export const stats = {
  hymns: hymns.length,
  recordings: raw.hymns.reduce((n, h) => n + h.recordings.length, 0),
  checked: raw.hymns.reduce((n, h) => n + h.recordings.filter((r) => REVIEWED.has(r.status)).length, 0),
  updated: raw.meta.updated,
};

export const meta = raw.meta;
