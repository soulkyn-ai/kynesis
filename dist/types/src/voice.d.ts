import { type ClipHooks, type HeardWords, type SpeechWords } from './runtime/speech.js';
import { type StreamOptions, type StreamSource, type VoiceStream } from './stream.js';
import type { Host } from './base.js';
export type { ClipHooks, HeardWords, SpeechWords };
export type { StreamChunk, StreamFormat, StreamOptions, StreamPath, StreamSource, VoiceStream } from './stream.js';
export { Jitter, StreamBeats, sniff } from './stream.js';
export { ENGLISH, MOUTH_SHAPES, SHAPE_PARAMS, englishNumber, shapeParams, soundShape, textToVisemes, timedShapes, wordVisemes, type CharacterTiming, type MouthShape, type MouthTarget, type TimedShape, type Timings, type VisemeLanguage, type VisemeTiming, type VisemeWord, type WordTiming, } from './visemes.js';
export { LipPlan, voicedRuns, type LipTrack } from './runtime/lips.js';
/** where the mouth's shape comes from: 'text' (the words of a clip that comes with them, scaled by its loudness; the
 *  default) or 'loudness' (loudness and the sound's vowel only, as when there is no text) */
export type LipSyncMode = 'text' | 'loudness';
export interface LipSyncOptions {
    /** how much the voice also moves the head, brows and eyes: 0 (off) .. 2, default 1. Not while a face is tracked */
    motion?: number;
    /** hop a little on syllables, like a PNGTuber (default false) */
    bounce?: boolean;
}
export interface LipSync {
    /** the mouth openness the voice gives now, 0..1 */
    readonly level: number;
    /** mouth sensitivity (default 1), times the character's own (its tuning's `mouth`) */
    gain: number;
    /** stops listening (a stream or element you passed in stays yours, and keeps playing) */
    stop(): void;
}
export interface Speech {
    /** queues a clip (a URL, audio bytes, or a fetch Response, which starts playing before it has all come); it plays
     *  right after the ones before it. hooks: told when it starts being heard, then once when it ends or fails.
     *  words: what it says (text and / or timings), for the mouth's shapes */
    say(clip: string | Blob | ArrayBuffer | Response, hooks?: ClipHooks, words?: SpeechWords): void;
    /** where the mouth's shape comes from (default 'text': a clip's words when it has some, see LipSyncMode) */
    lipSync: LipSyncMode;
    /** a voice that arrives in pieces: push() them as they come; it starts on the first ones (see StreamOptions). It plays
     *  after what is already playing; stop() silences it too */
    openStream(options?: StreamOptions): VoiceStream;
    /** a voice from a ReadableStream, an async iterable or a fetch Response, played as it arrives */
    speakStream(source: StreamSource, options?: StreamOptions): VoiceStream;
    /** playback volume, 0..1 (default 1); 0 still plays on time, so lip sync and hooks go on */
    volume: number;
    /** the mouth openness the voice gives now, 0..1 (a level meter) */
    readonly level: number;
    /** the vowel's shape now: -1 round (o, u) .. 1 wide (i, e), 0 neither */
    readonly vowel: number;
    /** the voice as it plays, after the volume, for a call or a recording: null before unlock(), then the same stream
     *  until dispose(), which ends its tracks. Only this speech's voice */
    readonly stream: MediaStream | null;
    /** silence now: what plays stops, what is still loading is dropped */
    stop(): void;
    /** call inside a user gesture (a click, a key press) before the first say(), or browsers keep the sound blocked */
    unlock(): void;
    /** something is playing or still loading */
    readonly busy: boolean;
    /** called when the last clip has played */
    onIdle?: () => void;
    /** stops, and removes the lip sync from the player */
    dispose(): void;
}
/** Lip sync to live audio: the microphone (no source; asks for permission), a MediaStream, or an <audio> / <video>
 *  element. An element is routed through Web Audio for good once passed here (browsers allow it once per element): it
 *  keeps playing through the speakers after stop() */
export declare function startLipSync(player: Host, source?: MediaStream | HTMLMediaElement, options?: LipSyncOptions): Promise<LipSync>;
export interface SpeechOptions extends LipSyncOptions {
    /** where the mouth's shape comes from (default 'text') */
    lipSync?: LipSyncMode;
}
/** Speech clips with lip sync (TTS replies): say() queues each one */
export declare function createSpeech(player: Host, options?: SpeechOptions): Speech;
