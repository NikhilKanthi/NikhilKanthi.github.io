// Writing page: renders data/medium.json as a magazine-style index.
(function () {
  var DEFAULT_PROFILE = "https://medium.com/@nikhilkanthi";
  var feed = document.getElementById("wr-feed");
  var profileLink = document.getElementById("wr-profile");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  // Only allow http(s) links/images through.
  function safeUrl(u) {
    u = String(u || "").trim();
    return /^https?:\/\//i.test(u) ? u : "";
  }
  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || "");
    if (!m) return "";
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return dt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  }
  function paragraphs(text) {
    return String(text || "").split(/\n\s*\n/).map(function (p) { return p.trim(); })
      .filter(Boolean).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
  }
  function meta(p) {
    var bits = [];
    var date = fmtDate(p.date);
    if (date) bits.push('<time datetime="' + esc(p.date) + '">' + esc(date) + "</time>");
    var mins = parseInt(p.minutes, 10);
    if (mins > 0) bits.push("<span>" + mins + " min read</span>");
    if (!bits.length) return "";
    return '<p class="wr-meta">' + bits.join('<span class="wr-dot" aria-hidden="true">·</span>') + "</p>";
  }
  function tags(p) {
    if (!Array.isArray(p.tags) || !p.tags.length) return "";
    return '<ul class="wr-tags">' + p.tags.slice(0, 5).map(function (t) {
      return "<li>" + esc(t) + "</li>";
    }).join("") + "</ul>";
  }
  function image(p, url, eager) {
    var src = safeUrl(p.image);
    var inner = src
      ? '<img src="' + esc(src) + '" alt="" ' + (eager ? 'fetchpriority="high"' : 'loading="lazy"') + ' decoding="async" />'
      : "";
    var cls = "wr-img" + (src ? "" : " wr-img-ph");
    return '<a class="' + cls + '" href="' + esc(url) + '" tabindex="-1" aria-hidden="true">' +
      (inner || esc((p.title || "N").trim().charAt(0))) + "</a>";
  }
  function body(p) { return p.intro || p.excerpt || ""; }

  function lead(p, profile) {
    var url = safeUrl(p.url) || profile;
    return '<article class="wr-lead">' + image(p, url, true) +
      '<div class="wr-lead-text">' + meta(p) +
      '<h2 class="wr-hl"><a href="' + esc(url) + '">' + esc(p.title) + "</a></h2>" +
      tags(p) +
      '<div class="wr-body">' + paragraphs(body(p)) + "</div>" +
      '<a class="wr-cta-big" href="' + esc(url) + '">Continue reading on Medium →</a>' +
      "</div></article>";
  }
  function row(p, profile) {
    var url = safeUrl(p.url) || profile;
    return '<article class="wr-row">' + image(p, url, false) +
      "<div>" + meta(p) + tags(p) +
      '<h3 class="wr-hl"><a href="' + esc(url) + '">' + esc(p.title) + "</a></h3>" +
      '<div class="wr-body">' + paragraphs(body(p)) + "</div>" +
      '<a class="wr-cta" href="' + esc(url) + '">Read on Medium →</a>' +
      "</div></article>";
  }
  function endCard(profile, kicker, title, sub) {
    return '<a class="wr-end" href="' + esc(profile) + '">' +
      '<span class="wr-end-k">' + esc(kicker) + "</span>" +
      '<span class="wr-end-t">' + esc(title) + "</span>" +
      '<span class="wr-end-s">' + esc(sub) + "</span></a>";
  }
  function showEmpty(profile) {
    feed.innerHTML = endCard(profile, "Medium", "Read the essays on Medium →",
      "The latest essays couldn't be loaded here right now, but they're all on Medium.");
  }

  fetch("data/medium.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var profile = safeUrl(data && data.profile) || DEFAULT_PROFILE;
      profileLink.href = profile;
      var posts = (data && Array.isArray(data.posts) ? data.posts : [])
        .filter(function (p) { return p && p.title && safeUrl(p.url); });
      if (!posts.length) return showEmpty(profile);
      var html = lead(posts[0], profile);
      if (posts.length > 1) {
        html += '<div class="wr-rows">' + posts.slice(1).map(function (p) { return row(p, profile); }).join("") + "</div>";
      }
      html += endCard(profile, "Keep reading", "More on Medium →", "Every essay, plus whatever comes next.");
      feed.innerHTML = html;
    })
    .catch(function () { showEmpty(DEFAULT_PROFILE); });
})();
