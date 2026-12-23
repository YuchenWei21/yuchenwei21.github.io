#!/usr/bin/env python3
"""Put a small arrow back to the main website at the top of each project page.

    python3 tools/add-back-arrow.py

Run it after copying a new build into projects/ (update-handwriting.sh does so by itself).
Running it twice is fine: a page that already has the arrow is left alone.
"""
import sys
from pathlib import Path

PROJECTS = Path(__file__).resolve().parents[1] / "projects"
ARROW = ('<a class="site-back{more}" href="../../index.html" aria-label="Back to the main website" title="Back to the main website">'
         '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4M11 5l-7 7 7 7"/></svg></a>')
BASE = (".site-back{display:grid;place-items:center;color:inherit;text-decoration:none}"
        ".site-back svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}")

# For each page: its extra styles, and (text to find, text to put after it) for each arrow.
PAGES = {
    "tennis-map": (
        # Beside the row of continents, which moves over to make room.
        ".site-back{position:fixed;top:12px;left:calc(var(--side-w) + 24px);z-index:4;width:38px;height:38px;border-radius:12px;color:var(--text-2)}"
        ".site-back:hover{color:var(--text);background:var(--raise-2)}"
        "#continents{left:calc(var(--side-w) + 70px);max-width:calc(100vw - var(--side-w) - 82px);overflow-x:auto;scrollbar-width:none}#continents button{flex:none}"
        "@media(max-width:760px){.site-back{top:8px;left:8px}#continents{left:54px;max-width:none}}",
        [('<div class="vignette" aria-hidden="true"></div>', ARROW.format(more=" panel"))]),
    "handwriting": (
        # In the menu beside the title, and in the bar that replaces it on phones.
        "#side a.site-back{position:absolute;top:18px;left:12px;width:36px;height:36px;margin:0;padding:0;border-radius:8px;color:var(--ink)}"
        "#side .brand{padding-left:56px}"
        ".bar .site-back{width:40px;height:40px;margin:0 -4px 0 -10px;color:var(--ink)}.bar .brand{margin-right:auto}"
        "@media(max-width:860px){#side a.site-back{display:none}}",
        [('<header class="bar">', ARROW.format(more="")), ('<nav id="side" aria-label="Main">', ARROW.format(more=""))]),
}

for name, (css, places) in PAGES.items():
    page = PROJECTS / name / "index.html"
    html = page.read_text()
    if "site-back" in html:
        print(f"{name}: already has the arrow")
        continue
    for find, add in [("</head>", None), *places]:
        if html.count(find) != 1:
            sys.exit(f"Stopped: {name}'s page has changed, so there's no clear place for the arrow ({find}).")
        html = html.replace(find, f"<style>{BASE}{css}</style>\n{find}" if add is None else f"{find}\n  {add}")
    page.write_text(html)
    print(f"{name}: arrow added")
