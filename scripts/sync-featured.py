#!/usr/bin/env python3
"""Publish the photos you've tagged "Website" in Finder to the Selected work section of photos.html,
and the one photo tagged "Home" to the top of the home page.

How to choose photos:
  In Finder, select photos in ~/Desktop/Photography Portfolio (any subfolder), right-click,
  Tags..., and add the tag "Website". Remove the tag to take a photo off the site.
Then double-click "Update Website Photos" on the Desktop (or run this script).

For each tagged photo this makes a 2400px web copy and a 600px thumbnail with macOS's
built-in `sips`, strips camera and location metadata, and publishes. Originals are never
changed or uploaded.
"""
import json, os, plistlib, re, subprocess, sys

SOURCE = os.path.expanduser("~/Desktop/Photography Portfolio")
TAG = "Website"
HOME_TAG = "Home"  # the one photo shown large on the home page
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(SITE, "img", "featured")
THUMBS = os.path.join(OUT, "thumbs")
EXTS = (".jpg", ".jpeg", ".png", ".heic", ".tif", ".tiff")


def tags_of(path):
    """Finder tags live in an extended attribute as a binary plist, e.g. ["Website\n6"]."""
    r = subprocess.run(["xattr", "-px", "com.apple.metadata:_kMDItemUserTags", path], capture_output=True, text=True)
    if r.returncode != 0:
        return []
    try:
        return [t.split("\n")[0] for t in plistlib.loads(bytes.fromhex(r.stdout.replace("\n", "").replace(" ", "")))]
    except Exception:
        return []


def strip_metadata(path):
    """Drop EXIF/XMP (APP1) and IPTC (APP13) segments from a JPEG, keeping the colour profile."""
    data = open(path, "rb").read()
    if data[:2] != b"\xff\xd8":
        return
    out, i = bytearray(b"\xff\xd8"), 2
    while i + 4 <= len(data) and data[i] == 0xFF:
        marker = data[i + 1]
        if marker == 0xDA:  # start of image data: copy the rest unchanged
            break
        length = int.from_bytes(data[i + 2:i + 4], "big")
        if marker not in (0xE1, 0xED):
            out += data[i:i + 2 + length]
        i += 2 + length
    out += data[i:]
    open(path, "wb").write(out)


def sips(*args):
    subprocess.run(["sips", *args], check=True, capture_output=True)


def make_copy(src, dest, size, quality):
    sips("-s", "format", "jpeg", "-s", "formatOptions", str(quality), "-Z", str(size), src, "--out", dest)
    # Bake in the camera's rotation before the rotation tag is stripped with the rest.
    r = subprocess.run(["sips", "-g", "orientation", dest], capture_output=True, text=True).stdout
    m = re.search(r"orientation:\s*(\d)", r)
    rotate = {"3": "180", "6": "90", "8": "270"}.get(m.group(1) if m else "1")
    if rotate:
        sips("-r", rotate, dest)
    strip_metadata(dest)


def set_home_photo(home):
    """The photo tagged "Home" becomes img/home.jpg, shown large on the home page."""
    out, meta = os.path.join(SITE, "img", "home.jpg"), os.path.join(SITE, "data", "home.json")
    if not home:
        print(f'No photo tagged "{HOME_TAG}"; the home page shows no large photo.')
        for f in (out, meta):
            if os.path.exists(f):
                os.remove(f)
        return
    p = max(home, key=os.path.getmtime)
    if len(home) > 1:
        print(f'  {len(home)} photos are tagged "{HOME_TAG}"; using the most recently changed one. Remove the tag from the others.')
    current = json.load(open(meta)).get("source") if os.path.exists(meta) else None
    if current != os.path.relpath(p, SOURCE) or not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(p):
        print(f"  home page photo: {os.path.relpath(p, SOURCE)}")
        make_copy(p, out, 2400, 84)
    name = os.path.splitext(os.path.basename(p))[0]
    alt = "Photograph by Nikhil Kanthi" if re.match(r"^(dsc|img|_?mg|dji)[-_]?\d+$", name, re.I) else re.sub(r"[-_ ]*\d+$", "", name).strip(" ,-_")
    with open(meta, "w") as fh:
        json.dump({"src": "img/home.jpg", "alt": alt, "source": os.path.relpath(p, SOURCE)}, fh, indent=2)


def slug(path):
    rel = os.path.splitext(os.path.relpath(path, SOURCE))[0]
    return re.sub(r"[^a-z0-9]+", "-", rel.lower()).strip("-") + ".jpg"


