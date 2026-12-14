"""Build the stand-alone embed pages for the Sempertex tools.

Why this exists: our own /tools page runs inside Odoo, and Odoo sends
`x-frame-options: SAMEORIGIN`, so nobody can show it in an iframe. This script
makes a plain static page per embed (first one: Blow It With Bex, 14/12/2026)
that holds the same tools section and may be framed by the sites we name.

It does not copy any tool code: it inlines sections/inspiration-v18.html as it
is and switches it to embed mode with `window.STX_EMBED` (see the EMBED block in
that file). So a fix in the tools reaches the embeds with the next build + deploy.

    python embed/build.py            -> embed/dist/
    cd embed/dist && vercel deploy --prod

Add an embed = one entry in EMBEDS below.
"""
import json
import pathlib
import shutil

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent
SECTION = REPO / "sections" / "inspiration-v18.html"
DIST = HERE / "dist"

# Logo is served from the repo through jsDelivr, pinned on a commit (same as the mails).
LOGO = ("https://cdn.jsdelivr.net/gh/RobinRuttenBE/stx-website-custom-code@"
        "c1b42097f824719d59f96dbfcffab4a32fce998e/assets/logos/sempertex-europe-logo-white-640.png")

# Wix shows an embed in three ways, and all three must be allowed to frame the page:
# straight on the site (her own domain), inside the Wix editor and preview (wix.com,
# wixsite.com, editorx / wixstudio), and, when the embed is pasted as HTML code, inside
# Wix's own sandbox frame on filesusr.com.
WIX = ["https://*.wix.com", "https://*.wixsite.com", "https://*.wixstudio.com",
       "https://*.wixstudio.io", "https://*.editorx.com", "https://*.editorx.io",
       "https://*.filesusr.com", "https://*.wixapps.net", "https://*.parastorage.com"]

EMBEDS = {
    "bex": {
        "title": "Sempertex colour tools",
        "lang": "en",
        "site": "https://www.sempertexeurope.com/en_GB/",
        "views": ["calculator", "colour", "wheel"],
        "strapline": "Colour tools for balloon professionals",
        "footer": "Free tools by Sempertex Europe, the balloon brand made by balloon artists, for balloon artists.",
        "frame_ancestors": ["https://www.blowitwithbex.co.uk", "https://blowitwithbex.co.uk"] + WIX,
    },
}

