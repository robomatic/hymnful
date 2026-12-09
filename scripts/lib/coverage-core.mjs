// Shared by scripts/coverage.mjs (validation) and the Astro site (display),
// so the number in the report and the number on the page always agree.

export const REVIEWED = new Set(["verified", "double_verified"]);

/**
 * @param {{verses: {id:string, core:boolean}[]}} hymn
 * @param {string[]} versesSung   verse ids of this hymn sung in full
 * @param {string[]} partial      verse ids of this hymn partly sung
 */
export function coverageFor(hymn, versesSung = [], partial = []) {
  const core = hymn.verses.filter((v) => v.core).map((v) => v.id);
  const optional = hymn.verses.filter((v) => !v.core).map((v) => v.id);
  const sung = new Set(versesSung);
  const part = new Set(partial.filter((p) => !sung.has(p)));
  const full = core.filter((id) => sung.has(id)).length;
  const half = core.filter((id) => part.has(id)).length;
  return {
    ratio: core.length ? (full + 0.5 * half) / core.length : null,
    core_total: core.length,
    core_full: full,
    core_partial: half,
    optional_sung: optional.filter((id) => sung.has(id) || part.has(id)),
    label: `${full}${half ? ` + ${half} partial` : ""} of ${core.length} verses`,
  };
}

/** Split a recording's verse refs into those for `hymnId` (own refs have no prefix when it is the home hymn). */
export function refsFor(recording, hymnId, isHome) {
  const pick = (list) =>
    (list ?? [])
      .map((ref) => {
        if (ref.includes(":")) {
          const [hid, vid] = ref.split(":");
          return hid === hymnId ? vid : null;
        }
        return isHome ? ref : null;
      })
      .filter(Boolean);
  return { sung: pick(recording.verses_sung), partial: pick(recording.partial_verses) };
}
