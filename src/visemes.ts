// Mouth shapes from words. A character has five mouth drawings (closed, half, open, round, wide); this file turns the
// sentence being spoken into the shapes the lips go through, in order, each with a relative length, so the mouth can
// close on m / b / p, round on oo / o / w, spread on ee / i / s and open on ah. Pure functions, no browser.
//
//   textToVisemes("Hi, Tom!")  ->  [{ word: 'hi', targets: [half, open, wide] }, { pause }, { word: 'tom', ... }, { pause }]
//   shapeParams('round')       ->  { mouthOpen: 0.45, vowel: -1 }   (the two numbers the renderer takes)
//
// The spelling rules are data (VisemeLanguage): another language is another table, not new code. ENGLISH is the one
// here. Spelling is not sound, so this is an estimate; timings from a speech server (see Timings) replace it.

/** the five mouth drawings a character has */
export type MouthShape = 'closed' | 'half' | 'open' | 'round' | 'wide'
export const MOUTH_SHAPES: readonly MouthShape[] = ['closed', 'half', 'open', 'round', 'wide']

/** one shape the lips go through; `weight` is its relative length (about 1 = 70 ms of ordinary speech) */
export interface MouthTarget {
  shape: MouthShape
  weight: number
  /** the characters of the text it comes from, [start, end), when the word was read letter by letter (not for a number
   *  read out, or a whole-word exception) */
  span?: [number, number]
}

/** a word of the text and its shapes; or a pause (punctuation): one closed target */
export interface VisemeWord {
  /** the word as it is said ("twenty" for "20"), lower case; '' for a pause */
  word: string
  /** where it stands in the text: characters [at, end) */
  at: number
  end: number
  targets: MouthTarget[]
  pause?: boolean
}

type T = [MouthShape, number]
/** a language's spelling rules. Rules are tried in order at each letter of a lower-case word; the first whose pattern
 *  matches there (a regular expression, tested at that position against the whole word, so ^ $ and look-arounds
 *  work) gives the shapes and eats what it matched */
export interface VisemeLanguage {
  rules: [string, T[]][]
  /** whole words read another way than their spelling says (lower case, apostrophes removed) */
  words?: Record<string, T[]>
  /** a doubled consonant is one sound (ll, ss, mm) */
  doubles?: boolean
  /** a number token (digits, separators, an ordinal ending) -> words */
  number?: (token: string) => string
  /** a symbol -> words; `currency` symbols are said after the number that follows them ("$5" -> "five dollars") */
  symbols?: Record<string, string>
  currency?: string
  /** punctuation -> the length of the closed pause it brings */
  pauses?: Record<string, number>
  /** a letter no rule matched */
  other?: T[]
}

// weights: a vowel about 100 ms, a consonant 40-70 ms, a lip closure long enough to show (the renderer holds a drawing
// at least 55 ms)
const V = 1.4, C = 0.6, P = 1.0, G = 0.8
const NOT_V = '[^aeiouy]'

/** English, from spelling. Covers the common digraphs and vowel teams, silent final e and the long vowel it makes,
 *  doubled letters, and the frequent words spelling gets wrong */
