---
name: demo-tutorial
description: Create narrated tutorial GIFs and MP4s of app screens under docs/demo (scene in scenes.js, renderers in demo.html, mock pages in docs/mock-screens, voice-over via voiceover.py). Use when asked to add, redo or fix a demo, tutorial, walkthrough video or GIF for a page or flow of the Pocket Pixel app, or when the user mentions docs/demo, scenes.js, mock screens or voice-over.
---

# Demo tutorials

A tutorial is one scene: a list of steps, each rendered as a still frame (a mock screen, a highlight box, an arrow, a caption) and stitched into `<id>.gif` and, with narration, `<id>.mp4`. Nothing runs the real app.

## Files

- `docs/demo/scenes.js`: scene data. One object per tutorial, `{ id, steps: [...] }`.
- `docs/demo/demo.html`: the `screens` object holds renderers keyed by `screen`. Helpers: `frame`, `sheet`, `field`, `btn`, `win`, `note`, `back`.
- `docs/mock-screens/*.html` + `mock.css`: static copies of real screens. A renderer shows one with `frame('../mock-screens/x.html')`, optionally with a sheet on top.
- `docs/demo/build.mjs <id> [--no-gif]`: screenshots every step with headless Chrome, writes the GIF, and writes the MP4 to `out/<id>.mp4` if `out/audio/<id>.m4a` exists. Pass `--no-gif` when only the video is wanted (the README embeds the existing GIFs, so the default stays on). Without audio and with `--no-gif`, nothing is written, so check frames with the manual screenshots in the workflow below.
- `docs/demo/voiceover.py <id>`: ElevenLabs narration and music, writes `out/audio/<id>.m4a` and updates `out/audio/timings.json` (`out/audio/` is gitignored).

Step fields: `screen`, `ms`, `cap` (on-screen caption, playful medieval RPG voice: "thy", "adventurer"), `say` (voice-over, plain modern English, no em dashes), `target` (CSS selector, prefix `frame:` for selectors inside the mock iframe), `tap: true` (pointing hand), `pos` (`above|below|top|bottom` caption placement), plus any custom field a renderer reads (`filled`, `text`, `top`).

## Workflow

1. Read the real screen (`packages/app/src/app/...` and its `components/` folder). Captions must describe real behaviour and in-app wording. Do not invent features. Note what is not covered.
2. Pick the mock. Reuse an existing one if it shows the section. If the section is below the fold or on another page, copy the mock and scroll it (`data-top`, a URL param, or a small script), or generate a new `docs/mock-screens/<id>-*.html` in the same pixel style. Never edit `mock.css` or an existing mock for one scene.
3. Write 5 to 10 steps, 2 to 4.5 s each. One idea per step. Forms and sheets with no mock are built in the renderer with `sheet()`, `field()`, `btn()` over the page frame, like `log-manual` does for home.
4. Prefix new renderer keys with the scene id (`debts-new`, `profile-vault-sheet`).
5. Build GIF: `node docs/demo/build.mjs <id>`.
6. Look at the frames. Screenshot each step the way `build.mjs` does (same Chrome flags, url `docs/demo/demo.html#<id>/<i>`) into the scratchpad, then Read the PNGs. Check: highlight on the right element, caption not covering the target, nothing clipped. A PNG of about 3 KB is a blank page. Fix `target` and `pos` until every frame is right.
7. Voice-over, once the captions are final: `ELEVENLABS_API_KEY=<key> python3 docs/demo/voiceover.py <id>`, then `node docs/demo/build.mjs <id>` again for the MP4. The script needs only Python 3, ffmpeg and node. Set `ELEVENLABS_VOICE_ID` if the default voice is not in your account. This sends the `say` text to ElevenLabs. Lines are cached in `docs/demo/out/audio/.cache`, so a re-run only pays for changed lines. Run it once per scene, not once per edit. Never paste the key into the repo or the chat.
8. Pull one frame from each MP4 and GIF with ffmpeg and look at it before reporting done.

## Several scenes at once

Spawn one agent per scene (use `pam`, the UI agent), all in one message so they run in parallel. Brief each with: the scene id, the page and component paths, "copy the existing pattern", and these rules, because every agent edits the same two files:

- Edit `scenes.js` and `demo.html` only with Edit and small unique anchors, never Write. Append the scene before the final `];` that precedes `if (typeof module`. Add renderers before the `};` that precedes `const [sceneId`.
- Do not touch `mock.css`, `build.mjs`, `voiceover.py` or `out/audio/`. New mocks go in `docs/mock-screens/<id>-*.html`.
- Do not run `voiceover.py` (it rewrites `timings.json`, so parallel runs race). The lead runs it per scene, in sequence, at the end.
- Do not run Prettier on `scenes.js` or `demo.html`, and do not commit.
- Screenshot and Read every frame before reporting.

When the agents finish, the lead checks the merge before building everything.

## Pitfalls

- Do not run Prettier on `demo.html`. It was never formatted with it, and one run rewrites the whole file. `scenes.js` is already stable under Prettier. If a bulk reformat happens by accident, restore the original and keep only the added lines.
- After any merge or bulk edit of `demo.html`, syntax-check the script before building: extract the first `<script>` body to a file and run `node --check` on it. One stray brace makes every frame a blank dark page, and `build.mjs` still exits 0 and writes a black GIF and MP4. A full `build.mjs` run with no id then overwrites the working GIFs of every older scene too.
- Rebuild one scene while iterating (`build.mjs <id>`). Run all scenes only after the syntax check and a viewed sample frame.
- A `target` selector that matches nothing makes the overlay code throw (it calls `getBoundingClientRect` on null), so the frame has no highlight, arrow or caption. Check the selector against the mock's real markup.
- Mock data is static (month, budgets, names). Keep captions from naming dates or numbers that the mock does not show.
- Android-only entries (SMS) are absent from iOS-style mocks. Say so in the caption when it matters.
