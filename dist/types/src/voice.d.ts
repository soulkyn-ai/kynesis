import { type ClipHooks } from './runtime/speech.js';
import type { Host } from './base.js';
export type { ClipHooks };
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
     *  right after the ones before it. hooks: told when it starts being heard, then once when it ends or fails */
    say(clip: string | Blob | ArrayBuffer | Response, hooks?: ClipHooks): void;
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
/** Speech clips with lip sync (TTS replies): say() queues each one */
export declare function createSpeech(player: Host, options?: LipSyncOptions): Speech;
