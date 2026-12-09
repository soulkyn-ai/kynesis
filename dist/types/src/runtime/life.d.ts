import type { Params } from './params.js';
export type LifeStyleName = 'calm' | 'lively' | 'shy' | 'stern';
export interface LifeStyle {
    /** how often things happen (1: the gaps below as written; 2: twice as often) */
    rate: number;
    /** the weight shift's lean (bodyZ, degrees) and how much the head tilts with it */
    shift: number;
    /** the head tilts that stay a while (angleZ, degrees) */
    tilt: number;
    /** how much deeper the deep breath is (added to the breath, 0..1) */
    breath: number;
    /** the brows' own moves (share of their travel) and the lids' soft squint (share of the opening) */
    brow: number;
    lid: number;
    /** where the head rests: a bow (angleY, degrees, negative = down) and a turn aside (angleX, degrees), held as a posture */
    bow: number;
    aside: number;
    /** what the engine's own idle should do under it: its wander and its idle moves (IdleStyle.wander, .moves) */
    wander: number;
    moves: number;
}
export declare const LIFE_STYLES: Record<LifeStyleName, LifeStyle>;
/** a small seeded generator (mulberry32): the same seed gives the same numbers */
export declare function seeded(seed: number): () => number;
export declare class Life {
    style: LifeStyle;
    /** the visitor asked for less motion: nothing is added */
    reduced: boolean;
    /** seconds lived (events are timed on it; it stands still while quiet) */
    time: number;
    /** every event started so far, for tests and for a page that wants to show them: [kind, at second] */
    readonly log: [string, number][];
    private rnd;
    private next;
    private events;
    /** the weight: where it leans (−1..1 times style.shift) and where it is now, on a slow follow */
    private lean;
    /** how much of it shows: 1 at rest, eased to 0 while quiet */
    private w;
    private out;
    constructor(style?: LifeStyle | LifeStyleName, seed?: number);
    private gap;
    /** one frame. `quiet`: the character talks or plays an action. Returns what to add to the pose (the same object each
     *  time; empty when nothing shows) */
    update(dt: number, quiet?: boolean): Partial<Params>;
}
