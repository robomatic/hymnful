# Christmas Hymns — Project Plan

A website that lists the Christmas hymns. Each hymn has its details, a link to the full verses, a link to the hymn in the **Sing Your Part** app, and the artists who have recorded it. Each recording shows its **verse coverage**: how many of the hymn's real verses the artist actually sings.

```
Christmas Hymns/
├── PLAN.md                      ← this file
├── data/christmas-hymns.json    ← source of truth (hymns, verses, links, recordings)
└── scripts/coverage.mjs         ← validates the data and computes coverage
```

---

## 1. Scope: what "all the Christmas hymns" means

"All" needs a test we can defend, or the list never ends. Proposed rule:

- **In scope:** congregational hymns and carols whose text and tune are in the public domain (US: published before 1929), and that are filed under Advent, Christmas or Epiphany in at least 3 hymnals indexed on Hymnary.org.
- **Out of scope:** secular holiday songs ("White Christmas", "Jingle Bells") and copyrighted modern worship songs. Sing Your Part also targets public-domain hymns, so this keeps both link sets consistent.
- **Seasons:** `advent`, `christmas`, `epiphany`. The site filters by season.

The seed file has **27 hymns**. Backlog to add next: Of the Father's Love Begotten · Good King Wenceslas · The Holly and the Ivy · Coventry Carol · I Saw Three Ships · Christians, Awake · All My Heart This Night Rejoices · From Heaven Above · Savior of the Nations, Come · There's a Song in the Air · Love Came Down at Christmas · See Amid the Winter's Snow · Hark, the Glad Sound · Watchman, Tell Us of the Night · Break Forth, O Beauteous Heavenly Light · Sing We Now of Christmas.

---

## 2. Data model (in `data/christmas-hymns.json`)

The `meta` block at the top of the file holds the full rules. The key decisions:

