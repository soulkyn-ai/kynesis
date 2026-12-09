import { type Params } from './params.js';
export type ActionId = 'nod' | 'shake' | 'tilt' | 'hop' | 'jump' | 'shy' | 'away';
/** a jump's times (s): the crouch ends at `up`, the feet are back on the ground at `land`; its height and depths are
 *  shares of the picture's height. The flight is a parabola, as a thrown body's: it leaves and lands at speed, which is
 *  what the hair, the chest and the hem feel */
export declare const JUMP: {
    up: number;
    land: number;
    height: number;
    crouch: number;
    dip: number;
};
/** a jump's vertical move at t (y up). A half-body picture cannot leave its cut edge: it gets a third of the height */
export declare function jumpY(t: number, grounded?: boolean): number;
export declare class ActionPlayer {
    /** out: seconds since it was replaced by the same action pressed again (it fades out over 0.15 s), else -1 */
    private playing;
    /** away: on; auto: entered because no face was seen (leaves by itself when one is back) */
    away: boolean;
    auto: boolean;
    /** how far into the away pose (0..1) */
    awayW: number;
    private off;
    y: number;
    /** the character stands on a ground line (a full-body model): the hop lands with a dip */
    grounded: boolean;
    play(id: ActionId, strength?: number): void;
    setAway(on: boolean, auto?: boolean): void;
    get busy(): boolean;
    /** offsets to add this frame; `y` holds the vertical move */
    update(dt: number): Partial<Params>;
    /** the away pose at time t (breathing slower than awake) */
    awayPose(t: number): Partial<Params>;
}
