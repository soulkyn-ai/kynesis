// Letting a language model move a persona. Two ways, both end as beats on a stage:
//
// 1. Tags in the reply. The model writes "[smile] Hi! [jump] Look at that. [look left]"; parseTags() returns the clean
//    text (for the voice and the caption) and the beats, each placed where its tag stood; perform() speaks the audio
//    and fires each beat when the speech reaches that place. Tags cost no extra round trip and carry their timing, so
//    they are the default for a talking companion. systemPrompt() is the paragraph that teaches them to the model.
//
// 2. A tool call. toolSchema() is one function ("avatar") whose enums are this persona's own expressions and the
//    stage's actions; fromToolCall() turns a call's arguments into beats; stage.beat() does one.
//
// Nothing here needs a browser: it works on anything shaped like ControlStage.
import type { Beat } from './persona'

/** what the control layer needs of a stage (a Stage is one) */
export interface ControlStage {
  readonly expressions: string[]
  readonly actions: readonly string[]
  readonly persona?: { name?: string } | null
  beat(b: Beat): void
  speak(audio: string | Blob | ArrayBuffer | Response, options?: { text?: string; beats?: Beat[]; seconds?: number }): Promise<void>
  /** a voice that arrives in pieces (see Stage.speakStream); perform() uses it for a ReadableStream or async iterable */
  speakStream?(source: ReadableStream<StreamPiece> | AsyncIterable<StreamPiece>, options?: { text?: string; beats?: Beat[] }): unknown
}
/** a piece of a streamed voice (see kynesis/voice StreamChunk) */
type StreamPiece = Uint8Array | ArrayBuffer | ArrayBufferView | Float32Array
const streamed = (x: unknown): x is ReadableStream<StreamPiece> | AsyncIterable<StreamPiece> =>
  !!x && typeof x === 'object' && !(x instanceof Blob) && (typeof (x as ReadableStream).getReader === 'function' || Symbol.asyncIterator in x)

/** where a "look" tag or tool argument points: x, y in -1..1, y up */
export const LOOKS: Record<string, [number, number] | null> = {
  left: [-0.8, 0], right: [0.8, 0], up: [0, 0.7], down: [0, -0.7], away: [0.8, -0.3], center: null, forward: null, 'at me': null, 'at you': null,
}

export interface Parsed {
  /** the reply without its tags, for the voice and the caption */
  text: string
  /** each tag as a beat, `pos` its place in the clean text, 0..1 */
  beats: Beat[]
  /** tags that are not this persona's, removed and listed */
  unknown: string[]
}

/** how long a mood set by a tag stays when nothing replaces it, seconds */
const MOOD_HOLD = 6

/** the paragraph that teaches a model the tags this stage knows */
export function systemPrompt(stage: ControlStage): string {
  const looks = Object.keys(LOOKS).filter((k) => !k.includes(' '))
  return [
    'You have an animated body. Put a tag in square brackets where the move should happen while you speak:',
    `expressions: ${[...stage.expressions, 'neutral'].map((e) => `[${e}]`).join(' ')}`,
    `actions: ${stage.actions.map((e) => `[${e}]`).join(' ')}`,
    `gaze: ${looks.map((e) => `[look ${e}]`).join(' ')}`,
    'An expression stays until the next one. Use one or two tags per reply, only when they fit what you are saying.',
    'The tags are removed before the text is shown or spoken.',
  ].join('\n')
}

/** "[smile] Hi! [jump] hello" -> { text: "Hi! hello", beats: [{ mood: 'smile', pos: 0 }, { do: 'jump', pos: 0.44 }] } */
export function parseTags(raw: string, stage: Pick<ControlStage, 'expressions' | 'actions'>): Parsed {
  const expressions = new Set(stage.expressions), actions = new Set<string>(stage.actions)
  const found: { at: number; beat: Beat }[] = [], unknown: string[] = []
  let text = '', last = 0
  // a tag may end with a strength, "[smile 0.5]": how strongly an expression shows, or an action's power
  for (const m of raw.matchAll(/\[([a-z_ ]{2,24}?)(?:\s+(0(?:\.\d+)?|1(?:\.0+)?|\.\d+))?\]/gi)) {
    text += raw.slice(last, m.index)
    last = m.index + m[0].length
    const tag = m[1].trim().toLowerCase().replace(/\s+/g, ' '), at = text.length
    const n = m[2] === undefined ? undefined : Math.max(0, Math.min(1, parseFloat(m[2])))
    if (tag === 'neutral') found.push({ at, beat: { mood: null } })
    else if (expressions.has(tag)) found.push({ at, beat: { mood: tag, hold: MOOD_HOLD, ...(n === undefined ? {} : { strength: n }) } })
    else if (actions.has(tag.replace(/ /g, '_'))) found.push({ at, beat: { do: tag.replace(/ /g, '_'), ...(n === undefined ? {} : { power: n }) } })
    else if (tag.startsWith('look ') && tag.slice(5) in LOOKS) found.push({ at, beat: { look: LOOKS[tag.slice(5)] } })
    else unknown.push(tag)
  }
  text += raw.slice(last)
  const n = Math.max(1, text.length)
  const clean = text.replace(/[ \t]{2,}/g, ' ').replace(/ ([,.!?;:])/g, '$1').trim()
  return { text: clean, beats: found.map((f) => ({ ...f.beat, pos: f.at / n })), unknown }
}

