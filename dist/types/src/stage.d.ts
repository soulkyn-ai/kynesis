import { Player, type ModelInfo } from './index.js';
import { type Speech } from './voice.js';
import { type Room, type RoomLight } from './room.js';
import { type Beat, type Persona, type ZoneName } from './persona.js';
import type { Fit } from './base.js';
export type { AudioTable, Beat, Clip, Persona, Zone, ZoneAnchors, ZoneName } from './persona.js';
export { beatTime, zoneAt } from './persona.js';
export interface StageOptions {
    /** where the character is drawn */
    canvas: HTMLCanvasElement;
    /** a second canvas, under the first and of the same size, for the room. Without it the stage has no room */
    roomCanvas?: HTMLCanvasElement;
    /** what the persona's relative URLs resolve against (default: the page's URL) */
    base?: string;
    /** 0..1; 0 keeps the mouth and the beats going with no sound */
    volume?: number;
    /** tint the character with the room's light and lay its shadow on the room's floor (default true; needs roomCanvas) */
    lit?: boolean;
    /** the character's eyes follow the pointer: 'page', 'canvas' or false (default 'page') */
    followPointer?: 'page' | 'canvas' | false;
}
/** the actions act() takes: the player's own, and `jump` (a hop with real height) */
export declare const STAGE_ACTIONS: readonly ["nod", "shake", "tilt", "shy", "hop", "jump"];
export type StageAction = (typeof STAGE_ACTIONS)[number];
export interface TouchResult {
    zone: ZoneName;
    line: string | null;
}
export interface Stage {
    readonly player: Player;
    readonly speech: Speech;
    /** null when the stage has no room canvas or the browser gave it no WebGL2 context */
    readonly room: Room | null;
    /** the persona on stage and its package, null before the first load */
    readonly persona: Persona | null;
    readonly model: ModelInfo | null;
    /** the expressions mood() takes, and the actions act() takes */
    readonly expressions: string[];
    readonly actions: readonly string[];
    /** true while the persona on stage has a room showing */
    readonly hasRoom: boolean;
    volume: number;
    /** the shot: frame (head and chest), knee, whole */
    fit: Fit;
    /** puts a persona on stage: a persona object, or the URL of its JSON file (relative to `base`). The one before stays
     *  until the new one has arrived. Rejects when the package cannot be loaded; a missing room or audio table is not an error */
    load(persona: Persona | string): Promise<ModelInfo>;
    /** fetches a persona's files ahead of time, so that load() is immediate later */
    preload(persona: Persona | string): Promise<void>;
    /** says a clip of the persona (by its id) or any line (by its words). With a recording in the audio table it is
     *  spoken with lip sync and its beats; without one, only onLine fires and the beats at 0 happen. Returns whether it was spoken */
    say(what: string, options?: {
        beats?: Beat[];
        hold?: number;
    }): boolean;
    /** speaks audio that is not in the table (a URL, bytes, or a fetch Response from a voice server), with beats.
     *  `seconds` is the clip's length when known; without it a URL's length is read from its header before it plays */
    speak(audio: string | Blob | ArrayBuffer | Response, options?: {
        text?: string;
        beats?: Beat[];
        seconds?: number;
    }): Promise<void>;
    /** silence, and the pending beats are dropped */
    stop(): void;
    /** shows an expression (null: neutral) for `seconds` (0: until the next one). An expression the package lacks is neutral */
    mood(id: string | null, seconds?: number): void;
    act(name: string, power?: number): void;
    /** does one beat now */
    beat(b: Beat): void;
    /** a click on the character, in client coordinates (a MouseEvent's clientX, clientY): the zone hit reacts (mood,
     *  action, a line). null when the point is in no zone */
    touch(clientX: number, clientY: number): TouchResult | null;
    /** which zone a point is in, without reacting */
    zoneAt(clientX: number, clientY: number): ZoneName | null;
    /** a jump and one of the persona's jump lines */
    jump(power?: number): void;
    /** where the character looks, -1..1 each way (y up); null gives the eyes back to the pointer / the idle */
    lookAt(x: number | null, y?: number): void;
    /** the room's light (see RoomLight); the character's tint follows */
    setRoomLight(changes: Partial<RoomLight>): void;
    /** the pointer over the stage, in client coordinates: the room's moving light goes there */
    pointer(clientX: number, clientY: number): void;
    /** a line starts: its words and how long they take (for a caption) */
    onLine?: (text: string, seconds: number) => void;
    /** the voice went quiet */
    onQuiet?: () => void;
    onZone?: (zone: ZoneName) => void;
    /** the mood showing changed (null: neutral) */
    onMood?: (id: string | null) => void;
    /** a persona is on stage */
    onReady?: (persona: Persona, model: ModelInfo) => void;
    dispose(): void;
}
export declare function createStage(options: StageOptions): Stage;
