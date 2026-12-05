// Pulls the latest Medium posts and Instagram photos into data/*.json.
// Runs daily in GitHub Actions (see .github/workflows/deploy.yml) and can be run locally:
//   node scripts/fetch-feeds.mjs
// Instagram needs an IG_TOKEN environment variable (see README). Without it,
// the existing data/instagram.json is left alone.
import { writeFile, readFile } from "node:fs/promises";

const MEDIUM_USER = "nikhilkanthi";
const POSTS = 3;
const PHOTOS = 9;

const decode = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
   .replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
const pick = (xml, tag) => {
  const m = xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return m ? m[1].trim() : "";
};

async function medium() {
  const res = await fetch(`https://medium.com/feed/@${MEDIUM_USER}`, { headers: { "User-Agent": "Mozilla/5.0 (personal-site feed fetch)" } });
  if (!res.ok) throw new Error(`Medium feed returned ${res.status}`);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, POSTS).map(([, it]) => {
    const html = pick(it, "content:encoded");
    const img = (html.match(/<img[^>]+src="([^"]+)"/) || [])[1] || "";
    // First real paragraph, tags stripped, as the excerpt.
    const paras = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, "")).trim()).filter((p) => p.length > 40);
    let excerpt = paras[0] || "";
    if (excerpt.length > 240) excerpt = excerpt.slice(0, 240).replace(/\s+\S*$/, "") + "…";
    return {
      title: decode(pick(it, "title")),
      url: pick(it, "link").split("?")[0],
      date: new Date(pick(it, "pubDate")).toISOString().slice(0, 10),
      image: img,
      excerpt,
    };
  });
  await writeFile("data/medium.json", JSON.stringify({ updated: new Date().toISOString(), profile: `https://medium.com/@${MEDIUM_USER}`, posts: items }, null, 2));
  console.log(`Medium: ${items.length} posts`);
}

async function instagram() {
  // Pasted tokens often pick up quotes, spaces or a trailing newline.
  const token = (process.env.IG_TOKEN || "").trim().replace(/^["']+|["']+$/g, "").replace(/\s+/g, "");
  if (!token) { console.log("Instagram: no IG_TOKEN set, keeping existing data/instagram.json"); return; }
  // Safe diagnostics: token type prefix and length only, never the token.
  const kind = token.startsWith("IG") ? "Instagram-login" : token.startsWith("EAA") ? "Facebook-login" : "unrecognized";
  console.log(`Instagram: token type ${kind} (starts "${token.slice(0, 3)}", ${token.length} chars, raw secret ${process.env.IG_TOKEN.length} chars)`);

  // Never send a token that isn't from Meta (e.g. a GitHub token pasted by mistake) to Meta's servers.
  if (kind === "unrecognized") throw new Error("Instagram: IG_TOKEN doesn't look like a Meta token (expected it to start with IG or EAA). Re-copy it from the Meta dashboard.");

  const fields = "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp";
  let res;
  if (kind === "Facebook-login") {
    // Facebook-style token: find the Instagram account linked through a Page, then read its media.
    const pages = await (await fetch(`https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account&access_token=${token}`)).json();
    const igId = pages.data?.find((p) => p.instagram_business_account)?.instagram_business_account.id;
    if (!igId) throw new Error(`Instagram: no Instagram account found for this Facebook token: ${JSON.stringify(pages.error || pages)}`);
    res = await fetch(`https://graph.facebook.com/v21.0/${igId}/media?fields=${fields}&limit=25&access_token=${token}`);
  } else {
    // Extend the long-lived token's 60-day life every time this runs.
    await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`).catch(() => {});
    res = await fetch(`https://graph.instagram.com/me/media?fields=${fields}&limit=25&access_token=${token}`);
  }
  if (!res.ok) throw new Error(`Instagram API returned ${res.status}: ${await res.text()}`);
  const { data } = await res.json();
  const photos = data
    .filter((m) => m.media_type !== "VIDEO" || m.thumbnail_url)
    .slice(0, PHOTOS)
    .map((m) => ({ src: m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url, url: m.permalink, caption: (m.caption || "").split("\n")[0].slice(0, 120), date: m.timestamp.slice(0, 10) }));
  // Instagram image URLs expire after a few days, so the site is rebuilt daily.
  const prev = JSON.parse(await readFile("data/instagram.json", "utf8").catch(() => "{}"));
  await writeFile("data/instagram.json", JSON.stringify({ ...prev, updated: new Date().toISOString(), photos }, null, 2));
  console.log(`Instagram: ${photos.length} photos`);
}

let failed = false;
for (const job of [medium, instagram]) {
  try { await job(); } catch (e) { failed = true; console.error(e.message); }
}
// A feed failure should not take the site down: the last good JSON stays in place.
if (failed) console.error("One feed failed; publishing with the last saved data.");
