# Christmas Hymns

A static Astro site listing traditional Christmas hymns, their verses, Sing Your Part practice links, and the artists who recorded them, with verse coverage.

All content comes from `data/christmas-hymns.json`. See `PLAN.md` for the data rules and the curation plan.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Local dev server at http://localhost:4321 |
| `npm run validate` | Check the data file and print the coverage report |
| `npm run discover` | Find new recordings of each hymn on MusicBrainz (see below) |
| `npm run build` | Validate, then build the static site into `dist/` |
| `npm run preview` | Serve the built site locally |

The build fails if the data file has errors, so bad data can't be deployed.

## Deploying to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel, add a new project from that repo. Vercel detects Astro and uses `npm run build` with output `dist`.
3. Every push to `main` deploys. Pull requests get preview URLs.

No adapter is needed because the site is fully static.

## Adding or checking a recording

Edit the hymn's `recordings` list in `data/christmas-hymns.json`:

```json
{
  "id": "example-artist-o-holy-night-2026",
  "artist": "Example Artist",
  "title": "O Holy Night",
  "album": "Example Album",
  "year": 2026,
  "type": "vocal",
  "verses_sung": ["stars-brightly", "truly-he-taught"],
  "partial_verses": [],
  "added_material": null,
  "status": "verified",
  "evidence": { "method": "listened", "source": "<link to the track>", "date": "2026-12-10" },
  "reviewed_by": ["rob"],
  "last_checked": "2026-12-10",
  "links": {},
  "review_attempts": [
    { "date": "2026-12-10", "method": "listened", "by": "rob", "result": "verified", "source": "<link to the track>", "notes": "" }
  ]
}
```

`review_attempts` is the history of every attempt to check the verses, newest last, including ones that found nothing. `method` is one of `youtube_transcript`, `lyrics`, `listened`, `whisper` or `other`. `result` is one of `suggested`, `verified`, `no_transcript`, `not_found`, `mismatch` (the source was a different recording) or `inconclusive`. Add an entry every time someone tries, so nobody repeats a dead end.

`links` holds direct links to the recording on each music platform. Use any of these keys: `youtube`, `apple_music`, `spotify`, `pandora`. A platform without a link gets a search link instead, and its button says "Find on …" rather than "Listen on …".

Verse ids come from the hymn's `verses` list. Coverage is calculated for you. Run `npm run validate` before committing.

## Curator view in `npm run dev`

When you run the site with `npm run dev`, it adds markers that never appear in the built site:

- **Hymn list:** a banner counting how many hymns and recordings have review attempts and how many failed, with a checkbox to show only those hymns. Each hymn with attempts gets a chip such as "Reviews: 4 tried, 4 failed".
- **Hymn pages:** every recording with attempts lists each one, for example "✕ Dec 9, 2026: YouTube transcript, no transcript (claude) source". Hover over it to read its notes. Green ✓ means the attempt produced a result (`suggested` or `verified`), and pink ✕ means it didn't.

The markers are deliberately pink and green dashed tags, outside the site's palette, so they're never mistaken for the public design. `npm run build` leaves them out entirely.

## Sing Your Part links

Each hymn's `links.sing_your_part` is a list with one entry per hymnal in the Sing Your Part app that has the hymn:

```json
{ "hymnal": "Trinity Hymnal (1961)", "code": "th1961", "number": 153, "url": "https://singyourpart.app/hymnal/th1961/song/153",
  "status": "verified", "checked": "2026-12-09", "title_in_hymnal": "Behold, a Branch Is Growing" }
```

