# The voice: lip shapes and streaming

A character has five mouth drawings: closed, half, open, round and wide. While it talks, the stage chooses one of
them for every frame. It can choose in two ways:

- **from loudness** (always available): how loud the voice is now opens the mouth, and the sound's spectrum guesses
  round or wide.
- **from the words** (when the text is known, the default): the sentence is turned into the shapes the lips go
  through (closed on m / b / p, round on oo / o / w, wide on ee / i / s, open on ah / a), and those shapes are spread
  over the parts of the audio where the voice is really heard. The mouth stays closed in every real silence whatever
  the text says, and loudness still sets how far each shape opens, so a quiet syllable opens less.

```js
const stage = createStage({ canvas, lipSync: 'text' })   // 'text' (default) or 'loudness'
stage.speech.lipSync = 'loudness'                        // can also be switched at any time
```

With no text and no timings, the mouth follows loudness exactly as before. A volume of 0 still moves the mouth.

## Speaking with text

`say()` (a recorded line of the persona) already knows its text. `speak()` takes it as an option:

```js
stage.speak(audioUrl, { text: 'Natural twenty! Ha!' })
```

The text is read as English spelling: common letter pairs (th, sh, ch, ph, ck, ng, qu), vowel teams (ee, ea, oo, ou,
ow, ai, ay, oi, igh…), a silent final e and the long vowel it makes, doubled letters, frequent words that are not
spelled the way they sound, and numbers and symbols read as words ("20%" is "twenty percent"). Spelling is only an
estimate of the sound. Timings from the speech server replace it.

### Timings

If the speech server returns timings, pass them as `timings` to `speak()` or `say()`. Times are in seconds from the
start of the audio. Three shapes are accepted.

**Word timings.** Each word's shapes are spread across its own time.

```js
stage.speak(audio, { text, timings: [
  { word: 'Natural', start: 0.12, end: 0.55 },
  { word: 'twenty', start: 0.58, end: 0.97 },
] })
```

**Viseme or phoneme timings.** Each entry gives a shape directly. Accepted names: `viseme` as one of the five shape
names, a common viseme name (`sil`, `PP`, `FF`, `TH`, `DD`, `kk`, `CH`, `SS`, `nn`, `RR`, `aa`, `E`, `I`, `O`, `U`), or a
number of the common 0–21 viseme set; `phoneme` as ARPAbet (`AA1`, `M`, `UW`…) or IPA (`ɑ`, `m`, `u`…).

```js
stage.speak(audio, { text, timings: [
  { phoneme: 'N', start: 0.12, end: 0.18 },
  { phoneme: 'AE1', start: 0.18, end: 0.30 },
  { viseme: 'PP', start: 0.62, end: 0.70 },
] })
```

**Character alignment.** Each character of the text has a start and end time, and each letter group gets the times
of its own letters. The text can be left out: it is the characters joined together.

```js
stage.speak(audio, { timings: {
  characters: ['H', 'i', ' ', 'm', 'o', 'm'],
  character_start_times_seconds: [0.10, 0.18, 0.26, 0.30, 0.38, 0.52],
  character_end_times_seconds:   [0.18, 0.26, 0.30, 0.38, 0.52, 0.60],
} })
```

Entries that can't be used are skipped. Between timed entries, and after the last one, the mouth follows loudness.

### The pieces, for your own player

`kynesis/voice` (and the main entry) export the pure functions underneath:

- `textToVisemes(text)`: the words, each with its shapes and its place in the text, plus a closed pause at
  punctuation.
- `shapeParams(shape)`: the two numbers the renderer takes (`mouthOpen`, `vowel`).
- `soundShape(name)`: a viseme or phoneme name mapped to a shape.
- `timedShapes(timings)`: timings turned into shapes over time.
- `LipPlan`: text and/or timings fitted onto a loudness envelope.

Another language is a new `VisemeLanguage` table (spelling rules, exception words, number reading, symbols,
pauses) passed to these functions, not new code.

## Streaming

In a live chat the voice is often generated while it is being sent. A stream starts playing as soon as the first
pieces arrive.

```js
const voice = stage.openStream({ format: 'pcm16', sampleRate: 24000, text: firstWords })
socket.onmessage = (e) => voice.push(e.data)   // ArrayBuffer, Uint8Array or Float32Array pieces
// more text while the reply is still being written:  voice.text(' and more words')
socket.onclose = () => voice.end()
```

`stage.speakStream(source, options)` does the same from a `ReadableStream`, an async iterable, or a `fetch` `Response`.
Both return the stream: `push(chunk)`, `text(more)`, `end()`, `stop()`, and `path`, `ended`, `underruns` to read.

| Option | Default | Meaning |
|---|---|---|
| `format` | from the first bytes | `'pcm16'`, `'float32'`, `'wav'` or `'encoded'` (MP3, WebM/Opus, Ogg). Without it: a RIFF header means WAV, MP3/Ogg/WebM/FLAC headers mean encoded, anything else is 16-bit PCM. A `Float32Array` piece is always samples |
| `sampleRate` | 24000 | raw PCM's rate (a WAV states its own) |
| `channels` | 1 | raw PCM's channels, interleaved; the first one is played |
| `jitterMs` | 120 | how much sound is buffered before playback starts, and again after the buffer runs dry |
| `mimeType` | from the first bytes | encoded audio's type for MediaSource |
| `text`, `timings` | | as for `speak()`; `text(more)` adds words later |
| `beats` | | beats as in a persona: `word:<w>` fires when that word is reached, a number fires at that many seconds of sound, `pos` fires at the word at that place in the text |
| `onStart` | | the first sound is heard |
| `onEnd` | | it is over: played to the end, stopped, or failed (called once) |
| `onUnderrun` | | the buffer ran dry during playback; the voice pauses and resumes once `jitterMs` has filled again |
| `onPath(path)` | | how it plays: `'pcm'`, `'mediasource'` or `'buffered'` |
| `onProgress(heard, words)` | | while playing: seconds of sound heard so far (stalls are not counted), and the words with their start times |

The three ways a stream can play:

- **pcm** (raw PCM and WAV): each piece is decoded as it arrives. A piece may end in the middle of a sample, and
  the leftover byte waits for the next piece, so nothing shifts. Pieces are scheduled back to back on Web Audio,
  each starting at the exact sample where the previous one ends. After the buffer has run dry, the first piece
  fades in over 2 ms. The mouth follows loudness from the first piece, and the words when `text` is given.
- **mediasource** (encoded audio of a type the browser's MediaSource accepts, e.g. WebM/Opus or MP3): a media element
  plays it as it arrives, routed through the stage's volume. The mouth follows the measured output loudness, and
  the words placed on it.
- **buffered** (encoded audio MediaSource doesn't accept, e.g. Ogg in most browsers): the stream is kept until
  `end()`, then played like a recorded clip.

`stop()` fades the stream out in about 12 ms and leaves nothing scheduled. Starting another line (`say`, `speak`,
another stream) or calling `stage.stop()` interrupts the current stream.

`perform(stage, parsed, source)` from `kynesis/control` takes a `ReadableStream` or an async iterable as its audio.
The length doesn't need to be known: each tag's beat fires when the voice reaches its word.

### Streaming a reply, in five lines

```js
const parsed = parseTags(replyText, stage)                         // "[smile] Hi! [jump] Look at that."
const res = await fetch('/speak', { method: 'POST', body: parsed.text })
stage.speakStream(res, { text: parsed.text, beats: parsed.beats, // WAV or raw PCM as it is made
  onUnderrun: () => console.log('waiting for the voice'),
  onEnd: () => console.log('done') })
```
