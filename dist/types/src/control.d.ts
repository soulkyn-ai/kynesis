import type { Beat } from './persona.js';
/** what the control layer needs of a stage (a Stage is one) */
export interface ControlStage {
    readonly expressions: string[];
    readonly actions: readonly string[];
    readonly persona?: {
        name?: string;
    } | null;
    beat(b: Beat): void;
    speak(audio: string | Blob | ArrayBuffer | Response, options?: {
        text?: string;
        beats?: Beat[];
        seconds?: number;
    }): Promise<void>;
    /** a voice that arrives in pieces (see Stage.speakStream); perform() uses it for a ReadableStream or async iterable */
    speakStream?(source: ReadableStream<StreamPiece> | AsyncIterable<StreamPiece>, options?: {
        text?: string;
        beats?: Beat[];
    }): unknown;
}
/** a piece of a streamed voice (see kynesis/voice StreamChunk) */
type StreamPiece = Uint8Array | ArrayBuffer | ArrayBufferView | Float32Array;
/** where a "look" tag or tool argument points: x, y in -1..1, y up */
export declare const LOOKS: Record<string, [number, number] | null>;
export interface Parsed {
    /** the reply without its tags, for the voice and the caption */
    text: string;
    /** each tag as a beat, `pos` its place in the clean text, 0..1 */
    beats: Beat[];
    /** tags that are not this persona's, removed and listed */
    unknown: string[];
}
/** the paragraph that teaches a model the tags this stage knows */
export declare function systemPrompt(stage: ControlStage): string;
/** "[smile] Hi! [jump] hello" -> { text: "Hi! hello", beats: [{ mood: 'smile', pos: 0 }, { do: 'jump', pos: 0.44 }] } */
export declare function parseTags(raw: string, stage: Pick<ControlStage, 'expressions' | 'actions'>): Parsed;
/** one function for a model that calls tools: its enums are this persona's expressions and the stage's actions */
export declare function toolSchema(stage: ControlStage): {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: string;
            properties: {
                actions: {
                    type: string;
                    items: {
                        type: string;
                        properties: {
                            emote: {
                                type: string;
                                enum: string[];
                                description: string;
                            };
                            hold: {
                                type: string;
                                description: string;
                            };
                            do: {
                                type: string;
                                enum: string[];
                                description: string;
                            };
                            power: {
                                type: string;
                                minimum: number;
                                maximum: number;
                            };
                            look: {
                                type: string;
                                enum: string[];
                                description: string;
                            };
                            at: {
                                type: string;
                                description: string;
                            };
                        };
                    };
                };
            };
            required: string[];
        };
    };
};
/** an "avatar" tool call's arguments (an object or its JSON) -> beats. Throws on text that is not JSON */
export declare function fromToolCall(args: unknown): Beat[];
/** Acts a parsed reply: with audio, speaks it and fires each beat when the speech reaches its place; without audio,
 *  spreads the beats over `seconds` (default: the time it takes to read the text). Audio still arriving (a ReadableStream
 *  or an async iterable of pieces, on a stage with speakStream) plays as it comes, its length unknown: each beat fires
 *  when the voice reaches its word. Returns the timers' cancel */
export declare function perform(stage: ControlStage, parsed: Pick<Parsed, 'text' | 'beats'>, audio?: string | Blob | ArrayBuffer | Response | ReadableStream<StreamPiece> | AsyncIterable<StreamPiece> | null, seconds?: number): () => void;
/** Runs the beats of a tool call: each at its `at` seconds from now. Returns the timers' cancel */
export declare function runBeats(stage: Pick<ControlStage, 'beat'>, beats: Beat[]): () => void;
export {};
