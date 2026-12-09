// Music platforms a listener can choose. Order = order shown in menus.
// A recording can store a direct link per platform in `links` (keys below).
// Without one, the button opens that platform's search for "<artist> <title>".

export const PLATFORMS = [
  {
    id: "youtube",
    name: "YouTube",
    search: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  },
  {
    id: "apple_music",
    name: "Apple Music",
    search: (q) => `https://music.apple.com/us/search?term=${encodeURIComponent(q)}`,
  },
  {
    id: "spotify",
    name: "Spotify",
    search: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}`,
  },
  {
    id: "pandora",
    name: "Pandora",
    search: (q) => `https://www.pandora.com/search/${encodeURIComponent(q)}/all`,
  },
];

export const DEFAULT_PLATFORM = "youtube";

/** [{ id, name, url, direct }] for one recording, in PLATFORMS order. */
export function listenLinks(rec) {
  const q = [rec.artist, rec.title].filter(Boolean).join(" ");
  return PLATFORMS.map((p) => {
    const url = rec.links?.[p.id];
    return { id: p.id, name: p.name, url: url || p.search(q), direct: Boolean(url) };
  });
}
