import type { AnchorName, AttachmentAnchor } from './anchors.js';
export type { AnchorName, AttachmentAnchor } from './anchors.js';
import { type Labels, type ModelMeta } from './runtime/format.js';
import { FORMAT, FORMAT_VERSION, LEGACY_FORMAT, PARAM_RANGES, defaultParams, type ModelDef, type Params, type Tuning } from './runtime/puppet.js';
import { LivLivError, PlayerBase, type LoadOptions, type PlayerOptions } from './base.js';
export { FORMAT, FORMAT_VERSION, LEGACY_FORMAT, PARAM_RANGES, defaultParams };
export type { Labels, ModelDef, ModelMeta, Params, Tuning };
export { modelFiles, packageModelJson } from './files.js';
export { LivLivError };
export type { ParameterProfile, ParameterSample, ParameterRule } from './profile.js';
export type { ActionId, Driver, Fit, Frame, Host, LivLivErrorCode, LoadOptions, LoadProgress, PlaybackPose, PlayerOptions, View } from './base.js';
export type { TouchReaction } from './runtime/parts.js';
import type { TouchReaction } from './runtime/parts.js';
import { type LimbAction } from './runtime/limbs.js';
export type { LimbAction, LimbDef, PoseDef } from './runtime/limbs.js';
import type { ActionId } from './base.js';
/** this package's version */
export declare const VERSION = "0.2.0";
/** the engine this one is derived from (Apache-2.0) */
export declare const DERIVED_FROM = "@livliv-dev/player 0.6.2";
/** where a model comes from: the URL of its model.json, of the folder holding it, or of a .livliv package (relative URLs
 *  resolve against the page); a .livliv package itself (a File or Blob: a ZIP of the folder); or its files: a FileList /
 *  File[] from an <input type="file"> (a folder with webkitdirectory, or one picked .livliv), or a map of path -> Blob */
