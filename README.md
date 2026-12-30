# nickbender.io

A desk, a window, and a record collection. Plain HTML, CSS and JavaScript: no framework, no packages, no build step.

- `site/index.html` is all of the writing. Without JavaScript or WebGL 2 it is a plain, readable page.
- `site/art/` is the picture, cut into layers: a painted background, his body and head, his hands in pieces on one sheet (each finger turns at its knuckle), the sky, a mask of what is outdoors, and a light map that turns day into night.
- `site/room.js` puts the layers back together and moves them, draws the session on his monitor, and brings a sleeve off the shelf in 3D when you pick one. The page itself is on the back of the sleeve. Browsers with HTML-in-Canvas (Chrome 157 and later) draw the real element into the scene; others get it laid over the sleeve.
- `site/covers.js` draws the seven sleeves with a brush-pen line. No image files.
- `site/band.js` composes stand-in music in a worker, for any track without a recording.
- `site/music/` is where recordings go. Point a track at one with `data-src="music/name.m4a"` on its button. Nothing is fetched until it is played, a side plays through, and a file that will not load falls back to `band.js`.

On a phone the records also sit in a row under the picture (`site/art/thumb-*.webp`, small copies of the sleeves), with the notes for the one you pick below. If you change a cover in `covers.js`, redo its thumbnail and the two stills, `site/art/still-day.webp` and `still-night.webp`, which a phone shows until the live room is ready.

Light and dark follow the system setting.

To add a track: add an `<li>` with a `data-track` in `index.html` and either a recording (`data-src`) or an entry with that id in `tracks` in `band.js`. To add a record: add a `<section data-r>`, its colours in `style.css`, its label and place on the shelf in `room.js`, and its cover in `covers.js`.

Visits are counted by Umami Cloud (the script tag in `index.html`, live domain only), along with which records, tracks and links people choose.

GitHub Pages publishes `site/` on every push to `master` (`.github/workflows/pages.yml`). Locally: `python3 -m http.server -d site`.

The text is set in Schibsted Grotesk, and each record has its own title face cut down to the letters it uses. All are self-hosted; the licences are in `site/fonts/LICENSE.txt`.
