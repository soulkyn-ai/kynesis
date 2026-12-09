import { type Timings, type VisemeLanguage, type VisemeWord } from '../visemes.js';
/** frames a second (the envelope's) */
export declare const LIP_FPS = 100;
/** envelope level under which a frame is silent */
export declare const SILENT = 0.04;
/** a silence of at least this many frames separates two voiced stretches; shorter ones (a stop consonant) do not */
export declare const GAP = 12;
/** seconds of voiced sound per unit of target weight, for a clip whose length is not known yet: 0.075-0.097 over nine
 *  recorded lines of three voices, median 0.084 */
export declare const PACE = 0.084;
/** a voiced stretch, frames [start, end); `open`: it reaches the end of what has arrived and may go on */
export interface Run {
    start: number;
    end: number;
    open?: boolean;
}
/** the voiced stretches of an envelope: frames at or over SILENT, silences shorter than GAP bridged */
export declare function voicedRuns(env: ArrayLike<number>, n?: number, complete?: boolean): Run[];
export interface LipTrack {
    /** per frame: mouthOpen and vowel for the renderer */
    open: Float32Array;
    vowel: Float32Array;
    /** per entry of `words`: when it starts, seconds from the clip's start (NaN: a pause, or not placed yet) */
    starts: Float32Array;
    /** per frame: the shape the text gives there (-1: none) */
    shape: Int8Array;
}
/** what is known of a clip's words: a text (estimated shapes), timings (exact ones), or both */
export declare class LipPlan {
    text: string;
    words: VisemeWord[];
    private timed;
    private timedStarts;
    private lang;
    constructor(o?: {
        text?: string;
        timings?: Timings | null;
        lang?: VisemeLanguage;
    });
    /** nothing to go on: the mouth follows the loudness alone */
    get empty(): boolean;
    /** more words (a reply still being written) */
    append(more: string): void;
    private setText;
    /** the track for an envelope of `n` frames (all of it, or what has arrived when `complete` is false); `vowel` is the
     *  spectral vowel (used where the text says nothing) */
    track(env: Float32Array, vowel: Float32Array, complete: boolean): LipTrack;
}
