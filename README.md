# Kynesis

Living 2.5D characters for the web: a character that breathes, blinks, talks with lip sync, emotes, jumps and
reacts to touch, standing in a room that can be relit, and that a language model can drive while it speaks.

TypeScript, WebGL2, no runtime dependency. About 240 KB of JavaScript, built to `dist/`. Version 0.2.0.

```js
import { createStage } from './dist/kynesis.js'

const stage = createStage({ canvas, roomCanvas, base: '/data/' })
await stage.load('personas/vera.json')

stage.say('hello')                                   // a recorded line of the persona, with its body beats
stage.speak(urlFromYourServer, { text })             // audio made at run time, lip-synced
stage.mood('smile', 3)                               // an expression, for three seconds
stage.act('jump')                                    // also nod, shake, tilt, and wave / raise / shrug / flap when the character has them
canvas.onclick = e => stage.touch(e.clientX, e.clientY)   // the zone hit reacts: a mood, a move, a line
```

## What is in it

| Module | What it does |
|---|---|
| `Player` (`dist/index.js`) | draws and animates one character package: idle, blink, gaze, expressions, actions, hair and soft-body motion, full-body stance |
| `createSpeech` (`dist/voice.js`) | plays audio and moves the mouth with it |
| `createRoom` (`dist/room.js`) | one picture of a room, relit in the browser from its depth and normal maps: the room's own lamps on a dimmer, a light that follows the pointer, shadows, a little parallax |
| `createStage` (`dist/stage.js`) | puts the three together and runs a **persona**: recorded lines with beats, moods with strength, a jump the chest, hair and hem feel, redrawn gesture poses, idle life in four styles, touch zones, the character lit by its room and by the light under the pointer |
| control (`dist/control.js`) | lets a language model move the character: tags in its reply, or a tool call |

`dist/kynesis.js` exports all of it.

## Speech

The mouth takes its shape from the words when the text is known, and from loudness alone when it is not. Audio can
be a finished file or a stream that plays while it arrives:

```js
stage.speak(url, { text: 'Hi. Look at that!' })              // lips follow the words; { timings } if your TTS gives them
const s = stage.openStream({ format: 'pcm16', sampleRate: 24000, text })
for await (const chunk of replyAudio) s.push(chunk)          // starts talking on the first pieces
s.end()
```

[`docs/VOICE.md`](docs/VOICE.md) has the timing formats accepted and the streaming paths per audio format.

## Driven by a language model

The model writes tags where the move should happen; the library strips them and fires each one when the speech
reaches that point.

```js
import { systemPrompt, parseTags, perform, toolSchema, fromToolCall, runBeats } from './dist/kynesis.js'

const prompt = systemPrompt(stage)       // teaches the tags this persona knows: its expressions, the actions, [look ...]
const parsed = parseTags('[smile] Hi. [jump] Look at that!', stage)
// parsed.text === 'Hi. Look at that!'   → send this to your TTS and show it
await perform(stage, parsed, audioUrl)   // speaks it, lip-synced, each move in its place

// or as a tool: one function whose enums are this persona's own expressions and actions
const tool = toolSchema(stage)
runBeats(stage, fromToolCall(toolCallArguments))
```

## What it reads

- **A character package**: the LivLiv package format 4.x (`model.json` + textures, or one `.livliv` file). The
  format is LivLiv's and is documented in [`upstream/FORMAT.md`](upstream/FORMAT.md).
- **A persona file**: one small JSON naming the character, its room, its lines and its reactions.
  [`docs/PERSONA.md`](docs/PERSONA.md).
- **A room folder**: a picture, its depth map, its normal map and a lights-off version.
  [`docs/ROOM.md`](docs/ROOM.md).
- **Limbs and poses** (optional, our extension fields in a package): arm and wing layers, and redrawn gesture
  poses the engine swaps to. [`docs/LIMBS.md`](docs/LIMBS.md).

The repository ships no characters, rooms or voices.

## The example page

`demo/index.html` is a complete page built on the stage: a tab per persona, a loader, talk / mood / move / shot
controls, room light, touch zones, and a box to act a tagged reply. It reads its data from `?data=<url>` (default
`../`), a folder holding `personas/index.json`, `personas/`, `packages/`, `rooms/` and `audio/`. Serve the
repository with any static file server and open it; without data it says so. `demo/room.html` shows a room alone.

To deploy a page of your own you need `dist/`, your page, and your data folder. Everything is static files with
relative paths. The room is drawn on a canvas, not in a frame, so it works on sites that forbid framing.

## Build and test

```
npm ci
npm run build     # dist/
npm run check     # types
npm test          # 299 tests
```

`dist/` is committed so a page can import it without a build step.

## Licence and credits

Kynesis is licensed under the **Apache License 2.0** ([LICENSE](LICENSE), [NOTICE](NOTICE)).

- The character engine is derived from **[LivLiv Player](https://github.com/livliv-dev/player)** 0.6.2 by LivLiv
  (Apache-2.0). Most of `src/` is their work: the renderer, the motion, the lip sync, the package format. We
  removed webcam tracking, VRM and PNGTuber support. Ours: the room, the stage and the persona format, the control
  layer, limbs and gesture poses, the jump and what it does to hair, chest and hem, idle life, the lamp on the
  character, lip shapes from text and streamed speech. Files of theirs that we changed say so at the top. A package that asks for a watermark still gets
  it, exactly as in their player.
- The room module adapts the method and the shadow-march shader of
  **[playbanana3](https://github.com/xikhar/playbanana3)** by Shikhar Mishra (MIT).
- The "lights out" picture of a room is an idea from **[open-scenes](https://github.com/egeozin/open-scenes)** by
  Ege Ozin and contributors (MIT). None of its code is used.

Their licences and notices are in [`upstream/`](upstream/).
