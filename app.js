// Renders previews of the live feeds (full versions: photos.html, writing.html). data/*.json is refreshed daily by GitHub Actions
// (scripts/fetch-feeds.mjs), so the page always shows the latest posts and photos.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const load = (path) => fetch(path, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

load("data/medium.json").then((feed) => {
  const posts = (feed?.posts ?? []).slice(0, 3);
  if (!posts.length) { $("posts").innerHTML = `<p class="empty">Essays live on <a href="https://medium.com/@nikhilkanthi">Medium</a>.</p>`; return; }
  $("posts").innerHTML = posts.map((p, i) => `
    <a class="post ${i === 0 ? "post-lead" : ""}" href="${esc(p.url)}">
      ${p.image ? `<div class="post-img"><img loading="lazy" src="${esc(p.image)}" alt="" /></div>` : ""}
      <div class="post-body">
        <time>${esc(fmtDate(p.date))}</time>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.excerpt)}</p>
        <span class="read">Read on Medium →</span>
      </div>
    </a>`).join("");
});

// The one photo tagged "Home" in Finder (scripts/sync-featured.py), shown large above the feed.
load("data/home.json").then((home) => {
  if (!home || !home.src) return;
  const fig = $("home-photo");
  fig.innerHTML = `<img src="${esc(home.src)}" alt="${esc(home.alt || "Photograph by Nikhil Kanthi")}" />`;
  fig.hidden = false;
});

load("data/instagram.json").then((feed) => {
  const photos = (feed?.photos ?? []).slice(0, 9);
  const profile = feed?.profile ?? "https://www.instagram.com/nikhilandcamera/";
  if (!photos.length) {
    $("photo-grid").outerHTML = `
      <a class="ig-card" href="${esc(profile)}">
        <span class="ig-handle">@${esc(feed?.handle ?? "nikhilandcamera")}</span>
        <span>See my latest photographs on Instagram →</span>
      </a>`;
    return;
  }
  $("photo-grid").innerHTML = photos.map((p) => `
    <a href="${esc(p.url)}" title="${esc(p.caption)}"><img loading="lazy" src="${esc(p.src)}" alt="${esc(p.caption || "Photograph by Nikhil Kanthi")}" /></a>`).join("");
});
