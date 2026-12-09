import type { Timings, VisemeWord } from '../visemes.js';
/** one queued sentence, as its caller hears about it: onStart when its first sound reaches the listener, then exactly
 *  one of onEnd (heard to the end) or onFail (no sound came, its download broke off, or stop() dropped it) */
export type ClipHooks = {
    onStart?: () => void;
    onEnd?: () => void;
    onFail?: () => void;
    /** while it is heard (every 25 ms, and once at its end): how far, in seconds of its own audio (a stall in a stream
     *  does not count), and its words with when each starts */
    onProgress?: (heard: number, words: HeardWords) => void;
};
/** a clip's words as the mouth places them: `starts[i]` is when `words[i]` starts, seconds of the clip's audio (NaN for
 *  a pause or a word not placed yet) */
export interface HeardWords {
    text: string;
    words: VisemeWord[];
    starts: ArrayLike<number>;
}
/** what is said in a clip: its text (the mouth takes the words' shapes) and / or timings from a speech server */
export interface SpeechWords {
    text?: string;
    timings?: Timings | null;
}
/** a voice arriving as samples (stream.ts schedules them): the clock, and where each piece goes */
export interface PcmSink {
    /** the clip's sample rate */
    readonly rate: number;
    /** the audio clock now, and the earliest a new run of pieces may start (after what already plays), seconds */
    now(): number;
    earliest(): number;
    /** plays samples at a time of the clock; returns how to stop them */
    play(x: Float32Array, at: number): {
        stop(): void;
    } | void;
    /** more words for the mouth */
    text(more: string): void;
    /** no more pieces: the clip ends after the last one */
    finish(): void;
    /** silence now, with a short fade (no click); its hooks hear onFail */
    cut(): void;
    /** still playing or to play (not finished, cut or stopped) */
    readonly alive: boolean;
    /** called once when the player's stop() ends it */
    onKill?: () => void;
}
/** encoded audio played by a media element fed through MediaSource as it arrives */
export interface ElementSink {
    append(bytes: Uint8Array): void;
    text(more: string): void;
    finish(): void;
    cut(): void;
    readonly alive: boolean;
    onKill?: () => void;
}
export declare class SpeechPlayer {
    private ctx;
    private gen;
    private loads;
    private order;
    private clips;
    private tail;
    private pending;
    private watchdog;
    private cue;
    private out;
    private volume;
    private capture;
    private owed;
    private ticker;
    private feeds;
    private live;
    /** 'text': a clip with words (or timings) shapes the mouth by them; 'loudness': loudness and spectral vowel only */
    lipSync: 'text' | 'loudness';
    /** called when the voice goes quiet: nothing playing and nothing left to load */
    onIdle?: () => void;
    /** called when the audio context starts or stops running (a browser's autoplay rule keeps it suspended until a tap) */
    onState?: () => void;
    /** the sound can be heard: the audio context is running */
    get running(): boolean;
    /** Post-volume voice for calls or recording. Owned here; available after unlock(), made on first use (a page that
     *  never asks for it runs no extra audio node) */
    get stream(): MediaStream | null;
    /** 0 (silent, still playing on time: a muted preview) .. 1 */
    setVolume(v: number): void;
    /** Create / resume the audio context. Call it inside a user gesture (tap, key press), or playback stays blocked. */
    unlock(): void;
    get busy(): boolean;
    /** queue one sentence; it plays right after the ones before it, from its first piece on. `words`: what it says, for
     *  the mouth's shapes */
    enqueue(url: string | Response, hooks?: ClipHooks, words?: SpeechWords): void;
    /** silence now: stop what plays, drop what is still loading */
    stop(): void;
    /** mouth openness 0..1 for the frame being drawn: the words' shapes scaled by loudness when the clip has words (and
     *  lipSync is 'text'), else the loudness */
    read(): number;
    /** the vowel for the frame being drawn: -1 round (o, u) .. +1 wide (i, e), 0 neither (vowel.ts, or the words) */
    vowel(): number;
    /** the loudness alone, 0..1 (what moves the head while talking) */
    level(): number;
    private at;
    /** how far into a clip's own audio the listener is at context time t (seconds; a gap between pieces holds still) */
    private clipTime;
    private progress;
    dispose(): void;
    /** context time of the sound reaching the listener now (output latency included: Bluetooth adds 100-250 ms) */
    private heardTime;
    /** schedule the next piece of a sentence (the first one starts its clip) */
    private play;
    /** one piece of a clip at context time `at`, through `dest` */
    private schedule;
    /** A voice that arrives as samples (a stream): stream.ts decides when each piece plays. Its pieces play through their
     *  own gain, so cut() fades them out instead of clicking. null when there is no audio context */
    openPcm(rate: number, hooks?: ClipHooks, words?: SpeechWords): PcmSink | null;
    /** Encoded audio (MP3, WebM / Opus...) played as it arrives by a media element fed through MediaSource, routed
     *  through the volume. Starts once `jitter` seconds are buffered; `onUnderrun` when it runs dry. null when the
     *  browser has no MediaSource for this type (or no audio context) */
    openElement(mime: string, jitter: number, hooks?: ClipHooks, words?: SpeechWords, onUnderrun?: () => void): ElementSink | null;
    /** the hooked sentences that have started or ended being heard since the last look (every 25 ms while any is owed) */
    private tick;
    private begin;
    /** a hooked sentence is over: heard to the end, or not to be heard; told once */
    private settle;
    /** the clip's envelope and vowel for what has arrived: frames far enough from the end are final (the vowel's cue sees
     *  each once, in order), the last few are redone with the next piece. Only the last WINDOW frames are worked out
     *  again (those before are final), so a long stream costs the same per piece at its end as at its start */
    private update;
    /** the mouth the clip's words give, for its envelope so far */
    private relip;
    /** a clip that is complete and has been played leaves once it has been heard */
    private retire;
    private check;
}
/** PCM bytes as they arrive -> samples (the first channel). 16-bit or 32-bit float little-endian, or a WAV of 16-bit
 *  PCM (its header read first, its own rate and channels kept). A sample frame split between two chunks waits for its
 *  other bytes, so a chunk of any length (an odd one too) never shifts the samples */
export declare class PcmReader {
    /** the bytes are not what this reads (a WAV of another encoding, or not a WAV): they are all kept, see `held` */
    other: boolean;
    format: 'pcm16' | 'float32' | 'wav';
    rate: number;
    channels: number;
    private b;
    private start;
    private ready;
    constructor(format: 'pcm16' | 'float32' | 'wav', rate?: number, channels?: number);
    /** the samples of the whole frames so far; `done`: no more bytes are coming (a WAV header still short is not one) */
    push(bytes: Uint8Array | null, done?: boolean): Float32Array;
    /** the bytes held: a partial sample frame, or all of them when `other` */
    get held(): Uint8Array<ArrayBufferLike>;
}
/** mouth openness per 1/FPS s for the samples `x` (one clip, or what has arrived of it) */
export declare function envelope(x: Float32Array, sr: number): Float32Array;
