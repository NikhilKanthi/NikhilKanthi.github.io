# nikhilkanthi.github.io

My personal site: photographs, writing and career. Plain HTML, CSS and JavaScript, with no build step.

- `index.html`: home page, with a preview of the latest photos and essays
- `photos.html`: a rotating featured slideshow plus the full Instagram feed
- `writing.html`: every essay from the Medium feed
- `books.html`: this year's books, from the Reading Hub sheet's published tab (covers from Open Library)
- `career.html`: the résumé, written out (with `resume.pdf` to download)
- `data/*.json`: feed data, refreshed every morning by `.github/workflows/deploy.yml`
- `scripts/fetch-feeds.mjs`: the script that refreshes it (`node scripts/fetch-feeds.mjs`)

## Preview locally

```sh
python3 -m http.server 4321
```

then open http://localhost:4321.

## Instagram feed setup (one time)

Instagram only lets a site show your photos through its official API, which needs a free professional (Creator) account and an access token:

1. In the Instagram app: Settings → Account type and tools → Switch to professional account → Creator.
2. At developers.facebook.com, create an app, add the **Instagram** product, choose **API setup with Instagram login**, add @nikhilandcamera, and generate an access token.
3. In this repo on GitHub: Settings → Secrets and variables → Actions → New repository secret, named `IG_TOKEN`.
4. Actions → "Refresh feeds and deploy" → Run workflow.

The daily run refreshes the token, so it never expires as long as the site keeps deploying.

## Selected work (the slideshow and gallery on photos.html)

1. In Finder, open `~/Desktop/Photography Portfolio`, select the photos you want, right-click → **Tags…** and add **Website**.
2. Double-click **Update Website Photos** on the Desktop.

Remove the tag and double-click again to take a photo down. `scripts/sync-featured.py` makes 2400px web copies and 600px thumbnails, strips camera and location metadata, and publishes. Originals are never changed or uploaded.

## Books (books.html)

Shows only the books whose **Color** cell is shaded blue in the Reading Hub's 2026 tab (published to the web), refreshed every morning. One-sentence summaries come from a **Summary** column in the sheet if you add one, otherwise from `data/book-notes.json`. Each January: publish the new year's tab and put its link in `BOOKS_URL` (as `…/pubhtml/sheet?headers=false&gid=<gid>`) and the year in `BOOKS_YEAR` at the top of `scripts/fetch-feeds.mjs`.
