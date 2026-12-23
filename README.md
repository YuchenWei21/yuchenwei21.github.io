# Personal website

Plain HTML, CSS and JavaScript. No build step: open `index.html` in a browser.

- `content.js` holds all the text and links, including projects and papers. Start here.
- `style.css` holds colours (top of the file), type and layout.
- `js/hero.js` holds the dot shapes. `TUNE` at the top sets the number of dots, when the shape shatters and how the push feels; `SHAPES` is the rotation.
- `js/playgrounds.js` holds the six toys.
- `projects/tennis-map/` is a copy of the built Tennis World Map website. To update it, run `npm run site:fresh` in
  the ATP World Map folder and copy `dist/site` over it (leave out `404.html` and `robots.txt`), then run
  `python3 tools/add-back-arrow.py` to put the arrow back to this website on it again. It needs a web
  server, so it works on GitHub Pages or a local server, but not by double-clicking `index.html`.
- `projects/handwriting/` is a copy of the browser-only Text to Handwriting website. To update it, run
  `bash tools/update-handwriting.sh`. It needs a web server too.
- `js/site.js` holds the starfield, buddy, click sparks, and theme and colour buttons.

## Put it on GitHub Pages

Copy the contents of this folder into a repository named `<your-username>.github.io`, push, then in the
repository's Settings, under Pages, choose "Deploy from a branch" and pick `main` and `/ (root)`.
