export type Pt = [number, number];
export interface LimbDef {
    /** unique among the limbs */
    id: string;
    kind: 'arm' | 'wing';
    /** the id of the layer it moves (group `body`) */
    layer: string;
    /** arm: the three joints at rest, canvas px */
    shoulder?: Pt;
    elbow?: Pt;
    wrist?: Pt;
    /** wing: where it is attached, and its far end at rest, canvas px */
    root?: Pt;
    tip?: Pt;
}
/** a limb as the engine uses it */
export interface Limb {
    id: string;
    kind: 'arm' | 'wing';
    layer: string;
    /** -1: on the image's left, +1: on its right */
    side: -1 | 1;
    /** the pivot (shoulder or root), the second joint (elbow; a wing's is its tip), and the end (wrist or tip) */
    a: Pt;
    b: Pt;
    c: Pt;
    /** the limb's length: shoulder to wrist along the joints, or root to tip */
    len: number;
    /** unit vectors of the upper piece and of the whole limb, and the soft joints' half widths (px) */
    ux: number;
    uy: number;
    wx: number;
    wy: number;
    ra: number;
    rb: number;
}
/** one gesture drawn as pictures: `rig["x-poses"][i]` */
export interface PoseDef {
    /** the action it plays for: wave, raise or shrug */
    id: string;
    /** its drawings, shown in turn: each is one layer id, or several drawn together (a part under the head, a part over it) */
    frames: (string | string[])[];
    /** with several drawings: full cycles a second (default 3) */
    hz?: number;
    /** seconds the pose is held (default 1.2) */
    hold?: number;
    /** the layers that are not drawn while the pose shows: the body it replaces, and the arms */
    hides?: string[];
    /** the arm limbs that start to lift while the pose comes in (default: every arm among `hides`) */
    arms?: string[];
}
/** a pose as the engine uses it */
export interface Pose {
    id: string;
    frames: string[][];
    hz: number;
    hold: number;
    hides: string[];
    arms: string[];
}
/** what a pose shows at one moment */
export interface PoseFrame {
    /** which drawing leads (the one most shown), -1 when the pose is over */
    frame: number;
    /** how much of each drawing shows, 0..1 (times `show`): one drawing dissolves into the next instead of cutting */
    w: number[];
    /** the drawing's opacity, 0..1 */
    show: number;
    /** the opacity of the hidden arms, 1..0, and whether the other hidden layers are still drawn */
    arms: number;
    rest: boolean;
    /** how far the arms have started to lift, 0..1 (of LEAD_TURN) */
    lift: number;
    done: boolean;
}
export declare const LIMB_LIMIT = 8;
export declare const POSE_LIMIT = 8;
/** seconds a pose takes to come in, and to go out */
export declare const POSE_LEAD = 0.26;
/** the share of each drawing's turn spent dissolving into the next one */
export declare const POSE_BLEND = 0.62;
/** the most a hanging arm turns while its pose comes in, and the most an action turns it when there is no pose (rad) */
export declare const LEAD_TURN = 0.31;
export declare const FALLBACK_TURN = 0.61;
export declare const ARM_ACTIONS: readonly ["wave", "raise", "shrug"];
export declare const WING_ACTIONS: readonly ["flap"];
export type LimbAction = (typeof ARM_ACTIONS)[number] | (typeof WING_ACTIONS)[number] | 'flare';
/** Reads `rig["x-limbs"]`: the limbs that are valid, and why each of the others was left out. A limb is left out, never
 *  the whole model: its layer is then drawn as a plain body layer. `layers`: the model's layers (id, group); `cx`: the
 *  body's middle (the head's centre), to tell which side a limb is on */
export declare function readLimbs(raw: unknown, layers: {
    id: string;
    group: string;
}[], cx: number): {
    limbs: Limb[];
    skipped: string[];
};
/** Reads `rig["x-poses"]`: the poses that are valid, and why each of the others was left out (its action then falls
 *  back to turning the arms). Every layer a pose names must be in the model and in group `body` */
export declare function readPoses(raw: unknown, layers: {
    id: string;
    group: string;
}[]): {
    poses: Pose[];
    skipped: string[];
};
/** how long a pose plays, in and out included */
export declare const poseLength: (p: Pose) => number;
/** What pose `p` shows `t` seconds after it started. While it comes in, its drawing fades in OVER the body, which stays
 *  drawn until the drawing is whole (two half-faded bodies would let the background through); the arms, which the
 *  drawing does not cover, fade out as it comes. Going out is the same, backwards. The pose starts and ends on its
 *  first drawing, the one nearest the arms' rest */
export declare function poseAt(p: Pose, t: number, out: PoseFrame): PoseFrame;
/** Where the rest point (x, y) of an arm's layer goes when the arm is turned `a` about the shoulder and the forearm
 *  `b` more about the elbow (screen radians: positive turns the hanging arm toward -x). Into `out`, as an offset from
 *  the rest point. A point above the shoulder (the cap of the sleeve) keeps its place, the band around each joint
 *  shares the turn, so the two ends of the mesh stay attached */
export declare function armOffset(L: Limb, a: number, b: number, x: number, y: number, out: Pt): void;
/** ... and of a wing's layer: turned `a` about its root, curling `b` more toward the tip (the far half does most of it) */
export declare function wingOffset(L: Limb, a: number, b: number, x: number, y: number, out: Pt): void;
/** what an action asks of one limb at t seconds: raise and bend (rad, outward / up positive), and a lift (share of the
 *  limb's length, up). `lead`: this arm is the one that waves */
export declare function actionPose(id: LimbAction, t: number, kind: 'arm' | 'wing', lead: boolean, out: {
    raise: number;
    bend: number;
    lift: number;
}): void;
/** The limbs of one character: their springs, the actions playing, and where each of their layers' points goes */
export declare class LimbRig {
    readonly limbs: Limb[];
    private run;
    private playing;
    private want;
    private byLayer;
    /** the gestures drawn as pictures, the one showing, and what it shows now */
    readonly poses: Pose[];
    private posing;
    private frame;
    private poseLayers;
    /** 0..2: how far the limbs move by themselves (idle, the body's pull); actions are not scaled */
    gain: number;
    constructor(limbs: Limb[], poses?: Pose[]);
    get hasArms(): boolean;
    get hasWings(): boolean;
    /** the actions these limbs can play */
    get actions(): string[];
    indexOf(layer: string): number;
    get busy(): boolean;
    /** whether the layer is one of a pose's drawings */
    isPoseLayer(layer: string): boolean;
    /** the pose showing now (its action's id), or null */
    get pose(): string | null;
    /** The opacity a pose gives the layer this frame: a pose's drawing (0 unless it is the one showing), a layer the
     *  showing pose hides (an arm fades, the rest is dropped once the drawing covers it), or 1 */
    layerAlpha(layer: string): number;
    /** Starts an action; false when these limbs cannot play it. Pressed again, the running one fades out under the new */
    act(id: LimbAction, strength?: number): boolean;
    reset(): void;
    /** One frame. `time`: the character's clock; `breath`: 0..1; `at(i)`: where the body puts limb i's pivot right now
     *  (model px, into the pair it is given), from which the pivot's own acceleration throws the limb */
    step(dt: number, time: number, breath: number, at: (limb: Limb, out: Pt) => void): void;
    /** the pose of limb i (rad, outward positive; lift: share of its length) */
    poseOf(i: number): {
        raise: number;
        bend: number;
        lift: number;
    };
    /** where the rest point (x, y) of limb i's layer goes, as an offset, into `out` */
    offset(i: number, x: number, y: number, out: Pt): void;
}