| Decision | Why |
|---|---|
| **Verses have stable ids** (`"truly-he-taught"`), not just numbers | Hymnals order and pick stanzas differently (e.g. O Come, O Come, Emmanuel). Ids keep a recording's coverage correct whichever hymnal you number from. |
| **`core` vs optional verses** | Coverage is measured against the verses most hymnals print. Singing a rare verse (Longfellow's Civil War stanzas) counts as a bonus, and leaving one out doesn't lower the score. |
| **Coverage is computed, never stored by hand** | Curators record *which* verses were sung. The script works out the percentage, so fixing a hymn's verse list updates every recording at once. |
| **`partial_verses`** | A stanza counts as partial when at least half its lines are sung, and is worth 0.5. |
| **`added_material`** | New bridges, rewritten lines or other songs mixed in are recorded but never count toward coverage. |
| **Medleys** | One entry under the main hymn, with `also_covers`. Verses from the other hymn are written `"angels-we-have-heard:on-high"`. |
| **Instrumentals** | Listed with status `instrumental` and no coverage score. |
| **Status levels** | `unreviewed → suggested → verified → double_verified`. The site shows a coverage number only for `verified` and `double_verified`. |
| **Evidence** | `verified` must record how it was checked (`{"method": "listened", "source": "<album or stream url>", "date": "..."}`). The script fails without it. |

**Coverage formula:** `(core verses fully sung + 0.5 × core verses partly sung) ÷ core verse count`, shown as "2 of 3 verses" plus a small bar.

**Lyrics:** the file stores only each stanza's first line. These texts are all public domain, but we still link out to Hymnary.org for the full text and never store recording-specific lyric transcriptions. Lyric transcriptions on lyrics sites are licensed, and we don't need them, because coverage only needs verse ids.

Run `node scripts/coverage.mjs` to validate. Add `--emit site-data.json` to write the build-ready file with coverage filled in.

---

## 3. Website

### Stack
- **Astro** (static output), with the JSON imported at build time. There's no runtime database, the pages are fast, and SEO is good.
- Search and filter on the client: a small Fuse.js index built from the data, or Pagefind.
- Host on **Cloudflare Pages** or **Vercel**. Both deploy on every push to `main`.

### Pages
1. **Home / hymn index:** searchable list of hymns showing title, season badge, first line, number of recordings, and the best verified coverage. Filters: season, "has Sing Your Part link", "has verified recordings".
2. **Hymn page** (`/hymns/silent-night`)
   - Header: title, other titles, text author/translator and year, tune name, composer and year.
   - Buttons: **Read all verses** (Hymnary.org) · **Practice your part** (Sing Your Part deep link).
   - **Verses panel:** numbered first lines, with optional verses marked.
   - **Recordings table:** artist, recording, album and year, coverage bar, and verse chips showing exactly which stanzas are sung (●) or partly sung (◐). Sorted by coverage, then year. Unreviewed recordings appear below the scored ones as "coverage not yet checked".
   - "Suggest a recording / correct coverage" link (see §4).
3. **Artist page** (`/artists/mariah-carey`): every hymn that artist recorded, with coverage. Built from the data, so no extra curation.
4. **"Most complete" page:** recordings that sing every core verse, by hymn. Good for sharing, and it shows why the project exists.
5. **About / methodology:** the coverage rules from `meta`, written in plain language.

### Build pipeline
`coverage.mjs` validates, then `--emit` writes `site-data.json`, then Astro builds static pages. Validation runs in CI on every pull request, so bad data can't merge.

### Milestones
| Phase | Deliverable |
|---|---|
| 1 | Astro skeleton, hymn index and hymn pages from the seed JSON, deployed to a preview URL |
| 2 | Recordings table with coverage chips, artist pages, search and filters |
| 3 | Contribution flow (issue form and PR checks), methodology page |
| 4 | Discovery automation (§4) running on a weekly schedule each season |

---

## 4. Curating verse coverage over time

There are two separate jobs: **finding recordings** and **working out which verses they sing**. The first can be mostly automated. The second needs ears or licensed lyrics, so the aim is to make the human part fast and to put it on the recordings people actually search for.

### Pipeline

```
 DISCOVER ──► TRIAGE ──► MEASURE ──► REVIEW ──► PUBLISH
 (bots)       (rank)     (suggest)   (human)    (CI + deploy)
```

### 4.1 Discover new recordings (automated)
- **MusicBrainz Works API** (free, open data). Each hymn is a *work*, and recordings are linked to the work, so one query per hymn returns the known recordings with artist, release and year. Store each hymn's MusicBrainz work id in the data file. Rate limit: 1 request per second, with a User-Agent header.
- **Spotify / Apple Music catalog search** by title variants, run weekly from October through January. This catches new seasonal releases before MusicBrainz has them. A popularity score comes back too.
- **Implementation:** a scheduled GitHub Action (or Cloudflare Worker cron) compares results with existing `recordings` and opens a pull request adding new entries as `unreviewed`. A person merges after a quick check that it's the right song, which also filters out the secular songs that share a title.

### 4.2 Triage: what to review first
- Rank `unreviewed` recordings by **popularity** (streaming popularity or listener counts) × **hymn traffic** (site analytics).
- Review the top 5 per hymn each season before anything else. The long tail can stay `unreviewed` indefinitely without hurting the site.

### 4.3 Measure: which verses are sung
Options, from most to least automated:

| Option | How it works | Trade-offs |
|---|---|---|
| **A. Licensed lyrics match** | Fetch the recording's lyrics from a licensed provider API (Musixmatch, LyricFind). Fuzzy-match each line against the hymn's stanza text and output suggested `verses_sung`. Store only the verse ids, never the lyrics. | Fast and accurate when lyrics exist. Needs a paid API and must follow its terms. Sometimes lyric entries are copied from the hymnal rather than from the recording, so the result stays a **suggestion**. |
| **B. Speech-to-text on audio** | Run Whisper locally on audio the curator legally owns, then align the transcript to the stanza text and suggest verse ids with timestamps. | Works for any recording you own and gives timestamps as evidence. Struggles with dense harmony and heavy reverb. 30-second previews are too short to be useful. |
| **C. Curator listening tool** | A small CLI or web form that plays the track while you tick verse checkboxes (sung / partial / skipped) and records timestamps. About 3–4 minutes per song. | The most reliable option and needs no API. The only cost is time. |
| **D. Crowdsourcing** | A "correct this" button on each recording opens a **GitHub issue form** with verse checkboxes plus an evidence field (timestamp or link). A bot turns accepted issues into a PR. | Scales with interest, so popular songs get covered first. Needs moderation. Two matching submissions can promote a recording straight to `double_verified`. |
| **E. Artist / label outreach** | Ask artists or labels which stanzas they used, or take it from liner notes. | Authoritative but slow. Worth doing only for high-traffic recordings. |

**Recommendation:** **C + D now, A or B later.** Build the curator listening tool and the GitHub issue form in phase 3. Add option A (licensed lyrics) or option B (local Whisper) as the **suggest** step once the catalog grows past a few hundred recordings. Automated output always lands as `suggested`, and a person promotes it to `verified`.

### 4.4 Review rules
- `verified` needs a curator and evidence. `double_verified` needs a second independent curator. Shown on the site as a checkmark.
- If a hymn's verse list changes, the script flags affected recordings for a re-check, because coverage is computed from verse ids.
- Store `last_checked` and re-check recordings that get remastered or re-recorded under the same title.

### 4.5 Seasonal rhythm
| When | Work |
|---|---|
| **Sep–Oct** | Add backlog hymns, confirm verse texts (`text_status: draft → final`), confirm Sing Your Part links |
| **Nov** | Discovery bot runs weekly. Review sprint on the top recordings per hymn. |
| **Dec** | Peak traffic. Handle crowd corrections daily and keep the site stable. |
| **Jan** | Catch late releases, pull analytics, choose next year's priorities |

### 4.6 When to move off a single JSON file
A single file is right for now: you can diff and review it, and it needs no backend. Change course when:
- **More than ~500 recordings:** split into `data/hymns/<id>.json` plus `data/recordings/<hymn-id>.json`. Same schema, smaller diffs.
- **Steady crowd submissions:** put a queue in front of git. A Cloudflare Worker + D1 (or Supabase) stores submissions, a moderator approves them, and approval opens the PR. Git stays the source of truth.

---

## 5. Known gaps in the seed data (to-do)

1. **Sing Your Part links (done, 2026-12-09).** Each hymn now lists every hymnal in the app that has it: Trinity Psalter Hymnal (2018), Hymns of Grace (2015) and Trinity Hymnal (1961). All links were opened and checked. Six Hymns of Grace entries show a copyright-permission notice in the app and are hidden. The site lets visitors choose a hymnal and remembers their choice.
2. **No Sing Your Part link yet:** The First Noel (only in Hymns of Grace, which is blocked) and In the Bleak Midwinter. Check the app's other hymnals, such as Cantus Christi and the Treasury of Psalms and Hymns, if their indexes turn up.
3. **Full-verse links:** Silent Night points to its Hymnary.org text page. The other 26 use a Hymnary search link (`full_verses_status: "search"`) until they're switched to the canonical text page.
4. **Verse lists are `text_status: "draft"`.** Check each hymn's stanzas and core/optional choices against Hymnary.org before showing coverage.
5. **23 recordings are seeded and all are `unreviewed`.** Album and year are also unconfirmed. Coverage is blank until someone checks it. That is deliberate, so the site never shows a guessed number.

## 6. Next steps checklist
- [ ] `npm create astro@latest` in this folder; import `data/christmas-hymns.json`
- [ ] Hymn index and hymn pages; deploy a preview
- [ ] Confirm Sing Your Part links (gap 1) and search for the missing 9 (gap 2)
- [ ] Finalize verse lists (gap 4)
- [ ] Review the top recordings with the listening checklist and record evidence
- [ ] CI: run `node scripts/coverage.mjs` on every PR
- [ ] Phase 3 contribution flow; phase 4 discovery bot
