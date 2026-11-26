# Coopanese

A Home Screen web app for learning Mandarin as spoken in Taiwan (Traditional characters, Pinyin).
Plain HTML, CSS and JavaScript modules. No build step and no server: `app/` is the whole site.

- `app/` the site. Host this folder as-is on any static host that serves HTTPS (GitHub Pages works).
- `app/content/` lessons, copied from the lessons thread's output. Format: `/mnt/project-files/coopanese/contracts/content-format.md`.
- `app/design/` design tokens and fonts from the design thread.
- `tools/sync.mjs` pulls the latest lessons and design from `/mnt/project-files/coopanese/` and regenerates the offline cache list. Run it after any change, before publishing.
- `tools/test-logic.mjs` checks pinyin alignment, tone sandhi, scheduling and the tone classifier.
- `tools/walk.mjs`, `tools/walk2.mjs` drive the app in a phone-sized Chromium (serve `app/` on port 8765 first).

Run locally: `python3 -m http.server 8765 --directory app` then open http://localhost:8765.

Speech: with an Azure Speech key (Settings, or a setup link `#setup=<base64 of {"key":"...","region":"..."}>`) the app uses
Azure zh-TW neural voices and pronunciation assessment. Without one it uses the phone's zh-TW voice and the on-phone tone check.
Progress is stored in the browser's localStorage under `coopanese.v1`.