PAGE = """<!DOCTYPE html>
<html lang="__LANG__" class="stx-embed">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>__TITLE__</title>
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font-family: 'Rethink Sans', 'Lato', Arial, sans-serif; color: #1b073d; -webkit-text-size-adjust: 100%; }
  .stx-emb-head { background: #1b073d; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px clamp(14px, 3vw, 40px); }
  .stx-emb-head a { display: block; line-height: 0; }
  .stx-emb-head img { height: clamp(26px, 4.6vw, 34px); width: auto; display: block; }
  .stx-emb-head span { color: #ffdb5a; font-weight: 700; font-size: clamp(11px, 1.6vw, 13px); letter-spacing: 0.1em; text-transform: uppercase; text-align: right; }
  .stx-emb-foot { padding: 18px clamp(14px, 3vw, 40px) 22px; border-top: 1px solid #ece4f7; font-size: 13px; line-height: 1.5; color: #5b4a7a; text-align: center; }
  .stx-emb-foot a { color: #6b3fb9; font-weight: 700; text-decoration: none; }
  .stx-emb-foot a:hover { text-decoration: underline; }
  @media (max-width: 520px) { .stx-emb-head span { display: none; } }

  /* The tools section, inside a frame: the tool menu is always a row of tabs on top
     (the side column of our own page wastes width in a frame), and less air below. */
  html.stx-embed .stx-insp .wrap { padding-top: clamp(18px, 2.6vw, 30px); padding-bottom: clamp(28px, 4vw, 48px); }
  html.stx-embed .stx-insp .layout { grid-template-columns: minmax(0, 1fr); gap: clamp(18px, 2.4vw, 28px); }
  html.stx-embed .stx-insp .side { position: static; display: flex; flex-wrap: wrap; gap: 8px; }
  html.stx-embed .stx-insp .side .side-label { display: none; }
  html.stx-embed .stx-insp .side a { display: inline-block; border: 1px solid var(--rule); border-radius: 999px; padding: 9px 16px; margin: 0; font-size: clamp(13px, 1.5vw, 15px); white-space: nowrap; transform: none; }
  html.stx-embed .stx-insp .side a.active { background: var(--dark); color: var(--yellow); border-color: var(--dark); }
  html.stx-embed .stx-insp .side a.active::before { display: none; }
</style>
<script>window.STX_EMBED = __CONFIG__;</script>
</head>
<body>
<header class="stx-emb-head">
  <a href="__SITE__" target="_blank" rel="noopener"><img src="__LOGO__" alt="Sempertex Europe" width="640" height="209"></a>
  <span>__STRAPLINE__</span>
</header>
__SECTION__
<footer class="stx-emb-foot">__FOOTER__ <a href="__SITE__" target="_blank" rel="noopener">sempertexeurope.com</a></footer>
<script>
(function () {
  'use strict';
  // Every link leaves the frame: a link that opened inside it would load a whole
  // website in a small box on someone else's page.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) { return; }
    var href = a.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#' || /^(javascript|blob|data):/i.test(href)) { return; }
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener');
  }, true);
  // Tell the host page how tall the content is. A host that listens can let the frame
  // grow with it (Wix cannot: there the frame keeps the height set in the editor and the
  // page scrolls inside it, which works without this).
  var last = 0;
  function post() {
    var h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (!h || h === last) { return; }
    last = h;
    try { window.parent.postMessage({ type: 'stx-embed-height', key: window.STX_EMBED.key, height: h }, '*'); } catch (err) {}
  }
  if (window.parent && window.parent !== window) {
    if (window.ResizeObserver) { new ResizeObserver(post).observe(document.documentElement); }
    window.addEventListener('load', post);
    window.setInterval(post, 1500);
    post();
  }
})();
</script>
</body>
</html>
"""


def build():
    section = SECTION.read_text(encoding="utf-8")
    # Empty dist, but keep .vercel: that folder links dist to the Vercel project.
    DIST.mkdir(parents=True, exist_ok=True)
    for child in DIST.iterdir():
        if child.name == ".vercel":
            continue
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()
    headers = []
    for key, e in EMBEDS.items():
        config = {"key": key, "views": e["views"], "lang": e["lang"]}
        page = PAGE
        for a, b in (("__LANG__", e["lang"]), ("__TITLE__", e["title"]), ("__CONFIG__", json.dumps(config)),
                     ("__SITE__", e["site"]), ("__LOGO__", LOGO), ("__STRAPLINE__", e["strapline"]),
                     ("__FOOTER__", e["footer"]), ("__SECTION__", section)):
            assert a in page, a
            page = page.replace(a, b)
        out = DIST / key
        out.mkdir()
        (out / "index.html").write_text(page, encoding="utf-8", newline="\n")
        csp = "frame-ancestors 'self' " + " ".join(e["frame_ancestors"])
        for src in ("/" + key, "/" + key + "/(.*)"):
            headers.append({"source": src, "headers": [
                {"key": "Content-Security-Policy", "value": csp},
                {"key": "X-Robots-Tag", "value": "noindex, nofollow"},
                {"key": "Cache-Control", "value": "public, max-age=300, must-revalidate"},
            ]})
        print("built", key, len(page), "bytes;", csp)
    # Nothing to see at the root: the embeds are only reachable at their own path.
    (DIST / "index.html").write_text(
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"robots\" content=\"noindex\">"
        "<title>Sempertex Europe</title></head><body style=\"font-family:Arial,sans-serif;padding:40px\">"
        "<p>Sempertex Europe tools: <a href=\"https://www.sempertexeurope.com/en_GB/tools\">sempertexeurope.com/tools</a></p>"
        "</body></html>", encoding="utf-8", newline="\n")
    (DIST / "vercel.json").write_text(json.dumps({"cleanUrls": True, "trailingSlash": False, "headers": headers}, indent=2),
                                      encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build()
