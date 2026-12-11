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
- `tools/feedback-relay/` the small Google Apps Script (the relay) that receives feedback notes and progress backups and files them privately. Its setup is in the comment at the top of `Code.gs`.
- `tools/relay-sim.mjs` runs that script outside Google against a pretend GitHub. `tools/test-relay.mjs` uses it to check the backup store's rules and the rules for combining two copies of progress (no browser needed).
- `tools/walk-backup.mjs` walks the backup against the same simulator: turning it on with progress already on the phone, saving by itself, restoring on a new phone, combining, two phones on one code (serve `app/` on port 8765 first).
- `tools/walk-demo.mjs` walks the demo: the sample learners, a learner's saved progress left byte for byte alone, and no note posted (same setup).
- `tools/walk-sound.mjs` walks the voice choice (saved progress and its voice left as they were) and the steps that take sound past an iPhone's silent switch (same setup).
- `tools/voice-check.mjs` says one sentence into the app with a deep, a middle and a high synthetic voice (same setup). The tone score must be the same for all three.

Run locally: `python3 -m http.server 8765 --directory app` then open http://localhost:8765.

Speech: with an Azure Speech key (Settings, or a setup link `#setup=<base64 of {"key":"...","region":"..."}>`) the app uses
Azure zh-TW neural voices and pronunciation assessment. Without one it uses the phone's zh-TW voice and the on-phone tone check.
The Azure voice is the learner's choice in Settings (`settings.voice`: Female 1, the default, Female 2 or Male). Without a key the phone reads aloud, and an iPhone
has only a female Taiwan Mandarin voice.
Sound on a silenced iPhone: the ring/silent switch mutes a web page unless it says it plays media. `app/js/speech.js` does that (`navigator.audioSession.type = 'playback'`,
iOS 17 on), plays every clip through one `<audio>` player that a tap has started, sends a blink of silence through it before the phone's own voice speaks, and hands the mode
back to the phone while the microphone is open. `SOUND_ON_SILENT` in `app/js/config.js` says who gets this: `'demo'` (only the demo, to try it on a real phone first), `'all'` or `'off'`.
`tools/walk-sound.mjs` checks the steps and the voice choice against a stand-in audio session; only a real iPhone can show that the switch is passed.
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
(`app/js/demo.js` builds the samples, dated back from today), keeps its own storage keys (`coopanese.demo.*`) and never posts a feedback note. The sample learner is Cooper and his fiancée Ashlee (`SAMPLE_PARTNER`); a learner's app has no built-in name and uses what was typed at setup. A strip above every screen says it is a demo
and opens `#/demo`, where the sample can be changed or the demo left. `app/demo/index.html` is `app/index.html` with `<base href="../">` and its own manifest, so Add to Home Screen
makes a "Coopanese Demo" icon that opens the demo (a phone drops `?demo` when it saves a web app; that first link now forwards to `demo/`). Keep the two pages in step when
`app/index.html` changes. Nothing in the app links to the demo, and away from that address none of it is drawn. Anything that sends or syncs learner data must do nothing when `DEMO`
(or `globalThis.__coopDemo`) is set.
Backup: `app/js/backup.js` keeps a copy of the saved progress off the phone once the learner turns it on (offered once on opening, and in Settings).
The copy goes to the relay a little after a change (no more than once every three minutes) and when the app is put away; the relay keeps one file
per learner, `backups/<id>.json`, in the same private repository as the feedback notes, and every save is a commit, so earlier copies stay in that
repository's history. The learner gets a 12-character recovery code. On another phone, "I have a recovery code" on the first screen brings the
progress back. Rules that must hold: the phone stays the working copy and a failed backup never gets in the way; a restore combines
(`app/js/merge.js`: for each word, sentence, unit and day the copy that is further along wins) and sets aside what was on the phone under
`coopanese.v1.before-restore`; a save names the copy it was built on, and if the store holds another the relay refuses and the phone combines the
two, so a backup is never overwritten blindly; an unfinished setup is never uploaded; the speech key is never part of a copy; a demo never talks
to the backup. The app shows nothing about backup until the relay answers that its store works (`testBackup` in `Code.gs` has run), so the app
and the relay can be updated in either order. The backup file holds the learner's name and code so the owner can look up a lost code.
