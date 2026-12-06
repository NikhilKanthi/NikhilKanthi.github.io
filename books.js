// Books page: renders data/books.json, built each morning from the Reading Hub sheet
// by scripts/fetch-feeds.mjs.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const safe = (u) => (/^https:\/\//.test(u || "") ? u : "");
  const month = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const grid = document.getElementById("bk-grid");
  const lede = document.getElementById("bk-lede");

  fetch("data/books.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((data) => {
      const books = (data && data.books) || [];
      if (!books.length) { grid.outerHTML = '<p class="bk-empty">The reading list is being updated. Check back soon.</p>'; return; }
      lede.innerHTML = `<strong>${books.length} books</strong> read in ${esc(data.year)} so far, newest first.`;
      grid.innerHTML = books.map((b) => {
        const cover = safe(b.cover)
          ? `<div class="bk-cover"><img loading="lazy" src="${esc(b.cover)}" alt="Cover of ${esc(b.title)}" /></div>`
          : `<div class="bk-cover bk-none" aria-hidden="true">${esc(b.title)}</div>`;
        const meta = [b.published && `Published ${esc(b.published)}`, b.finished && `Finished ${esc(month(b.finished))}`].filter(Boolean).join(" · ");
        return `<li class="bk-book">${cover}
          <h2 class="bk-title">${esc(b.title)}</h2>
          <p class="bk-author">${esc(b.author)}</p>
          ${meta ? `<p class="bk-meta">${meta}</p>` : ""}</li>`;
      }).join("");
      // A broken cover link falls back to the typeset stand-in.
      grid.querySelectorAll(".bk-cover img").forEach((img) => img.addEventListener("error", () => {
        const box = img.parentElement; box.classList.add("bk-none"); box.textContent = img.alt.replace(/^Cover of /, "");
      }));
    });
})();