export const ENGLISH: VisemeLanguage = {
  rules: [
    ["['’-]", []],
    // silent or merged letters
    ['^kn', [['half', C]]], ['^wr', [['round', C]]], ['^ps', [['wide', C]]], ['^gn', [['half', C]]],
    ['mb$', [['closed', P]]], ['gh(?=t)', []], ['gh$', []],
    // endings
    ['tion', [['round', 0.7], ['half', 0.6], ['half', C]]], ['sion', [['round', 0.7], ['half', 0.6], ['half', C]]],
    ['ture', [['round', 0.7], ['half', 1.1]]], ['ous$', [['half', 1], ['wide', C]]], ['le$', [['half', 0.9]]],
    // vowel teams
    ['igh', [['open', G], ['wide', G]]], ['ough(?=t)', [['round', V]]], ['ough', [['round', V]]], ['augh', [['round', V]]],
    ['eau', [['round', V]]], ['eye', [['open', G], ['wide', G]]],
    ['ee', [['wide', V]]], ['ea', [['wide', V]]], [`(?<=^${NOT_V}{1,3})ie$`, [['open', G], ['wide', G]]], ['ie', [['wide', V]]], ['ei', [['wide', V]]],
    ['ey$', [['wide', 1.2]]], ['ey', [['open', G], ['wide', G]]],
    ['oo', [['round', V]]], ['ou', [['open', 0.6], ['round', G]]], ['ow', [['open', 0.6], ['round', G]]], ['oa', [['round', V]]],
    ['oe$', [['round', V]]], ['ue', [['round', 1.3]]], ['ew', [['round', 1.3]]], ['ui', [['round', 1.3]]],
    ['oi', [['round', 0.7], ['wide', 0.7]]], ['oy', [['round', 0.7], ['wide', 0.7]]],
    ['ai', [['open', 0.6], ['wide', G]]], ['ay', [['open', 0.6], ['wide', G]]], ['au', [['round', 1.3]]], ['aw', [['round', 1.3]]],
    ['ar', [['open', V], ['half', 0.4]]], ['or', [['round', V], ['half', 0.4]]],
    ['er', [['half', 1.2]]], ['ir', [['half', 1.2]]], ['ur', [['half', 1.2]]],
    // a vowel, one consonant and a silent e: the vowel says its name (make, time, home, use, these)
    [`a(?=${NOT_V}e$)`, [['open', G], ['wide', G]]], [`i(?=${NOT_V}e$)`, [['open', G], ['wide', G]]],
    [`o(?=${NOT_V}e$)`, [['round', V]]], [`u(?=${NOT_V}e$)`, [['round', 1.3]]], [`e(?=${NOT_V}e$)`, [['wide', 1.3]]],
    // silent final e (after a consonant, in a word with a vowel before it); "be", "the", "she" keep theirs
    [`(?<=[aeiouy].*${NOT_V})e$`, []], [`(?<=[aeiouy].*${NOT_V})es$`, [['wide', C]]],
    // y: a consonant at the start, "eye" ending a short word (my, why, fly), "ee" ending a longer one
    ['^y', [['wide', 0.5]]], [`(?<=^${NOT_V}{1,3})y$`, [['open', G], ['wide', G]]], ['y$', [['wide', 1.2]]], ['y', [['wide', 1]]],
    // single vowels
    ['a', [['open', V]]], ['e', [['wide', 1.1]]], ['i', [['wide', 1.1]]], ['o', [['round', 1.3]]], ['u', [['half', 1.1]]],
    ['[àáâäå]', [['open', V]]], ['[èéêë]', [['wide', 1.1]]], ['[ìíîï]', [['wide', 1.1]]], ['[òóôöø]', [['round', 1.3]]], ['[ùúûü]', [['round', 1.3]]],
    // consonants
    ['tch', [['round', 0.8]]], ['th', [['half', C]]], ['sh', [['round', 0.7]]], ['ch', [['round', 0.7]]], ['ph', [['half', C]]],
    ['wh', [['round', 0.7]]], ['ck', [['half', C]]], ['ng', [['half', C]]], ['qu', [['half', 0.4], ['round', 0.5]]],
    ['[mbp]', [['closed', P]]], ['[fv]', [['half', C]]], ['[szß]', [['wide', C]]], ['c(?=[eiy])', [['wide', C]]], ['ç', [['wide', C]]],
    ['x', [['half', 0.4], ['wide', 0.5]]], ['[jg](?=[eiy])', [['round', 0.6]]], ['j', [['round', 0.7]]], ['w', [['round', 0.7]]],
    ['r', [['round', 0.5]]], ['h', [['half', 0.4]]], ['[tdnlkgcq]', [['half', 0.5]]], ['ñ', [['half', C]]],
  ],
  words: {
    i: [['open', G], ['wide', G]], im: [['open', G], ['wide', G], ['closed', P]], ill: [['open', G], ['wide', G], ['half', C]],
    ive: [['open', G], ['wide', G], ['half', C]], id: [['open', G], ['wide', G], ['half', 0.5]],
    a: [['half', 0.8]], the: [['half', C], ['half', 0.8]], of: [['half', 0.8], ['half', C]], to: [['half', 0.5], ['round', 1.1]],
    do: [['half', 0.5], ['round', 1.2]], who: [['half', 0.4], ['round', 1.2]], you: [['wide', 0.5], ['round', 1.2]],
    your: [['wide', 0.5], ['round', 1.3]], youre: [['wide', 0.5], ['round', 1.3]], one: [['round', 0.7], ['open', 1], ['half', C]],
    once: [['round', 0.7], ['open', 1], ['half', C], ['wide', C]], two: [['half', 0.5], ['round', 1.3]],
    are: [['open', V], ['half', 0.4]], was: [['round', 0.7], ['half', 1], ['wide', C]], were: [['round', 0.7], ['half', 1.2]],
    said: [['wide', C], ['wide', 1.1], ['half', 0.5]], says: [['wide', C], ['wide', 1.1], ['wide', C]],
    come: [['half', 0.5], ['half', 1.1], ['closed', P]], some: [['wide', C], ['half', 1.1], ['closed', P]],
    done: [['half', 0.5], ['half', 1.1], ['half', C]], none: [['half', 0.5], ['half', 1.1], ['half', C]],
    gone: [['half', 0.5], ['round', 1.2], ['half', C]], love: [['half', 0.5], ['half', 1.1], ['half', C]],
    have: [['half', 0.4], ['open', 1.2], ['half', C]], give: [['half', 0.5], ['wide', 1.1], ['half', C]],
    live: [['half', 0.5], ['wide', 1.1], ['half', C]], move: [['closed', P], ['round', V], ['half', C]],
    eye: [['open', G], ['wide', G]], eyes: [['open', G], ['wide', G], ['wide', C]], buy: [['closed', P], ['open', G], ['wide', G]],
    our: [['open', 0.6], ['round', G], ['half', 0.4]], hour: [['open', 0.6], ['round', G], ['half', 0.4]],
    four: [['half', C], ['round', V]], could: [['half', 0.5], ['round', 1], ['half', 0.5]],
    would: [['round', 0.7], ['round', 1], ['half', 0.5]], should: [['round', 0.7], ['round', 1], ['half', 0.5]],
    been: [['closed', P], ['wide', V], ['half', C]], there: [['half', C], ['wide', 1.2], ['half', 0.4]],
    where: [['round', 0.7], ['wide', 1.2], ['half', 0.4]], what: [['round', 0.7], ['half', 1.1], ['half', 0.5]],
    oh: [['round', V]], ok: [['round', 1.1], ['half', 0.5], ['open', G], ['wide', G]], okay: [['round', 1.1], ['half', 0.5], ['open', G], ['wide', G]],
    ha: [['half', 0.4], ['open', V]], hm: [['closed', 1.6]], hmm: [['closed', 2]], mm: [['closed', 1.6]], mmm: [['closed', 2]],
    uh: [['half', 1.2]], um: [['half', 1], ['closed', P]], huh: [['half', 0.4], ['half', 1.2]],
  },
  doubles: true,
  number: englishNumber,
  symbols: { '%': 'percent', '&': 'and', '+': 'plus', '=': 'equals', '@': 'at', '#': 'number', '°': 'degrees', '×': 'times',
    '~': 'about', '$': 'dollars', '€': 'euros', '£': 'pounds', '¥': 'yen' },
  currency: '$€£¥',
  pauses: { ',': 1.6, ';': 2, ':': 2, '.': 3, '!': 3, '?': 3, '…': 3.5, '—': 1.6, '–': 1.6, '-': 1.6 },
  other: [['half', 0.4], ['open', 1]],
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion']

function below1000(n: number): string[] {
  const out: string[] = []
  if (n >= 100) { out.push(ONES[Math.floor(n / 100)], 'hundred'); n %= 100 }
  if (n >= 20) { out.push(TENS[Math.floor(n / 10)]); n %= 10; if (n) out.push(ONES[n]) }
  else if (n || !out.length) out.push(ONES[n])
  return out
}

function englishInteger(digits: string): string[] {
  digits = digits.replace(/^0+(?=\d)/, '')
  if (digits.length > 15) return [...digits].map((d) => ONES[+d])
  let n = Number(digits)
  if (n === 0) return ['zero']
  const out: string[] = []
  for (let s = SCALES.length - 1; s >= 0; s--) {
    const unit = 1000 ** s, part = Math.floor(n / unit)
    if (!part) continue
    out.push(...below1000(part)); if (s) out.push(SCALES[s])
    n -= part * unit
  }
  return out
}

const ORDINAL: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }

