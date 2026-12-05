// Pulls the latest Medium posts and Instagram photos into data/*.json.
// Runs daily in GitHub Actions (see .github/workflows/deploy.yml) and can be run locally:
//   node scripts/fetch-feeds.mjs
// Instagram needs an IG_TOKEN environment variable (see README). Without it,
// the existing data/instagram.json is left alone.
import { writeFile, readFile } from "node:fs/promises";

const MEDIUM_USER = "nikhilkanthi";
const POSTS = 3;
const PHOTOS = 9;
// @nikhilandcamera's Instagram account ID (shown in the Meta dashboard; not a secret).
const IG_USER_ID = "17841415556543328";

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
    res = await facebookStyleMedia(token, fields);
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

// Facebook-style (EAA…) tokens, e.g. from Meta's "Unified login": work out which Instagram
// account the token may read, then try each endpoint Meta might serve its media from.
// Logs only statuses and Meta's error messages, never the token.
async function facebookStyleMedia(token, fields) {
  const get = async (url) => {
    const r = await fetch(`${url}${url.includes("?") ? "&" : "?"}access_token=${token}`);
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  };
  const errOf = (x) => x.body?.error?.message || JSON.stringify(x.body).slice(0, 160);
  const ids = new Set([IG_USER_ID]);

  // 1. Ask Meta what this token is allowed to touch; Instagram scopes list the account ids.
  const dbg = await get(`https://graph.facebook.com/v21.0/debug_token?input_token=${token}`);
  if (dbg.ok) {
    const d = dbg.body.data || {};
    console.log(`Instagram: token scopes = ${(d.scopes || []).join(", ")}`);
    for (const g of d.granular_scopes || []) if (/instagram/.test(g.scope)) (g.target_ids || []).forEach((id) => ids.add(id));
    if (d.user_id) ids.add(d.user_id);
  } else console.log(`Instagram: debug_token ${dbg.status}: ${errOf(dbg)}`);

  // 2. The token's own identity, and any Pages with linked Instagram accounts.
  const me = await get(`https://graph.facebook.com/v21.0/me?fields=id`);
  if (me.ok && me.body.id) ids.add(me.body.id); else console.log(`Instagram: /me ${me.status}: ${errOf(me)}`);
  const perms = await get(`https://graph.facebook.com/v21.0/me/permissions`);
  console.log(`Instagram: granted permissions = ${(perms.body.data || []).filter((x) => x.status === "granted").map((x) => x.permission).join(", ") || errOf(perms)}`);
  const pages = await get(`https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account`);
  console.log(`Instagram: Facebook Pages found = ${(pages.body.data || []).length}`);
  // Instagram accounts attached to a business portfolio the user belongs to.
  const biz = await get(`https://graph.facebook.com/v21.0/me/businesses?fields=id`);
  console.log(`Instagram: business portfolios found = ${(biz.body.data || []).length}${biz.ok ? "" : " (" + errOf(biz) + ")"}`);
  for (const b of biz.body.data || []) {
    for (const edge of ["owned_instagram_accounts", "instagram_business_accounts", "instagram_accounts"]) {
      const r = await get(`https://graph.facebook.com/v21.0/${b.id}/${edge}?fields=id,username`);
      console.log(`Instagram: portfolio ${edge} → ${r.ok ? (r.body.data || []).length + " account(s)" : r.status + " " + errOf(r)}`);
      for (const a of r.body.data || []) ids.add(a.id);
    }
  }
  for (const p of pages.body.data || []) if (p.instagram_business_account) ids.add(p.instagram_business_account.id);

  // 3. Try media on each candidate, on both hosts, plus the token's own /me/media.
  const attempts = [
    ...[...ids].flatMap((id) => [`https://graph.facebook.com/v21.0/${id}/media`, `https://graph.instagram.com/${id}/media`]),
    `https://graph.facebook.com/v21.0/me/media`,
    `https://graph.instagram.com/me/media`,
  ];
  for (const base of attempts) {
    const r = await fetch(`${base}?fields=${fields}&limit=25&access_token=${token}`);
    if (r.ok) { console.log(`Instagram: media found via ${base.replace(/\d{6,}/, "<id>")}`); return r; }
    console.log(`Instagram: ${base.replace(/\d{6,}/, "<id>")} → ${r.status}: ${((await r.json().catch(() => ({}))).error || {}).message || ""}`);
  }
  throw new Error("Instagram: no endpoint returned media for this token (see attempts above).");
}

let failed = false;
for (const job of [medium, instagram]) {
  try { await job(); } catch (e) { failed = true; console.error(e.message); }
}
// A feed failure should not take the site down: the last good JSON stays in place.
if (failed) console.error("One feed failed; publishing with the last saved data.");
