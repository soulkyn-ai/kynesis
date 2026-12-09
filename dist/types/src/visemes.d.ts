/** the five mouth drawings a character has */
export type MouthShape = 'closed' | 'half' | 'open' | 'round' | 'wide';
export declare const MOUTH_SHAPES: readonly MouthShape[];
/** one shape the lips go through; `weight` is its relative length (about 1 = 70 ms of ordinary speech) */
export interface MouthTarget {
    shape: MouthShape;
    weight: number;
    /** the characters of the text it comes from, [start, end), when the word was read letter by letter (not for a number
     *  read out, or a whole-word exception) */
    span?: [number, number];
}
/** a word of the text and its shapes; or a pause (punctuation): one closed target */
export interface VisemeWord {
    /** the word as it is said ("twenty" for "20"), lower case; '' for a pause */
    word: string;
    /** where it stands in the text: characters [at, end) */
    at: number;
    end: number;
    targets: MouthTarget[];
    pause?: boolean;
}
type T = [MouthShape, number];
/** a language's spelling rules. Rules are tried in order at each letter of a lower-case word; the first whose pattern
 *  matches there (a regular expression, tested at that position against the whole word, so ^ $ and look-arounds
 *  work) gives the shapes and eats what it matched */
export interface VisemeLanguage {
    rules: [string, T[]][];
    /** whole words read another way than their spelling says (lower case, apostrophes removed) */
    words?: Record<string, T[]>;
    /** a doubled consonant is one sound (ll, ss, mm) */
    doubles?: boolean;
    /** a number token (digits, separators, an ordinal ending) -> words */
    number?: (token: string) => string;
    /** a symbol -> words; `currency` symbols are said after the number that follows them ("$5" -> "five dollars") */
    symbols?: Record<string, string>;
    currency?: string;
    /** punctuation -> the length of the closed pause it brings */
    pauses?: Record<string, number>;
    /** a letter no rule matched */
    other?: T[];
}
/** English, from spelling. Covers the common digraphs and vowel teams, silent final e and the long vowel it makes,
 *  doubled letters, and the frequent words spelling gets wrong */
export declare const ENGLISH: VisemeLanguage;
/** an English number token said as words: "20" twenty, "1,500" one thousand five hundred, "3.14" three point one four,
 *  "21st" twenty first */
export declare function englishNumber(token: string): string;
/** one word (as written) -> its shapes. `at` is where it stands in the text, for the targets' spans */
export declare function wordVisemes(word: string, lang?: VisemeLanguage, at?: number): MouthTarget[];
/** The text -> its words' shapes, in order, with a closed pause at each comma, full stop and the like. Numbers and
 *  symbols are read as words ("20%" twenty percent). Each entry says where in the text it stands, so a caller can find
 *  where a word starts */
export declare function textToVisemes(text: string, lang?: VisemeLanguage): VisemeWord[];
/** what the renderer takes for a shape: mouthOpen 0..1 and vowel -1 (round) .. +1 (wide). The renderer shows the
 *  closed drawing under mouthOpen 0.12, the open one over 0.5, the half one between, and an open-enough mouth takes the
 *  round or wide drawing when |vowel| passes 0.65 */
export declare const SHAPE_PARAMS: Readonly<Record<MouthShape, {
    mouthOpen: number;
    vowel: number;
}>>;
export declare function shapeParams(shape: MouthShape): {
    mouthOpen: number;
    vowel: number;
};
/** a word and when it is said */
export interface WordTiming {
    word: string;
    start: number;
    end: number;
}
/** a mouth shape or a sound and when: `viseme` (a shape name, a common viseme name such as PP / FF / aa / O / sil, or a
 *  number of the common 0-21 set) or `phoneme` (ARPAbet such as AA1 / M / UW, or IPA such as ɑ / m / u) */
export interface VisemeTiming {
    viseme?: string | number;
    phoneme?: string;
    start: number;
    end: number;
}
/** each character of the text and when it is said */
export interface CharacterTiming {
    characters: string[];
    character_start_times_seconds: number[];
    character_end_times_seconds: number[];
}
export type Timings = WordTiming[] | VisemeTiming[] | CharacterTiming;
/** a shape between two times (seconds) */
export interface TimedShape {
    shape: MouthShape;
    start: number;
    end: number;
}
/** which of the five shapes a viseme or phoneme name is (null: unknown) */
export declare function soundShape(name: string | number | undefined | null): MouthShape | null;
/** Timings -> the shapes over time, plus the words when the timings carry them: `text` (the words, as one string) and
 *  `words` (its words, as textToVisemes gives them) and `starts` (when each of them starts, seconds; NaN for a pause).
 *  Word timings spread each word's shapes over its time; a character alignment gives each letter group the times of
 *  its own letters. Unusable entries are skipped; null when nothing is usable */
export declare function timedShapes(timings: Timings, lang?: VisemeLanguage): {
    shapes: TimedShape[];
    text?: string;
    words?: VisemeWord[];
    starts?: number[];
} | null;
export {};
