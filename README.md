# Coopanese

A Home Screen web app for learning Mandarin as spoken in Taiwan (Traditional characters, Pinyin).
Plain HTML, CSS and JavaScript modules. No build step and no server: `app/` is the whole site.

- `app/` the site. Host this folder as-is on any static host that serves HTTPS (GitHub Pages works).
- `app/content/` lessons, copied from the lessons thread's output. Format: `/mnt/project-files/coopanese/contracts/content-format.md`.
- `app/css/` the look, called Tone Line: `tokens.css` (colours, type, shapes, motion; light values first, dark values in the block after) and `app.css`. `DESIGN-NOTES.md` explains the design.
- `tools/sync.mjs` pulls the latest lessons and icons from `/mnt/project-files/coopanese/` and regenerates the offline cache list. Run it after any change, before publishing (`node tools/sync.mjs /nonexistent/` when only code changed).
- `tools/shots.mjs` takes a fixed set of screenshots, light and dark, from a learner three weeks in. Every tool takes `PORT=<port>` if the app is not on 8765.
- `tools/test-logic.mjs` checks pinyin alignment, tone sandhi, scheduling and the tone classifier.
- `tools/walk.mjs`, `tools/walk2.mjs` drive the app in a phone-sized Chromium (serve `app/` on port 8765 first).
- `tools/walk3.mjs` walks the sentence drills, the sentence flashcards and the pinyin switch from an older saved state (same setup).
- `tools/walk-feedback.mjs` walks the Feedback screen against a stand-in relay (same setup).
- `tools/feedback-relay/` the small Google Apps Script that receives feedback notes and files them privately. Its setup is in the comment at the top of `Code.gs`.
- `tools/walk-demo.mjs` walks the demo: the sample learners, a learner's saved progress left byte for byte alone, and no note posted (same setup).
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
Feedback: the Feedback screen (`#/feedback`, opened from Today and Settings) keeps each note on the phone and posts it to the relay address in
`app/js/config.js`; with no address the screen and its buttons stay hidden. A note that cannot be sent waits and goes out the next time the app is
open and online. The relay files each note as an issue in a private repository, so nothing the learner writes is public and no secret lives in this
repository or in the app. Replies ship with the app in `app/feedback/replies.json` (`{ "<note id>": { "date": "YYYY-MM-DD", "text": "..." } }`) and
show under the note they answer; this file is public, so a reply must not quote the note or name anyone.
Demo: `app/demo/` is the same app at its own address (`https://<host>/coopanese/demo/`), for whoever looks after the app. It begins as a sample learner three weeks in
(`app/js/demo.js` builds the samples, dated back from today), keeps its own storage keys (`coopanese.demo.*`) and never posts a feedback note. A strip above every screen says it is a demo
and opens `#/demo`, where the sample can be changed or the demo left. `app/demo/index.html` is `app/index.html` with `<base href="../">` and its own manifest, so Add to Home Screen
makes a "Coopanese Demo" icon that opens the demo (a phone drops `?demo` when it saves a web app; that first link now forwards to `demo/`). Keep the two pages in step when
`app/index.html` changes. Nothing in the app links to the demo, and away from that address none of it is drawn. Anything that sends or syncs learner data must do nothing when `DEMO`
(or `globalThis.__coopDemo`) is set.