export type ModelSource = string | URL | Blob | FileList | Iterable<File> | Map<string, Blob> | Record<string, Blob>;
export interface ModelInfo {
    name: string;
    /** model.json's format: FORMAT ("livliv-model"), or LEGACY_FORMAT ("livemaker-puppet") for packages exported before v4 */
    format: string;
    /** its version (FORMAT_VERSION is the newest this player reads; a legacy package is 3) */
    version: number;
    /** the size the character was drawn at, in pixels */
    size: [number, number];
    /** a full-body character: drawn standing on a ground line, its feet kept there, framed by `view.fit` */
    fullBody: boolean;
    /** what setExpression() takes: `id` (smile, shy, angry ... mean the same on every model; x_… is the model's own),
     *  `label` its name in the player's language, `labels` every language's (BCP 47 tag -> name), and `hotkey` the key
     *  its owner suggests for it, "1" to "9", when the model names one (see `kynesis/keys`) */
    expressions: {
        id: string;
        label: string;
        labels: Labels;
        hotkey?: string;
    }[];
    /** the mark drawn over the character: "LivLiv" (the free plan's), the owner's own text, or null */
    watermark: string | null;
    /** v4 packages: who made it (author), the terms it comes under (license), what wrote it and when; null before v4 */
    meta: ModelMeta | null;
    /** the soft parts this player plays (the model's `rig.parts`, format 4.3: ears, cheeks, masses), empty when none;
     *  `tuning.parts` scales their motion, and partsEar, partsCheek, partsMass each kind's. Players up to 0.6.1 do not set
     *  it, so a page that runs on several versions can ask it before offering those settings */
    parts?: {
        id: string;
        kind: string;
    }[];
}
/** Plays one LivLiv model on a canvas. Size the canvas with CSS; the drawing follows its size. */
export declare class Player extends PlayerBase<ModelInfo> {
    private mark;
    /** Whether this browser can play a LivLiv model (WebGL2 starts on a new canvas). Where it cannot, new Player() throws */
    static isSupported(): boolean;
    constructor(canvas: HTMLCanvasElement, options?: PlayerOptions);
    /** see PlayerOptions.partsSeed: a change takes effect at the next load */
    get partsSeed(): number | null;
    set partsSeed(v: number | null);
    /** see PlayerOptions.maxPixelRatio */
    get maxPixelRatio(): number;
    set maxPixelRatio(v: number);
    /** Blinks without a see-through iris (true, the default): halfway through a blink the open eye stays whole until it is
     *  a thin slit, and the idle motion holds each blink shut for 35 ms. false: the blink of 0.5. Kept across loads */
    get blinkHandover(): boolean;
    set blinkHandover(on: boolean);
    /** A point on the canvas (CSS px from its top left) in the model's own px, as the last frame drew it */
    canvasToModel(x: number, y: number): [number, number];
    /** A flick at a point in the model's px (canvasToModel): the swinging pieces passing near it are thrown, the nearest
     *  joint hardest (a tap on a twin tail). Returns how many it moved: none on a model without any */
    poke(x: number, y: number, strength?: number): number;
    /** A pointer on a soft part of the character that takes one: a cheek, which a press dents, a drag pulls a little way
     *  and letting go springs back, at a point in the model's px (canvasToModel), as poke takes it. 'down' returns whether
     *  a cheek took the pointer: keep the gesture from your other uses of it then; not taken, it is yours (a poke, say).
     *  'move', 'up' and 'cancel' (the system took the pointer: a second finger, the page hidden) return whether one was
     *  held. While one is held the idle motion's small moves pause, the character looks where the press went down, and the
     *  touch reaction shows (touchReaction). Players up to 0.6.1 have no touch: ask `typeof player.touch === 'function'` */
    touch(phase: 'down' | 'move' | 'up' | 'cancel', x: number, y: number): boolean;
    /** whether a pointer holds a soft part of the character (touch) */
    get touching(): boolean;
    /** What a cheek held shows: an expression of the model's (by id; 'shy' also finds a model's own expression labelled as
     *  the standard shy one) at a weight, from the press until `tap` seconds after the pointer lets go, and, by gesture,
     *  others: `poke` from the 3rd press of a run (presses within `gap`, 2 s, of the last letting go), `many` from the 6th,
     *  `hold` once a press is held 0.8 s, and `expressions`, a list each run draws its own from at random (see
     *  TouchReaction). Default { expression: 'shy', weight: 0.8, tap: 1.2 }; null: none. It does not show while you show
     *  another expression. One expression gives way to the next without a frame of the neutral face: the new one comes in
     *  full before the old one goes */
    get touchReaction(): TouchReaction | null;
    set touchReaction(r: TouchReaction | null);
    /** the touch reaction showing now: the expression on top and its weight as shown; null when none does */
    get touchReactionShown(): {
        expression: string;
        weight: number;
    } | null;
    /** Loads a model (see ModelSource) and shows it in place of the one before. A load that fails keeps it; a new load
     *  replaces one still running, which rejects with an AbortError (see LoadOptions) */
    load(source: ModelSource, options?: LoadOptions): Promise<ModelInfo>;
    private loadNow;
    /** The loaded model's anchors (model.json `anchors`, in the model's own pixels): where its head, chest, hips and ground
     *  are. For hit areas and placement; null before a model is loaded. (Added for Kynesis.) */
    get anchors(): ModelDef['anchors'] | null;
    /** The limb actions this character can play, by the arms and wings its package lists (`rig["x-limbs"]`, docs/LIMBS.md):
     *  `wave`, `raise`, `shrug` with arms, `flap` with wings. Empty for a character without limbs. A gesture the package
     *  has drawn as a pose (`rig["x-poses"]`) is played by swapping to that drawing; without one the arms only turn a
     *  little, as a hint. (Added for Kynesis.) */
    get limbActions(): string[];
    /** Plays a short move: the base player's (nod, shake, tilt, hop, shy) or a limb action (limbActions). A limb action
     *  this character cannot play does nothing. `hop` on a character with limbs also lets them float out a little. */
    act(action: ActionId | LimbAction, strength?: number): void;
    /** The head or torso as drawn in the last frame, including view, action and body motion. */
    getAnchor(name: AnchorName): AttachmentAnchor | null;
}