/** an English number token said as words: "20" twenty, "1,500" one thousand five hundred, "3.14" three point one four,
 *  "21st" twenty first */
export function englishNumber(token: string): string {
  const m = /^(\d+(?:[.,]\d+)*)(st|nd|rd|th)?$/i.exec(token)
  if (!m) return token
  let int = m[1], frac = ''
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(int)) int = int.replace(/,/g, '')   // thousands separators
  const dot = /^(\d+)[.,](\d+)$/.exec(int)
  if (dot) { int = dot[1]; frac = dot[2] }
  else int = int.replace(/[.,]/g, '')
  const words = englishInteger(int)
  if (m[2]) {
    const last = words[words.length - 1]
    words[words.length - 1] = ORDINAL[last] ?? (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th')
  }
  if (frac) words.push('point', ...[...frac].map((d) => ONES[+d]))
  return words.join(' ')
}

type Compiled = { lang: VisemeLanguage; rules: [RegExp, T[], boolean][] }
const compiled = new WeakMap<VisemeLanguage, Compiled>()
function compile(lang: VisemeLanguage): Compiled {
  let c = compiled.get(lang)
  if (!c) {
    // a rule that is one plain consonant letter (or a class of them) lets a doubled letter count once
    c = { lang, rules: lang.rules.map(([p, t]) => [new RegExp(p, 'yu'), t, /^(\[[^\]]+\]|[a-zß])$/u.test(p) && !/[aeiou]/.test(p.replace(/^\[|\]$/g, ''))]) }
    compiled.set(lang, c)
  }
  return c
}