- **Link format:** `https://singyourpart.app/hymnal/<code>/song/<number>`. The codes so far are `tph2018` (Trinity Psalter Hymnal), `hog2015` (Hymns of Grace), `th1961` (Trinity Hymnal, 1961) and `cc2020` (Cantus Christi, 2020). They match Hymnary.org's hymnal codes in lowercase where Hymnary has the hymnal. The app also publishes each hymnal's full song list at `https://singyourpart.app/hymnals/<Hymnal Name>/manifest.json` (for example `Cantus%20Christi%20(2020)`), which is the quickest way to find numbers, including for hymnals Hymnary doesn't index.
- **Statuses:** `verified` means the link was opened in the app and showed this hymn. `unavailable` means the app has the hymn but shows "the copyright holder has not yet granted permission"; the site hides these, and they're kept so nobody re-checks them. `unverified` is for links nobody has opened yet.
- **Optional fields:** `tune` (or `tune_label` when the tune isn't named, such as "second setting") when a hymnal has more than one setting (Away in a Manger is in Hymns of Grace twice, with the Mueller and Cradle Song tunes). `title_in_hymnal` when the hymnal titles it differently.
- **On the site:** with one hymnal, the button opens it directly. With several, an arrow next to "Practice your part" lists them with their hymn numbers. The hymnal a visitor picks is remembered in their browser, so every hymn that's in that hymnal opens there first. This suits people whose church uses one hymnal.

## Finding new recordings with `npm run discover`

`npm run discover` looks up each hymn on [MusicBrainz](https://musicbrainz.org), the free, open music database, and lists well-known recordings that aren't in the data file yet. Nothing is added until you choose it.

### Run it

```bash
MB_CONTACT=you@example.com npm run discover
```

MusicBrainz asks every program to identify itself, so set `MB_CONTACT` to your email or the site's address. It allows one request per second, so a popular hymn like "Away in a Manger" takes a minute or two and all hymns take about 15 minutes.

It writes `data/discover-candidates.json` and prints a summary like this:

```
The First Noel
  Frank Sinatra — The First Noel (1957), A Jolly Christmas From Frank Sinatra   61 releases
  Boney M. — The First Noël (1984), (New) Christmas with Boney M.   17 releases
```

### Choose and add

1. Open `data/discover-candidates.json`. Each candidate has a MusicBrainz link if you want to check it.
2. Change `"add": false` to `"add": true` on the recordings you want.
3. Run `npm run discover -- --apply`.
4. Run `npm run validate`, then commit.

New recordings come in as `unreviewed`, with their MusicBrainz link saved. Verse coverage is checked afterwards, as described below.

### Options

| Command | What it does |
|---|---|
| `npm run discover -- --hymn the-first-noel` | Only these hymns (comma-separate ids for several) |
| `npm run discover -- --limit 12` | Show up to 12 candidates per hymn (default 8) |
| `npm run discover -- --add 3` | Skip the review and add the top 3 per hymn straight away |
| `npm run discover -- --apply` | Add the candidates marked `"add": true` |

### How it picks candidates

- It finds the hymn's entries on MusicBrainz by its title and other titles. A hymn is often filed under several spellings ("The First Nowell", "The First Noël"), so it combines the largest ones. The first time you apply candidates for a hymn, those entries are saved on the hymn (`musicbrainz.works`), so later runs search the same ones.
- It leaves out instrumentals, medleys, karaoke and recordings already in the file, and keeps one recording per artist.
- It ranks by how many releases a recording appears on, a rough measure of popularity that favours long-loved classics.
- The year is the earliest of the recording date and first release date, so a 1961 choir recording reissued on a 1995 compilation shows as 1961.

`data/discover-candidates.json` is a working file and is left out of git.

## Checking which verses a recording sings

Every recording moves through these statuses. The site only shows a coverage score for the last two.

| Status | Meaning | Who sets it |
|---|---|---|
| `unreviewed` | Listed, nobody has looked at the verses yet | Anyone adding a recording |
| `suggested` | Verses proposed from a transcript or lyrics, not yet heard | Claude, or a contributor |
| `verified` | One person listened and confirmed, with evidence | A curator |
| `double_verified` | A second person confirmed it independently | A second curator |
| `instrumental` | No words sung, never scored | Anyone |

### The counting rules

- **Sung:** every line of the verse is sung, even if the wording is slightly modernized.
- **Partly sung:** at least half the verse's lines are sung. Put it in `partial_verses`.
- **Not counted:** fewer than half the lines.
- **Refrains** (like "Fall on your knees") count once, as part of the verse they follow.
- **Added material:** lines that aren't in the hymn at all (a new bridge, a rewritten verse, another song mixed in). Describe them in `added_material`. They never count toward coverage.
- **Optional verses** (dashed squares on the site) can be listed in `verses_sung` and show as a bonus, but leaving them out never lowers the score.

### Verifying a suggestion by listening

1. Run `npm run validate`. The **Waiting for a check** section lists every suggested recording: the verses it claims are sung, the time each one starts (**Listen at**), the source link and any notes.
2. Open the source link. First make sure it's the recording the data file describes: same artist, and the album or year matches. A live version, a re-recording or a different arrangement should be a separate recording entry, not a correction to this one.
3. Jump to each **Listen at** time and confirm the verse starts there. Listen to the end of that verse so you know whether it's sung in full or only partly.
4. Check the verses marked as skipped. Listen across the gaps between the listed start times, because auto-captions often miss whole lines. Read the **Notes**: they point out stretches the captions didn't cover.
5. Edit the recording in `data/christmas-hymns.json` (and add a `review_attempts` entry with `"method": "listened"`):
   - Fix `verses_sung`, `partial_verses` and `added_material` if anything was wrong.
   - Set `"status": "verified"`.
   - Add your name to `reviewed_by`, for example `["rob"]`.
   - Set `last_checked` to today's date.
   - In `evidence`, set `"method": "listened"` and the date. Keep `source` and `verse_starts`, and add anything worth knowing to `notes`.
6. Run `npm run validate`. It fails if a verified recording is missing `verses_sung` or `evidence`.
7. Commit. The recording's gold squares appear on the site at the next deploy.

**Double verification:** a second person repeats steps 2–4 without looking at the first person's answer. If their answer matches, they add their name to `reviewed_by` and set `"status": "double_verified"`. If it doesn't match, they fix the entry, explain the difference in `evidence.notes`, and the recording stays `verified`.

## Getting suggestions from YouTube transcripts with Claude

Claude can do the lookup for you in your own Chrome. It finds the artist's video on YouTube, opens the video's transcript, matches the lines to the hymn's verses and writes a **suggestion** into the data file. It never marks anything verified. That step is always a person listening, as described above.

### What you need

- The Claude desktop app, with this project folder added to the chat ("Add folder" in the + menu).
- The Claude in Chrome extension (claude.ai/chrome), signed in to the same claude.ai account, with Chrome open.
- When Chrome asks whether Claude may use youtube.com, allow it.

### What to ask

Copy this into the chat and change the list of recordings:

> Check the YouTube transcripts for these recordings in `data/christmas-hymns.json`:
> - O Holy Night: Mariah Carey, Celine Dion, NSYNC
>
> For each one, find the artist's official upload on YouTube (the artist's own channel or its "Topic" channel), open **Show transcript**, and match the transcript to the hymn's verses. Save `verses_sung`, `partial_verses` and `added_material`, set `status` to `"suggested"`, and fill in `evidence` with the video link, the start time of each verse in `verse_starts`, the date, and notes on anything uncertain. Save the video as `links.youtube` too. Add an entry to `review_attempts` for every recording you try, including ones with no transcript. Don't mark anything verified. Finish with a table of what you found.

Shorter versions also work:

> Get YouTube transcript suggestions for the next 5 unreviewed recordings.

> Redo the YouTube check for Josh Groban's O Holy Night using the studio version from Noël, not the live one.

### What Claude does for each recording

1. Searches YouTube for the artist and title and picks the official upload, preferring the artist's channel or the "Topic" channel over fan uploads and lyric videos.
2. Opens the video, skips any ad, expands the description and clicks **Show transcript**.
3. Reads the timestamped transcript and matches its lines against every verse of the hymn. Auto-captions are full of misheard words, but because the hymn text is known, a few recognizable phrases are enough to place a line.
4. Notes where each verse starts, which verses have no matching lines, and stretches the captions didn't cover (where a verse may be hidden).
5. Checks that the video matches the recording in the data file (album, year, live or studio) and flags any mismatch rather than guessing.
6. Writes the suggestion to the data file and adds a `review_attempts` entry, also for failures such as no transcript, runs `npm run validate`, closes the tab and reports back with a table.

### Limits

- **Small batches you choose.** Work through 5–10 recordings at a time. YouTube's terms forbid automated scraping, so don't ask Claude to crawl YouTube or run this as an unattended bulk job.
- **No transcript, no suggestion.** Some videos have captions turned off, or captions that are only "[Music]". Claude leaves those `unreviewed`, records a `no_transcript` attempt (it shows in the curator view), and says so. Those recordings need someone to listen. Official audio and "Topic" uploads rarely have captions; official music videos more often do.
- **Instrumentals are skipped.**
- **Captions miss lines.** Choirs, heavy reverb and long held notes often come out as "[singing]". That's why every suggestion records start times and notes, and why someone checks it before it's verified.
- **Nothing is stored from the transcript itself.** Only verse ids, start times and notes go into the data file, never the caption text.

After a batch, run `npm run validate` to see the **Waiting for a check** list, then verify each one as described above.

## Before launch

- Replace the placeholder suggestion email (`hello@example.com`) in `src/pages/about.astro`.
- Every Sing Your Part link was opened and checked on 2026-12-09. Re-check the `unavailable` ones now and then, in case the copyright permission comes through.
