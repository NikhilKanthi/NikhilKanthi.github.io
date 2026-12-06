// Builds the site's data files:
//   data/medium.json     every post in the Medium feed (home shows 3, writing.html shows all)
//   data/instagram.json  the whole Instagram feed (home shows 9, photos.html pages through all)
//   data/featured.json   the hand-picked photos in img/featured/ (rotation on photos.html)
//   data/books.json      this year's tab of the Reading Hub sheet (books.html)
// Runs every morning in GitHub Actions (.github/workflows/deploy.yml). Locally:
//   node scripts/fetch-feeds.mjs
// Instagram needs the IG_TOKEN environment variable; without it data/instagram.json is left alone.
import { writeFile, readFile, readdir } from "node:fs/promises";

const MEDIUM_USER = "nikhilkanthi";
// @nikhilandcamera's Instagram account ID (from the Meta dashboard; not a secret).
const IG_USER_ID = "17841415556543328";
const IG_MAX = 1000; // safety cap on how many posts to pull
// The Reading Hub's 2026 tab, published to the web (File → Share → Publish to web), read as a plain
// table so cell colours come through. Each January: publish the new year's tab, then paste its
// link here in this form: …/pubhtml/sheet?headers=false&gid=<the tab's gid>
const BOOKS_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRM31q8FHbO2WjMWozq0P5fvqlrlc_bf6KAy1n6FMADxqd_ev_hrpov1lpuiqnTPNQ7Jgbt7sEQY6h5/pubhtml/sheet?headers=false&gid=355209892";
const BOOKS_YEAR = 2026;

const decode = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
   .replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
const pick = (xml, tag) => {
  const m = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return m ? m[1].trim() : "";
};
const clip = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s);

async function medium() {
  const res = await fetch(`https://medium.com/feed/@${MEDIUM_USER}`, { headers: { "User-Agent": "Mozilla/5.0 (personal-site feed fetch)" } });
  if (!res.ok) throw new Error(`Medium feed returned ${res.status}`);
  const xml = await res.text();
  const posts = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const html = pick(it, "content:encoded");
    const image = (html.match(/<img[^>]+src="([^"]+)"/) || [])[1] || "";
    const paras = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)]
      .map((m) => decode(m[1].replace(/<[^>]+>/g, "")).trim())
      .filter((p) => p.length > 40);
    // Opening paragraphs, up to ~700 characters, for the big writing page.
    let intro = "";
    for (const p of paras) {
      if (intro.length >= 350 && intro.length + p.length > 700) break;
      intro += (intro ? "\n\n" : "") + p;
    }
    const words = decode(html.replace(/<[^>]+>/g, " ")).split(/\s+/).filter(Boolean).length;
    return {
      title: decode(pick(it, "title")),
      url: pick(it, "link").split("?")[0],
      date: new Date(pick(it, "pubDate")).toISOString().slice(0, 10),
      image,
      excerpt: clip(paras[0] || "", 240),
      intro: clip(intro, 900),
      minutes: Math.max(1, Math.round(words / 230)),
      tags: [...it.matchAll(/<category>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/category>/g)].map((m) => decode(m[1]).replace(/-/g, " ")),
    };
  });
  await writeFile("data/medium.json", JSON.stringify({ updated: new Date().toISOString(), profile: `https://medium.com/@${MEDIUM_USER}`, posts }, null, 2));
  console.log(`Medium: ${posts.length} posts`);
}