/** one word (as written) -> its shapes. `at` is where it stands in the text, for the targets' spans */
export function wordVisemes(word: string, lang: VisemeLanguage = ENGLISH, at = 0): MouthTarget[] {
  const w = word.toLowerCase(), c = compile(lang)
  const whole = lang.words?.[w.replace(/['’-]/g, '')]
  if (whole) return whole.map(([shape, weight]) => ({ shape, weight, span: [at, at + w.length] as [number, number] }))
  const out: MouthTarget[] = []
  for (let i = 0; i < w.length;) {
    let hit = false
    for (const [re, targets, single] of c.rules) {
      re.lastIndex = i
      const m = re.exec(w)
      if (!m || !m[0].length) continue
      let j = i + m[0].length
      if (single && lang.doubles) while (j < w.length && w[j] === w[j - 1]) j++
      for (const [shape, weight] of targets) out.push({ shape, weight, span: [at + i, at + j] })
      i = j; hit = true
      break
    }
    if (!hit) {
      // a letter no rule knows: a syllable for a letter of a syllabic script, a short half-open for anything else
      const ch = String.fromCodePoint(w.codePointAt(i)!)
      const syllabic = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(ch)
      for (const [shape, weight] of syllabic ? (lang.other ?? [['open', 1]]) : [['half', 0.5] as T]) out.push({ shape, weight, span: [at + i, at + i + ch.length] })
      i += ch.length
    }
  }
  return out
}

const TOKEN = /(\d+(?:[.,]\d+)*(?:(?:st|nd|rd|th)(?!\p{L}))?)|([\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)|(\s[-–—]\s|[.!?…]+|[,;:–—])|(\S)/gu

/** The text -> its words' shapes, in order, with a closed pause at each comma, full stop and the like. Numbers and
 *  symbols are read as words ("20%" twenty percent). Each entry says where in the text it stands, so a caller can find
 *  where a word starts */
export function textToVisemes(text: string, lang: VisemeLanguage = ENGLISH): VisemeWord[] {
  const out: VisemeWord[] = []
  const spoken = (words: string, at: number, end: number) => {
    for (const w of words.split(/\s+/).filter(Boolean)) out.push({ word: w.toLowerCase(), at, end, targets: wordVisemes(w, lang, at).map((t) => ({ shape: t.shape, weight: t.weight })) })
  }
  let owed: { word: string; at: number; end: number } | null = null   // a currency symbol, said after its number
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index, end = at + m[0].length
    if (m[1]) {
      spoken(lang.number ? lang.number(m[1]) : m[1], at, end)
      if (owed) { spoken(owed.word, owed.at, owed.end); owed = null }
      continue
    }
    if (owed) { spoken(owed.word, owed.at, owed.end); owed = null }
    if (m[2]) out.push({ word: m[2].toLowerCase(), at, end, targets: wordVisemes(m[2], lang, at) })
    else if (m[3]) {
      const k = m[3].trim()
      const weight = Math.max(...[...k].map((ch) => lang.pauses?.[ch] ?? 0))
      if (weight > 0) {
        const last = out[out.length - 1]
        if (last?.pause) { last.targets[0].weight = Math.max(last.targets[0].weight, weight); last.end = end }
        else if (out.length) out.push({ word: '', at, end, targets: [{ shape: 'closed', weight }], pause: true })
      }
    } else if (m[4] && lang.symbols?.[m[4]]) {
      if (lang.currency?.includes(m[4])) owed = { word: lang.symbols[m[4]], at, end }
      else spoken(lang.symbols[m[4]], at, end)
    }
  }
  if (owed) spoken(owed.word, owed.at, owed.end)
  return out
}

/** what the renderer takes for a shape: mouthOpen 0..1 and vowel -1 (round) .. +1 (wide). The renderer shows the
 *  closed drawing under mouthOpen 0.12, the open one over 0.5, the half one between, and an open-enough mouth takes the
 *  round or wide drawing when |vowel| passes 0.65 */
export const SHAPE_PARAMS: Readonly<Record<MouthShape, { mouthOpen: number; vowel: number }>> = {
  closed: { mouthOpen: 0, vowel: 0 },
  half: { mouthOpen: 0.3, vowel: 0 },
  open: { mouthOpen: 0.8, vowel: 0 },
  round: { mouthOpen: 0.45, vowel: -1 },
  wide: { mouthOpen: 0.4, vowel: 1 },
}
export function shapeParams(shape: MouthShape): { mouthOpen: number; vowel: number } {
  return SHAPE_PARAMS[shape] ?? SHAPE_PARAMS.half
}

// ── timings a speech server may return (seconds from the start of the audio) ──

/** a word and when it is said */
export interface WordTiming { word: string; start: number; end: number }
/** a mouth shape or a sound and when: `viseme` (a shape name, a common viseme name such as PP / FF / aa / O / sil, or a
 *  number of the common 0-21 set) or `phoneme` (ARPAbet such as AA1 / M / UW, or IPA such as ɑ / m / u) */
export interface VisemeTiming { viseme?: string | number; phoneme?: string; start: number; end: number }
/** each character of the text and when it is said */
export interface CharacterTiming { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }
export type Timings = WordTiming[] | VisemeTiming[] | CharacterTiming

/** a shape between two times (seconds) */
export interface TimedShape { shape: MouthShape; start: number; end: number }

const ARPABET: Record<string, MouthShape> = {
  AA: 'open', AE: 'open', AH: 'half', AO: 'round', AW: 'open', AY: 'open', EH: 'wide', ER: 'half', EY: 'wide', IH: 'wide', IY: 'wide',
  OW: 'round', OY: 'round', UH: 'round', UW: 'round', B: 'closed', P: 'closed', M: 'closed', F: 'half', V: 'half', TH: 'half', DH: 'half',
  S: 'wide', Z: 'wide', SH: 'round', ZH: 'round', CH: 'round', JH: 'round', W: 'round', R: 'round', Y: 'wide', L: 'half', N: 'half',
  NG: 'half', T: 'half', D: 'half', K: 'half', G: 'half', HH: 'half', AX: 'half', IX: 'wide', UX: 'round', DX: 'half', Q: 'half',
}
// common viseme names (sil, PP, FF, TH, DD, kk, CH, SS, nn, RR, aa, E, I, O, U) and the 0-21 numbering
const VISEME_NAMES: Record<string, MouthShape> = {
  sil: 'closed', pp: 'closed', ff: 'half', th: 'half', dd: 'half', kk: 'half', ch: 'round', ss: 'wide', nn: 'half', rr: 'round',
  aa: 'open', e: 'wide', i: 'wide', o: 'round', u: 'round', pau: 'closed', sp: 'closed', silence: 'closed', rest: 'closed', x: 'closed',
}
const VISEME_IDS: MouthShape[] = ['closed', 'open', 'open', 'round', 'half', 'half', 'wide', 'round', 'round', 'open', 'round', 'open',
  'half', 'round', 'half', 'wide', 'round', 'half', 'half', 'half', 'half', 'closed']
const IPA: [RegExp, MouthShape][] = [
  [/^[mbpɱ]/u, 'closed'], [/^(?:aɪ|aʊ|[aɑɒæɐ])/u, 'open'], [/^[ouɔʊøœyʉɵw]/u, 'round'], [/^[ʃʒ]|^t͡?ʃ|^d͡?ʒ|^ɹ/u, 'round'],
  [/^[ieɛɪɨj]/u, 'wide'], [/^[sz]/u, 'wide'], [/^[əɜʌɚɝ]/u, 'half'],
]

/** which of the five shapes a viseme or phoneme name is (null: unknown) */
export function soundShape(name: string | number | undefined | null): MouthShape | null {
  if (typeof name === 'number') return VISEME_IDS[name] ?? null
  if (typeof name !== 'string') return null
  const s = name.trim()
  if (!s) return 'closed'
  if (/^\d+$/.test(s)) return VISEME_IDS[+s] ?? null
  if ((MOUTH_SHAPES as string[]).includes(s.toLowerCase())) return s.toLowerCase() as MouthShape
  const arpa = ARPABET[s.toUpperCase().replace(/[0-2]$/, '')]
  if (arpa && /^[A-Z]+[0-2]?$/.test(s)) return arpa
  const v = VISEME_NAMES[s.toLowerCase().replace(/^viseme_/, '')]
  if (v) return v
  for (const [re, shape] of IPA) if (re.test(s.toLowerCase())) return shape
  return arpa ?? (/[\p{L}]/u.test(s) ? 'half' : null)
}

const isChars = (t: Timings): t is CharacterTiming => !Array.isArray(t) && !!t && Array.isArray((t as CharacterTiming).characters)
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x)

/** Timings -> the shapes over time, plus the words when the timings carry them: `text` (the words, as one string) and
 *  `words` (its words, as textToVisemes gives them) and `starts` (when each of them starts, seconds; NaN for a pause).
 *  Word timings spread each word's shapes over its time; a character alignment gives each letter group the times of
 *  its own letters. Unusable entries are skipped; null when nothing is usable */
export function timedShapes(timings: Timings, lang: VisemeLanguage = ENGLISH): { shapes: TimedShape[]; text?: string; words?: VisemeWord[]; starts?: number[] } | null {
  if (isChars(timings)) {
    const ch = timings.characters, s = timings.character_start_times_seconds, e = timings.character_end_times_seconds
    if (!Array.isArray(s) || !Array.isArray(e)) return null
    // the characters as one text, and each character's place in it (a "character" may be more than one code unit)
    let text = ''
    const t0: number[] = [], t1: number[] = []
    for (let i = 0; i < ch.length; i++) {
      const c = String(ch[i] ?? '')
      for (let k = 0; k < c.length; k++) { t0.push(num(s[i]) ? s[i] : NaN); t1.push(num(e[i]) ? e[i] : NaN) }
      text += c
    }
    const words = textToVisemes(text, lang), shapes: TimedShape[] = [], starts: number[] = []
    const span = (a: number, b: number): [number, number] | null => {
      let lo = Infinity, hi = -Infinity
      for (let k = a; k < b; k++) { if (num(t0[k])) lo = Math.min(lo, t0[k]); if (num(t1[k])) hi = Math.max(hi, t1[k]) }
      return lo <= hi ? [lo, hi] : null
    }
    for (const w of words) {
      const whole = span(w.at, w.end)
      starts.push(w.pause || !whole ? NaN : whole[0])
      if (w.pause || !whole) continue
      // letter groups with their own letters' times; a group without (a number read out) shares the word's time
      const own = w.targets.every((t) => t.span) ? w.targets.map((t) => span(t.span![0], t.span![1])) : null
      if (own && own.every(Boolean)) {
        // targets that share a letter group split its time by weight
        for (let i = 0; i < w.targets.length;) {
          let j = i + 1
          while (j < w.targets.length && w.targets[j].span![0] === w.targets[i].span![0]) j++
          spread(w.targets.slice(i, j), own[i]![0], own[i]![1], shapes)
          i = j
        }
      } else spread(w.targets, whole[0], whole[1], shapes)
    }
    return { shapes, text, words, starts }
  }
  if (!Array.isArray(timings) || !timings.length) return null
  const first = timings.find((t) => t && typeof t === 'object') as Record<string, unknown> | undefined
  if (!first) return null
  if ('word' in first) {
    const list = (timings as WordTiming[]).filter((t) => t && typeof t.word === 'string' && num(t.start) && num(t.end) && t.end >= t.start)
    let text = ''
    const shapes: TimedShape[] = [], words: VisemeWord[] = [], starts: number[] = []
    for (const t of list) {
      if (text) text += ' '
      const own = textToVisemes(t.word, lang).map((w) => ({ ...w, at: w.at + text.length, end: w.end + text.length }))
      text += t.word
      const said = own.filter((w) => !w.pause)
      spread(said.flatMap((w) => w.targets), t.start, t.end, shapes)
      for (const w of own) { words.push(w); starts.push(w.pause ? NaN : t.start) }
    }
    return { shapes, text, words, starts }
  }
  const shapes: TimedShape[] = []
  for (const t of timings as VisemeTiming[]) {
    if (!t || !num(t.start) || !num(t.end) || t.end < t.start) continue
    const shape = soundShape(t.viseme ?? t.phoneme)
    if (shape) shapes.push({ shape, start: t.start, end: t.end })
  }
  return shapes.length ? { shapes } : null
}

/** targets laid over [start, end] by their weights */
function spread(targets: MouthTarget[], start: number, end: number, out: TimedShape[]) {
  const total = targets.reduce((s, t) => s + t.weight, 0)
  if (!total) return
  let t = start
  for (const x of targets) {
    if (!x.weight) continue
    const d = ((end - start) * x.weight) / total
    out.push({ shape: x.shape, start: t, end: t + d }); t += d
  }
}
