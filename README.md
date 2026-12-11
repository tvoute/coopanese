# Coopanese

A Home Screen web app for learning Mandarin as spoken in Taiwan (Traditional characters, Pinyin).
Plain HTML, CSS and JavaScript modules. No build step and no server: `app/` is the whole site.

- `app/` the site. Host this folder as-is on any static host that serves HTTPS (GitHub Pages works).
- `app/content/` lessons, copied from the lessons thread's output. Format: `/mnt/project-files/coopanese/contracts/content-format.md`.
- `app/design/` design tokens and fonts from the design thread.
- `tools/sync.mjs` pulls the latest lessons and design from `/mnt/project-files/coopanese/` and regenerates the offline cache list. Run it after any change, before publishing.
- `tools/test-logic.mjs` checks pinyin alignment, tone sandhi, scheduling and the tone classifier.
- `tools/walk.mjs`, `tools/walk2.mjs` drive the app in a phone-sized Chromium (serve `app/` on port 8765 first).
- `tools/walk3.mjs` walks the sentence drills, the sentence flashcards and the pinyin switch from an older saved state (same setup).
- `tools/voice-check.mjs` says one sentence into the app with a deep, a middle and a high synthetic voice (same setup). The tone score must be the same for all three.

Run locally: `python3 -m http.server 8765 --directory app` then open http://localhost:8765.

Speech: with an Azure Speech key (Settings, or a setup link `#setup=<base64 of {"key":"...","region":"..."}>`) the app uses
Azure zh-TW neural voices and pronunciation assessment. Without one it uses the phone's zh-TW voice and the on-phone tone check.
The tone check (`app/js/pitch.js`) fits each recording to the speaker's own voice, so how high or low someone speaks does not change the score, and nothing about the voice is remembered between recordings.
Practice leans on sentences. `qCloze` in `app/js/quiz.js` makes a fill-the-gap question from any lesson sentence, and the Sentences screen
(`#/translate`) mixes it with translation both ways. Flashcards ask about half of their reviews inside a sentence (Settings, "Sentences in
flashcards"); a sentence card marks the word itself, so the review schedule is unchanged. Pinyin follows the Settings choice on cards and drills
and the "pīn" switch at the top of a practice screen flips it; the level test and the starting test keep it hidden.
Progress is stored in the browser's localStorage under `coopanese.v1`. New settings need a default in `app/js/store.js` so older saved progress keeps loading.
