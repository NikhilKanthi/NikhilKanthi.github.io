// Books page: renders data/books.json, built each morning from the Reading Hub sheet
// by scripts/fetch-feeds.mjs. Books are grouped by category; series books in series order.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const safe = (u) => (/^https:\/\//.test(u || "") ? u : "");
  const root = document.getElementById("bk-groups");

  const bookHtml = (b) => {
    const cover = safe(b.cover)
      ? `<div class="bk-cover"><img loading="lazy" src="${esc(b.cover)}" alt="Cover of ${esc(b.title)}" /></div>`
      : `<div class="bk-cover bk-none" aria-hidden="true">${esc(b.title)}</div>`;
    const summary = [b.intro, b.summary].filter(Boolean).map(esc).join(" ");
    return `<li class="bk-book">${cover}
      <div class="bk-text">
        <h3 class="bk-title">${esc(b.title)}</h3>
        <p class="bk-author">${esc(b.author)}${b.published ? ` · ${esc(b.published)}` : ""}</p>
        ${summary ? `<p class="bk-summary">${summary}</p>` : ""}
      </div></li>`;
  };

  fetch("data/books.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((data) => {
      const books = (data && data.books) || [];
      if (!books.length) { root.innerHTML = '<p class="bk-empty">The reading list is being updated. Check back soon.</p>'; return; }
      const order = [...(data.categoryOrder || [])];
      books.forEach((b) => { if (!order.includes(b.category)) order.push(b.category); });
      root.innerHTML = order.map((cat) => {
        const group = books.filter((b) => b.category === cat).sort((a, b) =>
          a.series && a.series === b.series ? a.seriesIndex - b.seriesIndex : b.readOrder - a.readOrder);
        if (!group.length) return "";
        return `<section class="bk-group"><h2>${esc(cat)}</h2><ol class="bk-grid">${group.map(bookHtml).join("")}</ol></section>`;
      }).join("");
      // A broken cover link falls back to the typeset stand-in.
      root.querySelectorAll(".bk-cover img").forEach((img) => img.addEventListener("error", () => {
        const box = img.parentElement; box.classList.add("bk-none"); box.textContent = img.alt.replace(/^Cover of /, "");
      }));
    });
})();
