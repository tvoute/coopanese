# Tone Line

**Pitch for Thomas:** Coopanese now looks like ink on paper, and the only colour in it is the sound of Mandarin: every word carries the shape of its tones, and when you speak, your own voice is drawn over that shape.

## Concept
Calm paper, black ink, no brand colour. Colour means tone: red high, amber rising, green low, blue falling, grey neutral. Pinyin wears it; characters stay ink. Marks and shapes always accompany colour.

## Signature
The tone line: a small drawn contour under hero words (as spoken, after tone changes), the soft target band in the speaking chart with the learner's voice in ink on top, the options in tone ear, the cells in Progress, 早安 on Today, and 好了 when a session ends.

## Main changes
- **Flashcards:** one card, character as hero, tap to reveal, Again / Got it (Hard, Easy kept).
- **Drills:** one pinned action; feedback rises as a sheet with Continue in the same place.
- **Speak:** chart first, verdict in words, score small and marked approximate.
- **Today:** one hero action, honest pace, a clear "today done".
- **Learn / unit:** route line of units; unit page with one primary action.
- **Progress:** level line, words in memory, rhythm, tones, skills.
- **Onboarding, tests, family, settings:** same system; a four-tone primer before the skill test.

## Files
`app/css/tokens.css` and `app/css/app.css` are the whole design. Removed: `app/design/tokens.css`, `app/design/v2-app-patch.css`, `app/css/v2-map.css`. Run `node tools/sync.mjs /nonexistent/`; without that argument it copies the shared design files back (unused).

## Not finished
- Not tried on a real iPhone; screenshots are Chromium with stand-in fonts.
- Screen changes use CSS entry animations, not View Transitions.
- No swipe-to-grade; Dynamic Type not wired.
- The speaking screenshot uses a synthetic hum as the voice.
