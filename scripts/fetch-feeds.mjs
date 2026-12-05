// Builds the site's data files:
//   data/medium.json     every post in the Medium feed (home shows 3, writing.html shows all)
//   data/instagram.json  the whole Instagram feed (home shows 9, photos.html pages through all)
//   data/featured.json   the hand-picked photos in img/featured/ (rotation on photos.html)
// Runs every morning in GitHub Actions (.github/workflows/deploy.yml). Locally:
//   node scripts/fetch-feeds.mjs
// Instagram needs the IG_TOKEN environment variable; without it data/instagram.json is left alone.
import { writeFile, readFile, readdir } from "node:fs/promises";

const MEDIUM_USER = "nikhilkanthi";
// @nikhilandcamera's Instagram account ID (from the Meta dashboard; not a secret).
const IG_USER_ID = "17841415556543328";
const IG_MAX = 1000; // safety cap on how many posts to pull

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

let failed = false;
for (const job of [medium, instagram, featured]) {
  try { await job(); } catch (e) { failed = true; console.error(e.message); }
}
// A feed failure should not take the site down: the last good data stays in place.
if (failed) console.error("One feed failed; publishing with the last saved data.");