def main():
    if not os.path.isdir(SOURCE):
        sys.exit(f"Can't find {SOURCE}")
    os.makedirs(THUMBS, exist_ok=True)

    tagged, home = [], []
    for root, _, files in os.walk(SOURCE):
        for f in sorted(files):
            p = os.path.join(root, f)
            if not f.lower().endswith(EXTS):
                continue
            tags = tags_of(p)
            if TAG in tags:
                tagged.append(p)
            if HOME_TAG in tags:
                home.append(p)
    print(f'Found {len(tagged)} photo(s) tagged "{TAG}".')

    wanted = set()
    for p in tagged:
        name = slug(p)
        wanted.add(name)
        dest, thumb = os.path.join(OUT, name), os.path.join(THUMBS, name)
        if os.path.exists(dest) and os.path.getmtime(dest) >= os.path.getmtime(p) and os.path.exists(thumb):
            continue
        print(f"  adding {os.path.relpath(p, SOURCE)}")
        make_copy(p, dest, 2400, 82)
        make_copy(p, thumb, 600, 75)

    # Photos whose tag was removed come off the site.
    for d in (OUT, THUMBS):
        for f in os.listdir(d):
            if f.lower().endswith(".jpg") and f not in wanted:
                print(f"  removing {f}")
                os.remove(os.path.join(d, f))

    # Captions come from the original file names: "Holi-9.jpg" → "Holi", "Big Ben.jpg" → "Big Ben".
    captions = {}
    for p in tagged:
        name = os.path.splitext(os.path.basename(p))[0]
        if re.match(r"^(dsc|img|_?mg|dji)[-_]?\d+$", name, re.I):
            continue  # camera file names make bad captions
        name = re.sub(r"[-_ ]*\d+$", "", name).strip(" ,-_")
        captions[slug(p)] = name[:1].upper() + name[1:]
    with open(os.path.join(SITE, "data", "featured-captions.json"), "w") as fh:
        json.dump(captions, fh, indent=2, sort_keys=True)

    set_home_photo(home)
    subprocess.run(["node", "scripts/fetch-feeds.mjs"], cwd=SITE, capture_output=True)  # refresh data/featured.json
    if "--no-publish" in sys.argv:
        print("Not published (--no-publish).")
        return
    publish(len(wanted))


# Apple's git is far newer than the old one earlier on this Mac's PATH, and HTTP/1.1 is
# sturdier than HTTP/2 for big uploads. Photos go up a few at a time, with retries,
# because a single large upload kept getting cut off.
GIT = ["/usr/bin/git" if os.path.exists("/usr/bin/git") else "git", "-c", "http.version=HTTP/1.1"]


def git(*args, check=True):
    return subprocess.run(GIT + list(args), cwd=SITE, check=check, capture_output=True, text=True)


def push():
    for attempt in range(4):
        if git("push", "-q", "origin", "main", check=False).returncode == 0:
            return
        print(f"  upload interrupted, retrying ({attempt + 1}/3)…")
    sys.exit("Couldn't reach GitHub. Your photos are saved; double-click again later to finish publishing.")


def publish(total):
    git("add", "-A", "img/featured", "data/featured.json", "data/featured-captions.json", "img/home.jpg", "data/home.json")
    changed = [l[3:] for l in git("diff", "--cached", "--name-status").stdout.splitlines()]
    if not changed:
        if git("status", "-sb").stdout.find("ahead") != -1:
            push()  # finish an upload that failed last time
            print("Published.")
        else:
            print("Nothing changed; the site is already up to date.")
        return
    git("reset", "-q")
    added = sorted(set(f for f in (os.path.basename(p) for p in changed if p.startswith("img/featured/") and p.endswith(".jpg"))))
    for i in range(0, len(added), 3):
        for f in added[i:i + 3]:
            git("add", "-A", f"img/featured/{f}", f"img/featured/thumbs/{f}")
        git("commit", "-qm", f"Update selected photos ({min(i + 3, len(added))} of {len(added)} changes)")
        push()
        print(f"  uploaded {min(i + 3, len(added))}/{len(added)}")
    git("add", "-A", "img/featured", "data/featured.json", "data/featured-captions.json", "img/home.jpg", "data/home.json")
    if git("diff", "--cached", "--quiet", check=False).returncode:
        git("commit", "-qm", f"Update selected photos ({total})")
        push()
    print("Published. The site updates in about a minute: https://nikhilkanthi.github.io/photos.html")


if __name__ == "__main__":
    main()
