// Photographs page: featured rotation (data/featured.json) + full Instagram feed (data/instagram.json).
(function () {
  "use strict";

  var PROFILE = "https://www.instagram.com/nikhilandcamera/";
  var PAGE = 24;
  var INTERVAL = 5000;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // Only allow http(s) or relative URLs into href/src.
  function safeUrl(u) {
    u = String(u == null ? "" : u).trim();
    if (!u) return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^https?:/i.test(u)) return "";
    return u;
  }

  function getJSON(path) {
    return fetch(path, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(path + " " + r.status);
      return r.json();
    });
  }

  function fmtDate(d) {
    if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return "";
    var p = d.slice(0, 10).split("-");
    var dt = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    if (isNaN(dt)) return "";
    return dt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  }

  /* ---------------- Featured rotation ---------------- */
  function initFeatured() {
    var section = document.getElementById("ph-featured");
    if (!section) return;

    getJSON("data/featured.json").then(function (data) {
      var photos = (data && Array.isArray(data.photos) ? data.photos : []).filter(function (p) {
        return p && safeUrl(p.src);
      });
      if (!photos.length) return;
      buildSlider(section, photos);
    }).catch(function () { /* missing or invalid: keep section hidden */ });
  }

  function buildSlider(section, photos) {
    var slider = document.getElementById("ph-slider");
    var stage = document.getElementById("ph-stage");
    var dotsEl = document.getElementById("ph-dots");
    var capEl = document.getElementById("ph-caption");
    var prev = document.getElementById("ph-prev");
    var next = document.getElementById("ph-next");
    var n = photos.length;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    stage.innerHTML = photos.map(function (p, i) {
      var alt = p.alt || p.caption || "Photograph by Nikhil Kanthi";
      return '<figure class="ph-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + n + '">' +
        '<img data-src="' + esc(safeUrl(p.src)) + '" alt="' + esc(alt) + '" decoding="async" />' +
        "</figure>";
    }).join("");

    dotsEl.innerHTML = photos.map(function (_, i) {
      return '<button class="ph-dot" type="button" aria-label="Show photo ' + (i + 1) + '"></button>';
    }).join("");

    // Gallery of every selected photo under the slideshow; click one to show it large.
    var thumbsEl = document.getElementById("ph-thumbs");
    if (thumbsEl && n > 1) {
      thumbsEl.innerHTML = photos.map(function (p, i) {
        var alt = p.alt || p.caption || "Photograph by Nikhil Kanthi";
        return '<button class="ph-thumb" type="button" aria-label="Show photo ' + (i + 1) + '">' +
          '<img loading="lazy" src="' + esc(safeUrl(p.thumb || p.src)) + '" alt="' + esc(alt) + '" /></button>';
      }).join("");
    }
    // With many photos the dots get crowded; the gallery does the job instead.
    if (n > 12) dotsEl.hidden = true;

    var slides = stage.querySelectorAll(".ph-slide");
    var dots = dotsEl.querySelectorAll(".ph-dot");
    var thumbs = thumbsEl ? thumbsEl.querySelectorAll(".ph-thumb") : [];
    var current = -1;
    var timer = null;
    var hovering = false, focused = false;

    function load(i) {
      var img = slides[(i + n) % n].querySelector("img");
      if (img && img.dataset.src) { img.src = img.dataset.src; img.removeAttribute("data-src"); }
    }

    function show(i) {
      i = (i + n) % n;
      if (i === current) return;
      load(i); load(i + 1); load(i - 1);
      if (current >= 0) {
        slides[current].classList.remove("is-active"); dots[current].removeAttribute("aria-current");
        if (thumbs[current]) thumbs[current].removeAttribute("aria-current");
      }
      slides[i].classList.add("is-active");
      dots[i].setAttribute("aria-current", "true");
      if (thumbs[i]) thumbs[i].setAttribute("aria-current", "true");
      capEl.textContent = photos[i].caption || "";
      current = i;
    }

    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function start() {
      stop();
      if (reduce || n < 2 || hovering || focused || document.hidden) return;
      timer = setInterval(function () { show(current + 1); }, INTERVAL);
    }
    function go(i) { show(i); start(); }

    prev.addEventListener("click", function () { go(current - 1); });
    next.addEventListener("click", function () { go(current + 1); });
    Array.prototype.forEach.call(dots, function (d, i) {
      d.addEventListener("click", function () { go(i); });
    });
    Array.prototype.forEach.call(thumbs, function (t, i) {
      t.addEventListener("click", function () {
        go(i);
        slider.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      });
    });

    slider.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(current - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(current + 1); }
    });

    // Pause while hovered or while anything in the featured block has focus.
    slider.addEventListener("mouseenter", function () { hovering = true; stop(); });
    slider.addEventListener("mouseleave", function () { hovering = false; start(); });
    section.addEventListener("focusin", function () { focused = true; stop(); });
    section.addEventListener("focusout", function (e) {
      if (!section.contains(e.relatedTarget)) { focused = false; start(); }
    });
    document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });

    if (n < 2) section.classList.add("ph-single");
    show(0);
    section.hidden = false;
    start();
  }

  /* ---------------- Instagram feed ---------------- */
  function initFeed() {
    var grid = document.getElementById("ph-grid");
    var countEl = document.getElementById("ph-count");
    var btn = document.getElementById("ph-load");
    if (!grid) return;

    getJSON("data/instagram.json").then(function (data) {
      var profile = safeUrl(data && data.profile) || PROFILE;
      var handle = (data && data.handle) || "nikhilandcamera";
      var photos = (data && Array.isArray(data.photos) ? data.photos : []).filter(function (p) {
        return p && safeUrl(p.src);
      });
      if (!photos.length) return fallback(profile, handle);

      var shown = 0;
      function renderMore() {
        var batch = photos.slice(shown, shown + PAGE);
        grid.insertAdjacentHTML("beforeend", batch.map(function (p) {
          var cap = p.caption ? String(p.caption).trim() : "";
          var alt = cap || "Photograph by Nikhil Kanthi";
          var date = fmtDate(p.date);
          var href = safeUrl(p.url) || profile;
          var overlay = (cap || date)
            ? '<span class="ph-tile-cap">' + (date ? "<time>" + esc(date) + "</time>" : "") + esc(cap) + "</span>"
            : "";
          return '<a class="ph-tile" href="' + esc(href) + '" target="_blank" rel="noopener">' +
            '<img src="' + esc(safeUrl(p.src)) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" />' +
            overlay + "</a>";
        }).join(""));
        shown += batch.length;
        countEl.textContent = "Showing " + shown + " of " + photos.length;
        btn.hidden = shown >= photos.length;
      }

      btn.addEventListener("click", renderMore);
      renderMore();
    }).catch(function () { fallback(PROFILE, "nikhilandcamera"); });

    function fallback(profile, handle) {
      countEl.textContent = "";
      btn.hidden = true;
      grid.outerHTML =
        '<a class="ig-card ph-empty" id="ph-grid" href="' + esc(profile) + '">' +
        '<span class="ig-handle">@' + esc(handle) + "</span>" +
        "<span>See the full feed on Instagram →</span></a>";
    }
  }

  initFeatured();
  initFeed();
})();