async function instagram() {
  // Pasted tokens often pick up quotes, spaces or a trailing newline.
  const token = (process.env.IG_TOKEN || "").trim().replace(/^["']+|["']+$/g, "").replace(/\s+/g, "");
  if (!token) { console.log("Instagram: no IG_TOKEN set, keeping existing data/instagram.json"); return; }
  // Never send a token that isn't from Meta (e.g. a GitHub token pasted by mistake) to Meta's servers.
  if (!/^(IG|EAA)/.test(token)) throw new Error("Instagram: IG_TOKEN doesn't look like a Meta token (expected it to start with IG or EAA). Re-copy it from the Meta dashboard.");

  const fields = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";
  // Meta's "Unified login" issues Facebook-style (EAA…) tokens, read through graph.facebook.com.
  // Instagram-login (IG…) tokens use graph.instagram.com and can be refreshed for another 60 days.
  let url;
  if (token.startsWith("EAA")) {
    url = `https://graph.facebook.com/v21.0/${IG_USER_ID}/media?fields=${fields}&limit=100&access_token=${token}`;
  } else {
    await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`).catch(() => {});
    url = `https://graph.instagram.com/me/media?fields=${fields}&limit=100&access_token=${token}`;
  }

  // Follow Meta's "next page" links until the whole feed is in.
  const media = [];
  while (url && media.length < IG_MAX) {
    const res = await fetch(url);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Instagram API returned ${res.status}: ${body.error?.message || ""}`);
    media.push(...(body.data || []));
    url = body.paging?.next;
  }

  const photos = media
    .filter((m) => m.media_type !== "VIDEO" || m.thumbnail_url)
    .map((m) => ({
      src: m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url,
      url: m.permalink,
      caption: (m.caption || "").split("\n")[0].slice(0, 160),
      date: m.timestamp.slice(0, 10),
    }));
  // Instagram image URLs expire after a few days, which is why the site rebuilds daily.
  const prev = JSON.parse(await readFile("data/instagram.json", "utf8").catch(() => "{}"));
  await writeFile("data/instagram.json", JSON.stringify({ ...prev, updated: new Date().toISOString(), photos }, null, 2));
  console.log(`Instagram: ${photos.length} photos`);
}

// Lists the photos in img/featured/ (added with scripts/add-featured.sh), newest first.
async function featured() {
  const files = (await readdir("img/featured").catch(() => []))
    .filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f))
    .sort()
    .reverse();
  const thumbs = new Set(await readdir("img/featured/thumbs").catch(() => []));
  // Written by scripts/sync-featured.py from the original file names.
  const captions = JSON.parse(await readFile("data/featured-captions.json", "utf8").catch(() => "{}"));
  const photos = files.map((f) => ({
    src: `img/featured/${f}`,
    ...(thumbs.has(f) ? { thumb: `img/featured/thumbs/${f}` } : {}),
    ...(captions[f] ? { caption: captions[f] } : {}),
    // "2026-12-05-chicago-river-at-dusk.jpg" → "Chicago river at dusk"
    alt: captions[f] || (/(^|[-_])(dsc|img|_?mg|dji)[-_]?\d+/i.test(f) ? "Photograph by Nikhil Kanthi" : f.replace(/\.[^.]+$/, "").replace(/^\d{4}-\d{2}-\d{2}-?/, "").replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()) || "Photograph by Nikhil Kanthi"),
  }));
  await writeFile("data/featured.json", JSON.stringify({ photos }, null, 2));
  console.log(`Featured: ${photos.length} photos`);
}

// Reads the published tab as a plain HTML table (unlike CSV, it keeps cell colours),
// returning each row as [{ text, bg }] cells.
async function readSheetTable(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Books sheet returned ${res.status}`);
  const page = await res.text();
  const bgOf = {};
  for (const m of page.matchAll(/\.(s\d+)\{[^}]*?background-color:(#[0-9a-fA-F]{6})/g)) bgOf[m[1]] = m[2].toLowerCase();
  return [...page.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, tr]) =>
    [...tr.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map(([, attrs, inner]) => ({
      text: decode(inner.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "")).trim(),
      bg: bgOf[(attrs.match(/class="(s\d+)"/) || [])[1]] || "",
    })));
}

// True for blue shades (hue roughly 190–250°, clearly saturated), so a slightly different blue still counts.
function isBlue(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex || "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (max !== b || d < 0.25) return false;
  const hue = 60 * ((r - g) / d + 4);
  return hue >= 190 && hue <= 250;
}

async function books() {
  const rows = await readSheetTable(BOOKS_URL);
  const h = rows.findIndex((r) => r.some((c) => c.text === "Title"));
  if (h < 0) throw new Error("Books sheet: no header row with a Title column");
  const col = (name) => rows[h].findIndex((c) => c.text.toLowerCase().startsWith(name));
  const C = { title: col("title"), author: col("author"), color: col("color"), published: col("year published"),
    summary: col("summary"), genre: col("genre"), kind: col("f/") };
  if (C.color < 0) throw new Error("Books sheet: no Color column");

  // Summaries, categories and series live in data/book-notes.json; a "Summary" column in the sheet wins.
  const notes = JSON.parse(await readFile("data/book-notes.json", "utf8").catch(() => "{}"));
  const noteFor = (t) => (notes.books || {})[t] || {};
  const seriesOf = (t) => Object.entries(notes.series || {}).find(([, s]) => s.order.includes(t));
  // Reuse covers found on earlier runs so Open Library is only asked about new books.
  const prev = JSON.parse(await readFile("data/books.json", "utf8").catch(() => "{}"));
  const known = new Map((prev.books || []).map((b) => [`${b.title}|${b.author}`, { cover: b.cover }]));

  // Without a category in book-notes.json, fall back on the sheet's own columns.
  const guessCategory = (genre, kind) => {
    if (/science fiction|sci-?fi/i.test(genre)) return "Science Fiction";
    if (/fantasy/i.test(genre)) return "Fantasy";
    if (/^bio$/i.test(kind) || /memoir|biograph/i.test(genre)) return "Biography";
    if (/^(pd|pr)$/i.test(kind)) return "Personal Development";
    if (/history/i.test(genre)) return "History";
    return /^f$/i.test(kind) ? "General Fiction" : "General Non-Fiction";
  };

  const all = [];
  for (const r of rows.slice(h + 1)) {
    const cell = (i) => (i >= 0 && r[i] ? r[i].text : "");
    const title = cell(C.title);
    if (!title) continue;
    all.push({ title, author: cell(C.author), published: cell(C.published), summary: cell(C.summary),
      genre: cell(C.genre), kind: cell(C.kind), blue: isBlue(r[C.color] && r[C.color].bg) });
  }
  // Blue = a book I really appreciated. A series counts as a whole: if any book in it is blue,
  // every book of that series read this year is shown, in series order.
  const likedSeries = new Set(all.filter((b) => b.blue).map((b) => (seriesOf(b.title) || [])[0]).filter(Boolean));

  const list = [];
  for (const [i, b] of all.entries()) {
    const ser = seriesOf(b.title);
    if (!b.blue && !(ser && likedSeries.has(ser[0]))) continue;
    const note = noteFor(b.title);
    const found = known.get(`${b.title}|${b.author}`) ?? (await lookUp(b.title, b.author));
    list.push({
      title: b.title, author: b.author, cover: found.cover || "",
      published: b.published, // only the sheet's own year: Open Library's years proved unreliable
      summary: b.summary || note.summary || "",
      category: note.category || (ser && ser[1].category) || guessCategory(b.genre, b.kind),
      series: ser ? ser[0] : "", seriesIndex: ser ? ser[1].order.indexOf(b.title) : -1,
      readOrder: i,
    });
  }
  // Series intros go on the first book of the series shown.
  for (const [name, ser] of Object.entries(notes.series || {})) {
    const first = list.filter((b) => b.series === name).sort((a, b) => a.seriesIndex - b.seriesIndex)[0];
    if (first && ser.intro) first.intro = ser.intro;
  }
  await writeFile("data/books.json", JSON.stringify({ updated: new Date().toISOString(), year: BOOKS_YEAR, read: all.length,
    categoryOrder: notes.categoryOrder || [], books: list }, null, 2));
  const missing = list.filter((b) => !b.summary).map((b) => b.title);
  console.log(`Books: ${list.length} shown of ${all.length} read${missing.length ? `; no summary yet for: ${missing.join(", ")}` : ""}`);
}

// Looks up a cover on Open Library (free, no key).
async function lookUp(title, author) {
  const clean = title.split(":")[0].trim();
  for (const q of [`title=${encodeURIComponent(clean)}&author=${encodeURIComponent(author)}`, `q=${encodeURIComponent(clean + " " + author)}`]) {
    try {
      const r = await fetch(`https://openlibrary.org/search.json?${q}&limit=10&fields=cover_i,author_name`, { headers: { "User-Agent": "personal-site books page" } });
      const j = await r.json();
      // Only trust a match whose author shares the last name in the sheet (avoids e.g. Dostoevsky's The Idiot for Batuman's).
      const last = author.split(/[,&]/)[0].trim().split(/\s+/).pop().toLowerCase();
      const hit = (j.docs || []).find((d) => d.cover_i && (!last || (d.author_name || []).some((a) => a.toLowerCase().includes(last))));
      if (hit) return { cover: `https://covers.openlibrary.org/b/id/${hit.cover_i}-L.jpg` };
    } catch {}
  }
  return { cover: "" };
}

let failed = false;
for (const job of [medium, instagram, featured, books]) {
  try { await job(); } catch (e) { failed = true; console.error(e.message); }
}
// A feed failure should not take the site down: the last good data stays in place.
if (failed) console.error("One feed failed; publishing with the last saved data.");