/** one function for a model that calls tools: its enums are this persona's expressions and the stage's actions */
export function toolSchema(stage: ControlStage) {
  return {
    type: 'function' as const,
    function: {
      name: 'avatar',
      description: `Move ${stage.persona?.name || 'the character'}'s animated body. Send one or several actions; they play in order.`,
      parameters: {
        type: 'object',
        properties: {
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                emote: { type: 'string', enum: [...stage.expressions, 'neutral'], description: 'Facial expression to show.' },
                hold: { type: 'number', description: 'Seconds to keep the expression; omit to keep it until the next one.' },
                do: { type: 'string', enum: [...stage.actions], description: 'A short body motion.' },
                power: { type: 'number', minimum: 0, maximum: 1 },
                look: { type: 'string', enum: Object.keys(LOOKS), description: 'Where the eyes and head turn.' },
                at: { type: 'number', description: 'Seconds from now. Omit for immediately.' },
              },
            },
          },
        },
        required: ['actions'],
      },
    },
  }
}

/** an "avatar" tool call's arguments (an object or its JSON) -> beats. Throws on text that is not JSON */
export function fromToolCall(args: unknown): Beat[] {
  const a = (typeof args === 'string' ? JSON.parse(args) : args) as { actions?: Record<string, unknown>[] } | null
  const out: Beat[] = []
  for (const x of Array.isArray(a?.actions) ? a.actions : []) {
    if (!x || typeof x !== 'object') continue
    const b: Beat = {}
    if (typeof x.at === 'number' && x.at > 0) b.at = x.at
    if (typeof x.emote === 'string') { b.mood = x.emote === 'neutral' ? null : x.emote; if (typeof x.hold === 'number') b.hold = x.hold }
    if (typeof x.do === 'string') { b.do = x.do; if (typeof x.power === 'number') b.power = x.power }
    if (typeof x.look === 'string' && x.look in LOOKS) b.look = LOOKS[x.look]
    if ('mood' in b || b.do || 'look' in b) out.push(b)
  }
  return out
}

/** Acts a parsed reply: with audio, speaks it and fires each beat when the speech reaches its place; without audio,
 *  spreads the beats over `seconds` (default: the time it takes to read the text). Audio still arriving (a ReadableStream
 *  or an async iterable of pieces, on a stage with speakStream) plays as it comes, its length unknown: each beat fires
 *  when the voice reaches its word. Returns the timers' cancel */
export function perform(stage: ControlStage, parsed: Pick<Parsed, 'text' | 'beats'>, audio?: string | Blob | ArrayBuffer | Response | ReadableStream<StreamPiece> | AsyncIterable<StreamPiece> | null, seconds?: number): () => void {
  if (audio && streamed(audio)) {
    if (stage.speakStream) { stage.speakStream(audio, { text: parsed.text, beats: parsed.beats }); return () => {} }
    audio = typeof ReadableStream !== 'undefined' && audio instanceof ReadableStream ? new Response(audio) : null   // a stage without streams: one clip
  }
  if (audio) {
    void stage.speak(audio, { text: parsed.text, beats: parsed.beats, seconds })
    return () => {}
  }
  const T = seconds ?? Math.max(1.5, parsed.text.length / 15)
  const timers = parsed.beats.map((b) => setTimeout(() => stage.beat(b), (typeof b.pos === 'number' ? b.pos * T : typeof b.at === 'number' ? b.at : 0) * 1000))
  return () => timers.forEach(clearTimeout)
}

/** Runs the beats of a tool call: each at its `at` seconds from now. Returns the timers' cancel */
export function runBeats(stage: Pick<ControlStage, 'beat'>, beats: Beat[]): () => void {
  const timers = beats.map((b) => setTimeout(() => stage.beat(b), (typeof b.at === 'number' ? b.at : 0) * 1000))
  return () => timers.forEach(clearTimeout)
}
