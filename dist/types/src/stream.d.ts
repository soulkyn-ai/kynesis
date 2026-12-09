import type { Beat } from './persona.js';
import { type HeardWords, type SpeechPlayer } from './runtime/speech.js';
import type { Timings } from './visemes.js';
export type { HeardWords };
export type StreamFormat = 'pcm16' | 'float32' | 'wav' | 'encoded';
/** how a stream is played: 'pcm' (Web Audio, piece by piece), 'mediasource' (a media element fed as it arrives) or
 *  'buffered' (encoded audio the browser cannot play in pieces, played once it has all come) */
export type StreamPath = 'pcm' | 'mediasource' | 'buffered';
/** a piece of a stream: bytes, or samples (Float32Array, interleaved when there are several channels) */
export type StreamChunk = Uint8Array | ArrayBuffer | ArrayBufferView | Float32Array;
/** where a stream's pieces come from */
export type StreamSource = ReadableStream<StreamChunk> | AsyncIterable<StreamChunk> | Response;
export interface StreamOptions {
    /** what the bytes are. Default: a WAV when they start with a RIFF header, MP3 / Ogg / WebM / FLAC ('encoded') when
     *  they start like one, else 16-bit PCM. Float32Array pieces are samples whatever this says */
    format?: StreamFormat;
    /** raw PCM's sample rate (default 24000); a WAV says its own */
    sampleRate?: number;
    /** raw PCM's channels, interleaved (default 1); the first one is played */
    channels?: number;
    /** how much sound is buffered before playing starts, and again after running dry, in ms (default 120) */
    jitterMs?: number;
    /** encoded audio's type for MediaSource (e.g. 'audio/mpeg'); default: read from its first bytes */
    mimeType?: string;
    /** what is said, for the mouth's shapes (more can follow with text()) */
    text?: string;
    /** exact timings, when the speech server gives them (see Timings) */
    timings?: Timings | null;
    /** the first sound is heard */
    onStart?: () => void;
    /** it is over: heard to the end, stopped, or it failed. Once */
    onEnd?: () => void;
    /** the buffer ran dry while playing: the voice pauses until enough has come again */
    onUnderrun?: () => void;
    /** which way it plays, once the first bytes have told */
    onPath?: (path: StreamPath) => void;
    /** while it is heard: seconds of its sound heard so far (a stall does not count), and its words with their starts */
    onProgress?: (heard: number, words: HeardWords) => void;
}
export interface VoiceStream {
    /** the next piece */
    push(chunk: StreamChunk): void;
    /** more of the text being said (a reply still being written) */
    text(more: string): void;
    /** no more pieces: what is buffered plays out */
    end(): void;
    /** silence now (a short fade, no click); nothing more plays */
    stop(): void;
    /** which way it plays (null until the first bytes have come) */
    readonly path: StreamPath | null;
    /** end() or stop() was called */
    readonly ended: boolean;
    /** how many times the buffer ran dry */
    readonly underruns: number;
}
/** where the jitter buffer sends its pieces (the speech player; a fake in tests) */
export interface JitterSink {
    readonly rate: number;
    /** the clock now, seconds */
    now(): number;
    /** the earliest a run of pieces may start */
    earliest(): number;
    /** play samples at a time of the clock */
    play(x: Float32Array, at: number): {
        stop(): void;
    } | void;
}
/** Holds samples back until `jitter` seconds are buffered, then schedules them back to back: each piece at the exact
 *  sample the one before ends. Call tick() every ~20 ms: it notices the buffer running dry (underrun), after which it
 *  buffers `jitter` seconds again and goes on. The first piece of each run fades in over ~2 ms (the run before it
 *  stopped wherever its last sample was) */
export declare class Jitter {
    underruns: number;
    started: boolean;
    private sink;
    private jitter;
    private onUnderrun?;
    private queue;
    private queued;
    private t0;
    private frames;
    private playing;
    private ended;
    private stopped;
    private live;
    constructor(sink: JitterSink, o: {
        jitter: number;
        onUnderrun?: () => void;
    });
    push(x: Float32Array): void;
    /** no more samples: what is held plays now, even if less than the jitter */
    end(): void;
    tick(): void;
    /** stops what is scheduled and drops what is held */
    stop(): void;
    /** the clock time the last scheduled piece ends */
    get tail(): number;
    /** seconds of sound held or scheduled ahead of the clock */
    get buffered(): number;
    /** pieces scheduled and not yet played */
    get pending(): number;
    /** everything has come and played */
    get drained(): boolean;
    private pump;
}
/** the encoded type the first bytes say, '' when they do not look encoded */
export declare function sniff(b: Uint8Array): '' | 'wav' | string;
/** Opens a voice stream on a speech player (createSpeech and the stage use this; see StreamOptions) */
export declare function openVoiceStream(player: SpeechPlayer, o?: StreamOptions): VoiceStream;
/** a ReadableStream or an async iterable (what speakStream takes besides a Response) */
export declare function isStreamSource(x: unknown): x is ReadableStream<StreamChunk> | AsyncIterable<StreamChunk>;
/** Feeds a source into a stream to its end (then end()); stops reading when the stream is stopped */
export declare function feedStream(source: StreamSource, s: VoiceStream): Promise<void>;
/** Beats on a voice whose length is not known: `word:<w>` (and `word:<w>+<s>`) fire when that word is reached, a number
 *  at that many seconds of sound, `pos` (a share of the text, as parseTags gives) when the word at that place is
 *  reached. A word not in the text falls at the first sound (plus its offset), as for a recorded line */
export declare class StreamBeats {
    private left;
    private fire;
    private size;
    constructor(beats: Beat[], fire: (b: Beat) => void, text?: string);
    get pending(): number;
    /** the voice has been heard `heard` seconds; `w` its words and their starts */
    progress(heard: number, w: HeardWords): void;
    private due;
}
