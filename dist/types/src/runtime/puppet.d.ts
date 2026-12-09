import { type AnchorName, type AttachmentAnchor } from '../anchors.js';
import { type Labels, type ModelFiles, type ModelMeta } from './format.js';
import { type BodyAnchors, type Fit } from './fullbody.js';
import { LimbRig } from './limbs.js';
import { BLINK_HOLD, PARAM_RANGES, blinkOpen, blinkOver, defaultParams, defaultTuning, eyeFade, smooth, type Params, type Tuning } from './params.js';
import { type PartDef, type TouchReaction } from './parts.js';
export { BLINK_HOLD, PARAM_RANGES, blinkOpen, blinkOver, defaultParams, defaultTuning, eyeFade, smooth, type Params, type Tuning };
export interface LayerDef {
    id: string;
    name: string;
    texture: string;
    frames?: string[];
    mask?: string;
    /** the mouth's frames by name: closed, half, open (and round, wide in newer builds); older builds have no list */
    visemes?: string[];
    /** an expression patch as drawn while the character talks: without its own mouth; older builds have none */
    talk?: string;
    x: number;
    y: number;
    w: number;
    h: number;
    group: 'head' | 'body' | 'hair_back' | 'hair_side' | 'hair_front' | 'hair_inner';
    depth: number;
    role?: string;
    pivot?: [number, number];
    clip?: string;
    range?: [number, number];
    param?: string;
    /** an expression patch that changed the brows ("redrawn"): the neutral `brows` layer fades out under it, and the
     *  layer of role `expr_brows` with the same param (that expression's brow zone) fades in over the bangs */
    brows?: string;
    /** the brows that expression drew, matted, drawn above the bangs after the brows layers while it shows:
     *  where a frown or raised brows moved them, outside the `expr_brows` zone, the patch under the bangs showed them in
     *  pieces between the strands */
    brow_tex?: string;
    /** a .webp copy exists next to each of this layer's PNGs (much smaller) */
    webp?: boolean;
    /** chains (rig.chains ids) that bend this layer: each vertex takes them by its distance to their lines (a strand,
     *  a twin tail, a cord). Its hair springs are off: the chains replace them */
    bones?: string[];
    /** the whole layer hangs from this point and moves as the head does there (turned with its roll), instead of
     *  following the head's surface vertex by vertex: a twin tail tied at its ribbon, a lock hanging from behind the jaw */
    rigid?: [number, number];
    /** role blush: its opacity by expression (smile, or an expression layer's param), summed */
    blush?: Record<string, number>;
    /** shown only with these expressions (opacity: weight x the expression, summed, at most 1) / faded out by them: a
     *  drooping ahoge drawn for sad in place of the upright one */
    show?: Record<string, number>;
    hide?: Record<string, number>;
    /** front hair: how far out from the head's centre (share of the head ellipse) its depth stays whole before fading to
     *  none at the outline; 0.55 when missing. Deep bangs need it smaller, or their side edge slides over the hair behind */
    fall?: number;
    /** a hair layer: where (share of the head ellipse) its depth has faded to none (1 when missing: the head's outline).
     *  Past 1 the hair round the head turns with it, not only the hair over it; side / back hair use
     *  `fall` for where the fade starts too (0.7 when missing) */
    fall_end?: number;
}
type Box = [number, number, number, number];
/** model.json's `format` and the newest `version` this runtime reads (format.ts). The models livliv.ai
 *  builds are v3 (`livemaker-puppet`), an export v4: both arrive here as
 *  ModelDef, the v3 shape */
export { FORMAT, FORMAT_VERSION, LEGACY_FORMAT, readModel } from './format.js';
/** a model as the runtime draws it: model.json v3 as it is, or v4 lowered to it (format.ts readModel) */
export interface ModelDef {
    format: string;
    version: number;
    name: string;
    canvas: [number, number];
    anchors: {
        head: {
            cx: number;
            cy: number;
            rx: number;
            ry: number;
        };
        face: Box;
        neck_y: number;
        top_y: number;
        bottom_y: number;
        /** full-body models: the body's points and ground line. With it the upper body turns about the hips, the
         *  figure sways from the ankles with the feet on the ground, the hips and a hem follow (fullbody.ts) */
        body?: BodyAnchors;
        /** full-body models: the head-chest window the camera fits by default (Puppet.fit), as a half-body picture fills
         *  its canvas */
        frame?: Box;
        /** full-body models: the lowest hair pixel, where long hair swings with its full weight */
        hair_bottom_y?: number;
        /** the top of the choker or collar (drawn views of a multi-view character) */
        collar_y?: number;
        hair_root_y: number;
        eyes?: Box[];
        /** per eye; null: no brow found (under the bangs, or not told from the hair). Only builds with brow_lines move them */
        brows?: (Box | null)[];
        brow_lines?: (BrowLine | null)[];
        jaw?: {
            top: number;
            chin: number;
            half: number;
            open: number;
            round?: number;
            wide?: number;
        };
        chest?: {
            cx: number;
            cy: number;
            rx: number;
            ry: number;
        };
    };
    layers: LayerDef[];
    tuning?: Partial<Tuning>;
    /** labels: every language's name (v4), label the one picked for this page */
    expressions?: {
        id: string;
        label: string;
        labels?: Labels;
        key?: string;
    }[];
    /** class.input: what the build saw in the picture, read by lidCurveFits */
    profile?: {
        id: string;
        label: string;
        class?: {
            input?: {
                facing?: string;
                glasses?: boolean;
            };
        };
    };
    rig?: Partial<Rig>;
    /** the version of the layer images, added by the server: a hash of their names and bytes */
    tex?: string;
    /** head-turn keyforms measured from a generated video: a file next to model.json. Optional, an
     *  older player ignores it */
    keyforms?: string;
    /** the corner mark an exported package carries: "LivLiv" on the free plan, the owner's own text,
     *  or null. The SDK draws it; livliv.ai draws its own over the live window. A v4 package's is meta.watermark */
    watermark?: string | null;
    /** v4 only: the package's meta (author, license, generator, the mark it asks for) and its optional files */
    meta?: ModelMeta;
    files?: ModelFiles;
}
/** keyforms.json: for each key pose (angleX or angleY at `value`, at the model's turn / nod tuning of the time) one
 *  displacement field per layer group on a `cell` px grid, int16 dx, dy in `units` px, rows x cols, base64: "head" for
 *  every head layer, "hair" for every hair layer (one field, like the hair weights: no seam between two hair layers can
 *  open), or a layer's own id */
export interface KeyformFile {
    version: number;
    cell: number;
    cols: number;
    rows: number;
    units: number;
    turn: number;
    nod: number;
    /** param 'diag': a key only a caller weights (keyWeights), not an angle (the multi-view player's corners) */
    keys: {
        param: 'angleX' | 'angleY' | 'diag';
        value: number;
        fields: Record<string, string>;
        /** groups whose field is the head's, stored once (a field written three times tripled the file) */
        same?: string[];
    }[];
    /** per group, on the same grid (uint8, 255 = all of it, base64): how much of the measured pose a vertex takes, the
     *  rest staying as the rig puts it ("face only": the features move as measured, the face's outline as the rig) */
    mask?: Record<string, string>;
    /** 'hermite': each angle's two keys (-v, +v) blend so the motion's speed is the same on both sides of 0: linearly, a turn whose left and right keys differ changed speed as it crossed the front. Missing: linear */
    interp?: 'hermite';
}
/** per-category rig recipe written by the pipeline */
export type Rig = {
    yaw: number;
    pitch: number;
    roll: number;
    bulge: number;
    /** spring chains [k1, c1, gain, k2, c2]: the bangs', long hair's, and (optional) the side hair's: hair beside
     *  the face at head height takes it instead of the bangs' by how far out it lies (SIDE_AT); without it, the bangs' */
    hair: {
        front: number[];
        back: number[];
        side?: number[];
    };
    hair_limit: number;
    /** how much each chain [front, back, side] is thrown by the head's own acceleration: the face's centre on the
     *  head is the pivot, so a turn or nod leaves the hair behind and lets it swing back when the head stops, as a Cubism
     *  pendulum does. Missing: the chains only take the hair root's speed (gain) and the wind */
    hair_drive?: number[];
    wind: number;
    breath: number;
    sway: number;
    brow: number;
    /** torso: share of the head turn / tilt it follows, breathing amount, chest spring (0 = none) */
    body: {
        yaw: number;
        roll: number;
        breath: number;
        bust: number;
    };
    /** pieces that swing on their own (hand-rigged builds); optional */
    chains?: ChainDef[];
    /** how much a nod eases off toward the ends of its range (0.25 when missing); 0 keeps it linear, which a player
     *  blending puppets of several drawn views needs (they meet half way only if each moves in proportion) */
    pitch_ease?: number;
    /** the bulge's profile, 1 - r^(2 * bulge_shape) (1 when missing: a paraboloid). Above 1 the middle of the face is
     *  flatter and the cheeks steeper: the eyes keep their width on a turn while the face's sides foreshorten (per character) */
    bulge_shape?: number;
    /** how far the whole head drifts toward a turn / a nod, in head radii at a full one ([0.12, 0.08] when missing) */
    drift?: [number, number];
    /** the bulge's reach, in head radii sideways, up and down ([1, 1, 1] when missing: the skull ellipse). Past 1 the
     *  hair round the skull (crown, temples, ears, a hat) lies on the same rounded volume and turns with the face, and the
     *  face keeps its shape on a turn: the foreshortening is spread over the whole head instead of piling up at the face's
     *  edge (the rig template). A 4th value is the reach sideways low on the head: from the skull's middle down
     *  the sideways reach eases to it, reached at the 5th value (a share of the reach down; 1 when missing: at the chin),
     *  so what hangs beside the jaw and the neck stays with the body (v3) */
    bulge_extent?: [number, number, number] | [number, number, number, number] | [number, number, number, number, number];
    /** the neck twists with the head: under what chinFollow moves with the head, the neck's column takes
     *  `twist` of the head's sideways shift at the chin, fading to none `reach` face heights below the chin (0.45 when
     *  missing). Missing: the neck stays with the body, as before */
    neck?: {
        twist: number;
        reach?: number;
    };
    /** the jaw drop for builds whose edits measured none, as a share of the face height at the open frame (procJaw,
     *  0.015, when missing) */
    jaw?: number;
    /** the mesh lattice's cell (model px), pinned: a full-body model keeps the head-chest density (12) on its tall
     *  canvas. Missing: from the canvas (format.ts latticeCell) */
    lattice?: number;
    /** soft parts (format 4.3, parts.ts): regions that move on their own, an upright animal ear the first kind. Read
     *  by readParts, which skips the kinds this player does not know and drops what is not valid */
    parts?: PartDef[];
};
/** one swinging piece: a rope of points (root first, model px) pulled toward its drawn shape in the frame of what it
 *  hangs from, thrown by that root's acceleration, kept hanging down by gravity as far as `hang` says. Cubism's
 *  physics does the same with pendulums driving parameters; here the rope bends the layers' meshes directly */
export interface ChainDef {
    id: string;
    /** what the root moves with: the head (at `depth`, like a head layer) or the torso */
    attach?: 'head' | 'body';
    depth?: number;
    points: [number, number][];
    /** pull toward the drawn shape at the root end and at the tip (1/s²): stiff roots, loose tips */
    k: [number, number];
    /** velocity damping (1/s) */
    damp: number;
    /** how far the root's acceleration throws it (1: like a free pendulum) */
    drive: number;
    /** 0: the shape turns with the head / torso; 1: it keeps hanging straight down when they tilt */
    hang: number;
    /** idle sway at the tip (model px) and its rate (Hz) */
    wind: number;
    freq?: number;
    /** how far a joint may leave its rest place (model px) */
    limit?: number;
    /** skinning falloff (model px): between two chains a vertex takes the nearer one */
    sigma?: number;
    /** how far from its line (model px) the chain still bends the layer, fading out to 1.6x that; none: the whole layer
     *  (a strand, a tail). With it a chain bends one part of a big layer (a side volume of the back hair) and the rest
     *  keeps the layer's hair springs */
    reach?: number;
    /** degrees the chain bends (around its root) at a full expression, by expression param: an ahoge drooping when sad */
    bias?: Record<string, number>;
}
export declare const defaultRig: () => Rig;
/** the deepest the bangs go when tuning.fringe pulls them out: the usual 0.15 bangs reach 2x; at 0.45 (3x) strands
 *  crossed the eyes on a turn. A layer drawn deeper keeps its own depth */
export declare const FRINGE_MAX = 0.3;
/** Long hair lying on the shoulders and chest goes with the body, not the head. Moved with the head alone, on a large move of
 *  the head and the torso together it slid tens of pixels over the clothes, and what it had covered showed between the strands
 *  (light clothes in fragments through dark hair, a hard edge along a collar). Where the hair lies over the body (its coverage
 *  field, as the long hair's swing reads it) it takes this share of the head's motion less, from the neck down; beside the body
 *  and above the neck nothing changes. A model without tuning.hairRest gets the default; a still frame is the same either way */
export declare const HAIR_REST_DEFAULT = 1;
export declare function hairRestOf(t: Partial<Tuning> | undefined): number;
/** what tuning.fringe at `k` does to a layer of depth `d`: a factor on its depth, 1 at k = 1 exactly (nothing else read), so a
 *  character nobody moved it on draws as before bit for bit. Per layer, not per vertex: the fall-off at the skull's edge stays */
export declare function fringeScale(d: number, k: number | undefined): number;
/** how far tuning.fringe can go on a character whose bangs have depth `d` (2 at most; 0 when it has no bangs depth to scale) */
export declare const fringeTop: (d: number) => number;
interface GLLayer {
    def: LayerDef;
    tex: WebGLTexture;
    frames: WebGLTexture[];
    mask?: WebGLTexture;
    talk?: WebGLTexture;
    browTex?: WebGLTexture;
    vao: WebGLVertexArrayObject;
    pos: WebGLBuffer;
    uvs: WebGLBuffer;
    tris: WebGLBuffer;
    count: number;
    rest: Float32Array;
    out: Float32Array;
    /** the mesh's triangles (vertex indices, the index buffer's) */
    tri: Uint32Array;
    /** the main texture's size in texels */
    tw: number;
    th: number;
    /** the GL buffer holds `out` as deform left it (several renders of one frame, as the multi-view player does, upload
     *  it once: re-uploading a buffer a draw still uses waited on that draw, 94 ms a frame drawing one puppet thrice) */
    uploaded?: boolean;
    wHead: Float32Array;
    wPhys1: Float32Array;
    wPhys2: Float32Array;
    dep: Float32Array;
    wFront: Float32Array;
    /** how much of the long hair's swing (Puppet.sway) the vertex takes: 0 at the shoulders, 1 at the tips (hair layers only) */
    wSway: Float32Array;
    /** how much the vertex rests on the body (hair layers only): the body's coverage there, from the neck down, 0 in the bangs;
     *  the head's weight is wHead x (1 - hairRest x wHold) */
    wHold?: Float32Array;
    wBrow: Float32Array;
    browSide: Int8Array;
    wJaw: Float32Array;
    /** the most the brow field moves each vertex (model px; Infinity: no cap), from brow_lines' cap */
    browCap: Float32Array;
    /** body (neckFollow): how much of the head's roll each vertex takes about the neck */
    wNeck?: Float32Array;
    /** body (rig.neck): how much of the head's sideways shift at the chin each vertex takes */
    wTwist?: Float32Array;
    /** brows drawn over the bangs: per vertex how far it moves as the front hair does instead of as the head
     *  (fol; folB for the brows an expression drew, browTex, drawn from outB), and the front hair's weights there (alt:
     *  dep, wHead, wPhys1, wPhys2, wFront per vertex) */
    fol?: Float32Array;
    folB?: Float32Array;
    outB?: Float32Array;
    alt?: Float32Array;
    stencilRef: number;
    /** eye patch and iris (lidCurve): per vertex, the height its column squashes toward, the closed lash the lid layer draws */
    pivY?: Float32Array;
    /** iris (lidCurve): that height at the iris's centre, where irisLid's drop is measured */
    pivC?: number;
    /** iris: how far it sits off its eye patch this frame (model px, at most 1): 0 at rest, where the stencil cuts it as
     *  always; above it the soft mask takes over (softIris). Eye patch: the channel of the mask texture its whites
     *  were drawn into this frame, -1 none (the stencil) */
    soft: number;
    maskCh: number;
    /** per keyform (Puppet.keys order): how far each vertex sits from where the rig alone puts it at that key pose */
    kf?: (Float32Array | null)[];
    /** the chains bending it (LayerDef.bones), and for brows over chained bangs the bangs' chains (alt) */
    skin?: Skin;
    altSkin?: Skin;
    /** soft parts (rig.parts): for each part whose field takes in some of this layer's vertices, the part (index into
     *  Puppet.soft.runs), those vertices and what each keeps at rest (parts.ts vertexData) */
    inParts?: {
        k: number;
        i: Int32Array;
        d: Float32Array;
    }[];
    /** an arm or a wing (rig["x-limbs"], limbs.ts): its index in Puppet.limbs, which poses this layer on top of the body's motion */
    limb?: number;
    /** a pose's drawing, or a layer a pose hides (rig["x-poses"]): its opacity is asked of Puppet.limbs each frame */
    posed?: boolean;
}
interface Skin {
    B: number;
    c: Int16Array;
    seg: Int16Array;
    t: Float32Array;
    ux: Float32Array;
    uy: Float32Array;
    w: Float32Array;
    /** per vertex, how much of the chains it takes in all (0: out of their reach, skipped) */
    sum: Float32Array;
}
interface ChainRun {
    def: ChainDef;
    /** rest joints, current and previous joints (the root's frame, model px), segment lengths, arc length (0..1) */
    R: Float32Array;
    p: Float32Array;
    q: Float32Array;
    len: Float32Array;
    s: Float32Array;
    /** per joint: displacement from rest and how far the rope turned there (rad) */
    disp: Float32Array;
    beta: Float32Array;
    /** the root in the world, its velocity, its smoothed acceleration, and the turn of its frame (rad) */
    W: [number, number];
    V: [number, number];
    acc: [number, number];
    rho: number;
    started: boolean;
    phase: number;
    /** any joint off its rest place (else the chain bends nothing and its layers skip it) */
    moving: boolean;
}
/** cap (optional): per sample the most the brow may move there (model px), where it lies under opaque bangs */
export type BrowLine = {
    x: number[];
    bottom: number[];
    lid: number[];
    cap?: number[];
};
/** what a caller may give a load: see Puppet.load */
interface LoadExtras {
    signal?: AbortSignal;
    onImage?: (came: number, of: number) => void;
    /** the new model takes the motion over where the one before is (carryMotion): the same character, edited and loaded again */
    keepMotion?: boolean;
}
interface Spring {
    x: number;
    y: number;
    vx: number;
    vy: number;
}
/** The long hair's swing below the shoulders. Below the jaw, long hair follows the torso and its springs take only the head's speed,
 *  so its tips moved less than the hair at the shoulders. A pendulum hung between the hair's root and the neck, thrown by that point's
 *  acceleration (head and torso), swings the hair sideways from `top` head half-heights below the neck, rising to the hair's own
 *  bottom by the power `curve`; `freq` Hz and damping ratio `damp` (it settles by itself); `drive` how hard it is thrown at tuning 1;
 *  `limit` how far it may swing, in face widths at the tips (times the strength above 1). Over the body (its alpha blurred `bodyBlur`
 *  face widths) it is taken down by `body`, so a lock between an arm and the torso does not slide behind the arm in pieces. Only hair
 *  that hangs from the head swings: hair-layer pixels apart from it by more than 2 x `bridge` face widths (a scrap of a cape left in a
 *  hair layer) keep to the body as before. Strength = tuning.hairBack (or hair) x tuning.hairSway; at 0 every frame is as before */
export declare const SWAY: {
    top: number;
    curve: number;
    freq: number;
    damp: number;
    drive: number;
    limit: number;
    body: number;
    bodyBlur: number;
    bridge: number;
};
export interface SwayState {
    x: number;
    vx: number;
    px: number;
    pvx: number;
    ax: number;
    started: boolean;
}
export declare const swayState: () => SwayState;
/** a coverage map of the canvas: cells `g` model px wide, `w` x `h` of them, values 0-1 */
export interface Field {
    g: number;
    w: number;
    h: number;
    a: Float32Array;
}
/** lattice cells (the meshes' one lattice) of the hair that hangs from the head: `w` x `h` from lattice cell (`ox`, `oy`), 1 = hangs */
export interface Hang {
    ox: number;
    oy: number;
    w: number;
    h: number;
    r: Uint8Array;
}
/** one step of the swing: the pivot's x this step (model px), the strength (0 holds it still at 0), the face width (its limit). The
 *  pivot's acceleration is low-passed (~40 ms) so a tracked face's jitter does not shake it */
export declare function stepSway(sw: SwayState, px: number, dt: number, strength: number, fw: number): void;
/** how much of the swing a hair vertex at height `y` takes: none at `top` and above, rising to all of it `len` below; none in the
 *  bangs (`f`); less over the body (`cover`, 0-1). One function of position for every hair layer, so no seam can open */
export declare function swayWeight(y: number, top: number, len: number, f: number, cover: number): number;
/** which of the hair layers' lattice cells (`cells`, 1 = some hair layer draws there; `w` x `h`) hang from the head: flood-filled
 *  from those in the first `seed` rows (above the neck), across gaps of up to 2 x `bridge` cells (a hair tie, a ribbon the cut took
 *  out of a twin tail). What stays apart is a scrap of the clothes or the body that the cut left in a hair layer */
export declare function hangingCells(cells: Uint8Array, w: number, h: number, seed: number, bridge: number): Uint8Array<ArrayBuffer>;
/** whether the lattice point (gx, gy) borders a cell of the hair that hangs from the head; all of it does without a map */
export declare function hangsAt(H: Hang | undefined, gx: number, gy: number): boolean;
/** a box blur of radius r cells, rows then columns, twice (close to a Gaussian); values stay within those given */
export declare function blurField(a: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer>;
/** the field at model point (x, y), bilinear; 0 without one */
export declare function fieldAt(F: Field | undefined, x: number, y: number): number;
/** the body's coverage, coarse (a cell a sixteenth of the face wide) and blurred SWAY.bodyBlur face widths: from its texture's
 *  alpha, or with `alpha` undefined (a texture the page may not read) from its box */
export declare function coverField(L: {
    x: number;
    y: number;
    w: number;
    h: number;
}, canvas: [number, number], fw: number, alpha?: (w: number, h: number, g: number) => Float32Array): Field;
type Group = 'front' | 'back' | 'side';
export declare class Puppet {
    gl: WebGL2RenderingContext;
    canvas: HTMLCanvasElement;
    model: ModelDef;
    private anchorModel;
    layers: GLLayer[];
    byId: Map<string, GLLayer>;
    params: Params;
    prog: WebGLProgram;
    uView: WebGLUniformLocation;
    uAlpha: WebGLUniformLocation;
    uTex: WebGLUniformLocation;
    uCut: WebGLUniformLocation;
    uMode: WebGLUniformLocation;
    uMaskOff: WebGLUniformLocation;
    uMaskSel: WebGLUniformLocation;
    uSoft: WebGLUniformLocation;
    /** softIris: the whites of the eyes whose iris moved, drawn as they show this frame over the eyes' box (a channel
     *  each), and that box's size as allocated (it only grows) */
    maskFb: WebGLFramebuffer | null;
    maskTex: WebGLTexture | null;
    maskSize: [number, number];
    /** per hair group a 2-segment chain [root->mid, mid->tip]: the bangs', long hair's (side hair takes either by where it
     *  lies, place()'s f), and the side hair's when the rig has one (rig.hair.side) */
    chains: Record<Group, [Spring, Spring]>;
    lastHead: {
        x: number;
        y: number;
        roll: number;
    };
    /** rig.hair_drive's pivot: the face's centre on the head, its smoothed velocity and acceleration (model px, s) */
    drive: {
        x: number;
        y: number;
        vx: number;
        vy: number;
        ax: number;
        ay: number;
        started: boolean;
    };
    /** the long hair's swing (SWAY): x is model px at the hair's tips; the layers take it by wSway */
    sway: SwayState;
    /** where the long hair ends (the swing's reach), and the body's coverage (less swing over it), set when a model is built */
    swayBottom: number;
    bodyCover?: Field;
    /** the character's arms and wings that are their own layers (limbs.ts); null when the model lists none */
    limbs: LimbRig | null;
    private limbAt;
    /** ... and which hair hangs from the head (the rest keeps to the body) */
    hairHang?: Hang;
    /** smoothed torso pose (degrees): the body lags the head */
    body: {
        yaw: number;
        roll: number;
    };
    /** chest spring: position / velocity, relative to the chest anchor's rigid motion */
    bust: {
        x: number;
        y: number;
        vx: number;
        vy: number;
        px: number;
        py: number;
    };
    time: number;
    background: [number, number, number, number];
    zoom: number;
    panY: number;
    /** where the user put the character, on top of zoom / panY: x, y as shares of the canvas width / height (y up), s a
     *  scale around the canvas center (dragging and zooming in the live window) */
    view: {
        x: number;
        y: number;
        s: number;
    };
    /** automatic movement on top of that, same units (talking hops, head position, actions). It never lifts a bottom
     *  edge the drawing is cut off at (half-body characters) above where `view` alone puts it: render() moves the
     *  picture down by whatever it would show */
    move: {
        x: number;
        y: number;
        s: number;
    };
    /** the drawing reaches its bottom edge (cut off there): set on load from anchors.bottom_y (never on a full-body model) */
    cutBottom: boolean;
    /** what the camera fits into the view on a full-body model: its head-chest frame (the default, as a half-body
     *  picture), the whole figure, or down to the knees. A model without anchors.frame always fits its canvas */
    fit: Fit;
    /** full-body models: the crouch and the talking dip automatic movement asks for (setMove; shares of the frame's
     *  height, <= 0). The crouch drops the hips, the legs shorten as straight lines and the feet stay; the dip lowers
     *  only what is above the waist band */
    crouch: number;
    dip: number;
    /** full-body models: the share of the hips' slow shift of weight (0: they stay still); physicsScale scales
     *  all of the hips' and the hem's motion */
    fbIdle: number;
    /** the model stands on a ground line (anchors.body): automatic movement keeps its feet there */
    get grounded(): boolean;
    private fb;
    /** the hips' shift (model px) and its speed, their tilt (rad), the hem's spring (model px) */
    private fbm;
    /** body layers take the hips' tilt and the hem on top (deform sets it per layer; hair has its own chains) */
    private fbParts;
    /** a full-body model's pose, worked out once per change (bodyOffset runs for every vertex): the waist's and the
     *  ankles' turns (rad, with their cos / sin), the hips' shift, the crouch and the dip (model px) */
    private pv;
    /** device pixels per CSS pixel at most (the power-saving mode draws at 1) */
    maxDpr: number;
    /** draw at exactly this many pixels (a video's frame) instead of the canvas's size on the page */
    size: [number, number] | null;
    physicsScale: number;
    hidden: Set<string>;
    tuning: Tuning;
    /** the bangs layer's own depth (0: none), which the brows over them (alt) were weighted with: tuning.fringe scales it */
    bangsDepth: number;
    rig: Rig;
    /** extra expression weights by layer param name (smile lives in params) */
    expr: Record<string, number>;
    /** displayed smile: eases toward params.smile so switching it never pops */
    smileShown: number;
    /** mouth frame shown (0 the picture's own mouth, 1 half, 2 open, then round / wide / shut where the build has them, see vis): follows
     *  mouthOpen and vowel with hysteresis and a minimum hold, and switches at once. Any fade between two different
     *  drawings shows both half transparent (a pale double mouth), and while talking the frames change so often that a
     *  ~70 ms fade meant the mouth was nearly always mid-fade.
     *  mouthW: each frame's weight for the jaw, which eases after the frame in ~40 ms */
    mouthFrame: number;
    mouthW: number[];
    mouthHeld: number;
    /** loudness level (0 closed, 1 half, 2 open) and vowel shape of the frame shown: the states the hysteresis runs from */
    mouthAmp: number;
    mouthShape: '' | 'round' | 'wide';
    /** frame index of the round / wide mouth, when the build has them, and of the closed mouth a picture drawn with
     *  its mouth open talks with between syllables */
    vis: {
        round?: number;
        wide?: number;
        shut?: number;
    };
    /** each frame's kind (closed, half, open, round, wide) and jaw drop (model px) */
    frameKind: string[];
    frameJaw: number[];
    /** jaw drop for builds whose edits measured none (most in newer builds: the open edits rarely move the drawn jaw line), as a
     *  share of the face height at the open frame (half 0.45, round 0.7, wide 0.35 of it). 1.5 %: the chin line moves
     *  4-8 px, no gap at the neck on the 20 shown characters open / turned / tilted. 0 turns it off; set before load() */
    procJaw: number;
    /** the chin as one piece while talking and nodding: the mouth frames hold
     *  the original lower face round the mouth (and on some builds the chin line): they follow the jaw like the face, the
     *  frame's own squeeze fading out toward the chin; the neck right under the chin follows the head and the jaw, so the
     *  drawn chin shadow stays under the chin. false: as before. Set before load() */
    chinFollow: boolean;
    /** how far below the chin the neck still follows the head, as a share of the face height (chinFollow) */
    chinNeck: number;
    /** across, from the face's centre line: the neck follows fully within the first share of the face width and not at
     *  all past the second (chinFollow) */
    chinNeckX: [number, number];
    /** the shoulders by the neck tilt with the head's roll this much, fading out within neckFollowY face heights
     *  below the neck line and from neckFollowX face widths across; 0: still, as before. Set before load() */
    neckFollow: number;
    neckFollowY: number;
    neckFollowX: [number, number];
    /** time left of 'talking' (TALK_LATCH after the last half / open frame) */
    talkLeft: number;
    /** center the view on the head (eval / close-up shots) */
    focusHead: boolean;
    /** the model's keyforms (param, value, and the tuning they were measured at); kfOff: the rig alone (while measuring
     *  it, and for side-by-side comparisons) */
    keys: {
        param: 'angleX' | 'angleY' | 'diag';
        value: number;
        scale: number;
    }[];
    /** keyforms.json's interp 'hermite': per key, the key on the other side of 0 of the same angle (-1: none) */
    private kfPair;
    kfOff: boolean;
    /** A seed for the soft parts' twitches and the touch reaction's draws, which each load starts from: the same twitches
     *  at the same moments and the same draws on every run, for tests and recordings (any number, taken as a 32-bit whole
     *  one). null: from the platform's random bytes.
     *  Never from Math.random, which the idle motion draws its blinks and glances from. Not a secret's randomness */
    partsSeed: number | null;
    /** what a cheek held shows (touch): an expression (an id of the model's; 'shy' also finds a model's own expression
     *  labelled as the standard shy one) at a weight, from the press until `tap` s after the pointer lets go, and by
     *  gesture others (poke, many, hold: TouchReaction), or each run one drawn from `expressions`; null: none. It does
     *  not show while the page shows another expression */
    touchReaction: TouchReaction | null;
    /** the touch reaction's faces as shown, newest last (stepReactions), and the run of presses the last one was in */
    private reactFaces;
    private pressN;
    /** the expression the run drew from the touch reaction's pool (reactionDraw; null: none drawn), the one it showed by
     *  its own at its first press (drawn or the tap's: the next run draws another), and the numbers it draws with, from
     *  partsSeed at each load */
    private runFace;
    private ownFace;
    private reactRandom;
    /** the touch reaction as this model plays it, kept while its fields read the same (zero per-frame allocations) */
    private reactIds;
    /** the head's roll as the last frame drew it (cos, sin): a drag is turned into the parts' rest frame by it */
    private softRoll;
    /** the keyforms the keys were measured from, kept to measure them again when turn, nod, fringe or hairRest changes
     *  (retune), and their fields decoded */
    private kfFile;
    private kfBytes;
    /** each key's weight (Puppet.keys order) set by the caller instead of taken from the angle: a player switching
     *  between puppets of drawn views morphs each toward the other's layout over a fixed time */
    keyWeights: number[] | null;
    /** draw only the layers this accepts (a player composing one picture from several puppets: the hair of one, the face
     *  of another); null draws all */
    only: ((d: LayerDef) => boolean) | null;
    /** draw the mask layers (roles hole, edge, edge_wide: moved like any layer, never drawn otherwise) */
    masks: boolean;
    /** a half-closed eye squashes toward the closed lash its lid layer draws, column by column, on the models lidCurveFits
     *  allows; false: toward one height per eye on every model, as before (for comparisons). Set before load() */
    lidCurve: boolean;
    /** a half-closed eye covers the iris like a lid: the eye patch and its whites squash as before; the iris above
     *  the line they squash toward keeps its shape, drops irisDrop of the way its centre would have gone (the pupil
     *  stays in the slit) and goes under the upper lid, the part below squashes with the lower lid (its round bottom
     *  stays on the lower lash: cut there instead, a big iris came out a box at 45 %). Only irises with gaze travel: one
     *  without fills its eye (a chibi's bead, a mascot's pupil), and cut flat by an undrawn lid it read as a dark bar;
     *  it squashes whole, as before. false: every iris squashes with its patch, flat (for comparisons) */
    irisLid: boolean;
    irisDrop: number;
    /** an iris off its eye patch (a glance, a blink) is cut by the whites' alpha, antialiased; false: by the 1-bit
     *  stencil at mask alpha 0.5 everywhere, stepped along the cut (for comparisons). At rest it is the
     *  stencil either way, so the rest pose stays as built */
    softIris: boolean;
    /** draw everything a model may draw once on its first frame, out of sight (warm): off by default here, on in Player */
    prewarm: boolean;
    /** the model's textures and ways of drawing have not been used yet: the next render draws them once first (warm) */
    private cold;
    /** a look toward the nose stops the iris's inner edge at the drawn inner corner, where the whites end: past it
     *  the whites' straight end cut the iris. Its far edge travels on, so the iris narrows as an eyeball
     *  turning does, to irisNasalNarrow of its width at most, and then stops whole (1: stops whole at the corner, the eyes
     *  diverge). Outward, up and down as before; false: the build's travel both ways (for comparisons) */
    irisNasal: boolean;
    irisNasalNarrow: number;
    /** the blink hand-over (eyeFade): the open eye stays whole until it is a thin slit, so no see-through iris shows
     *  mid-blink. A player holds each blink shut for BLINK_HOLD with it on. false: the blink as before */
    blinkHandover: boolean;
    /** per eye side (L / R): its iris's room toward the nose, measured at load */
    private nasal;
    /** the model's swinging pieces (rig.chains), simulated in update() */
    chainRuns: ChainRun[];
    /** a model with swinging chains (rig.chains): its highlights follow the gaze and sparkle */
    get chained(): boolean;
    /** multi-view players (one puppet per drawn view): leave out the body (a side view drawn over the front one keeps the
     *  front's torso) or everything but the body (the front's head once the side view has taken over) */
    bodyHidden: boolean;
    headHidden: boolean;
    /** the last frame's view transform (render): scale x / y, offset x / y in clip space, and the drawing buffer size */
    lastView: [number, number, number, number, number, number];
    constructor(canvas: HTMLCanvasElement);
    /** baseUrl: the model's folder, or its model.json (the SDK: any name ending in .json); the images are read relative to
     *  it. png: load the lossless layer PNGs even where a WebP copy exists (eval: rest-pose PSNR is scored against the
     *  source, and quality-92 WebP alone costs 1.3–6.4 dB on line art). pack: try the server's textures.bin first (an
     *  exported package has none: the SDK turns it off rather than ask for it and get a 404). signal: calls the load off
     *  until the model starts going in, which then happens at once and whole; it rejects with the signal's reason and the
     *  model before stays. onImage: each image that has come in, of how many */
    load(baseUrl: string, { png, pack: usePack, signal, onImage, keepMotion }?: {
        png?: boolean;
        pack?: boolean;
    } & LoadExtras): Promise<void>;
    /** a model from anywhere (the SDK: files the user picked): its model.json, and each image it names by its path there */
    loadModel(raw: ModelDef, image: (path: string) => Promise<HTMLImageElement>, { png, keyforms: keyformsComing, signal, onImage, keepMotion }?: {
        png?: boolean;
        keyforms?: KeyformFile | Promise<KeyformFile | undefined>;
    } & LoadExtras): Promise<void>;
    /** the model in place of the one before, or, if anything throws on the way (its layers, its keyforms, the GPU out of
     *  memory), the one before exactly as it was: its layers on the GPU, every field, every spring. All in one go: no frame
     *  runs in between. The GPU holds both for that moment */
    private install;
    /** What goes on from the model before (`b`, as it was) to this one, built in its place: the hair groups' springs, each
     *  swinging chain with the same id and as many joints, the torso's lag behind the head, the face's drive, the long hair's
     *  swing, a full-body figure's motion, and the expressions as they show. For the same character edited and loaded again:
     *  its next frame goes on from its last instead of starting at rest. Anything else of it starts as a new model's does */
    private carryMotion;
    private build;
    /** The soft parts this player plays (rig.parts, within LIMITS), and each layer's vertices inside their fields: what
     *  each keeps at rest (vertexData). One field over the lattice: every layer at a place moves alike, the copy of an ear
     *  painted into the hair behind it with the ear; the layers of a group a part avoids are left out of it */
    private buildSoft;
    /** the soft parts this player plays for the model loaded (rig.parts): their ids and kinds */
    get parts(): {
        id: string;
        kind: string;
    }[];
    /** each key pose's fields, as a per-vertex offset from the rig's own pose at that key: measured once here with the
     *  springs at rest, the torso settled and the face neutral, so at the key the character stands exactly as in the clip
     *  and everything else (physics, blinks, mouth, brows, roll) keeps moving on top of it */
    private prepareKeyforms;
    dispose(): void;
    private freeLayers;
    private freeMask;
    private texture;
    private buildLayer;
    /** each vertex's place on the chains `ids` (rig.chains): its nearest point on each chain's line (segment, how far
     *  along), its offset from there, and a weight by distance (a Gaussian of sigma, normalised over the chains) */
    private skinOf;
    /** a vertex's offset from the chains bending it (world px), into o */
    private skinOffset;
    /** where a chain's root is in the world and how far its frame is turned (rad), into o: [x, y, rho] */
    private chainRoot;
    /** how opaque an expression patch (or its brows) is drawn */
    private exprAlpha;
    /** an expression's weight as set (the smile as shown), or the touch reaction's where it shows more of it */
    private exprOf;
    /** a layer's opacity from its show / hide expressions (1 without them) */
    private moodAlpha;
    /** whether render() will draw the layer this frame (deform() skips the rest) */
    private shown;
    /** an expression's weight as shown (smile eases, the others are set by the page) */
    private exprValue;
    /** every chain one step: verlet rope pulled toward its drawn shape (counter-turned by the tilt as far as it hangs,
     *  bent by expressions, swayed by wind), thrown by its root's acceleration, its segments kept at length */
    private stepChains;
    /** the head's turn, nod and roll as sines and cosines: the same for every vertex of a frame, so worked out once per
     *  pose (it was six trig calls per vertex, the biggest part of a frame) */
    private hxC;
    private headTrig;
    private headXform;
    /** rigid torso motion at (x, y): breathing, turn-follow, lean; plus the chest bump when `bust`. A full-body model
     *  (anchors.body) moves by fullBodyOffset instead */
    private bodyOffset;
    /** the upper body's own motion at (x, y) on a full-body model, `t` of the way from the hips (0) to the neck (1):
     *  breathing and the turn-follow slide as bodyOffset has them (the slide FB_GAIN of it), and the waist's turn about
     *  the hips' midpoint by its weight `w` there (0 below the waist band, 1 above it: the upper body turns as one piece
     *  and stays straight) */
    private upperOffset;
    /** a full-body model's weight of the waist's turn (and the talking dip) at height y: 0 below the waist band, 1 above */
    private fbWaist;
    /** ... and of the sway from the ankles: 0 at the ankles and below (the feet stay), 1 above the ankle band */
    private fbAnkle;
    /** how far a full-body model's body is turned at height y (rad): the waist's turn and the ankles' by their weights */
    private fbTurn;
    /** a full-body model's pose (model px, rad), worked out again only when what it is made of changed: the lean
     *  (body.roll, FB_GAIN of it) split into the waist's turn (1 - FB_ANKLE, less the shoulders' answer to the hips'
     *  tilt) and the ankles' (FB_ANKLE), the webcam's sideways move added to the ankles' as the angle that moves the neck
     *  by move.x frame widths (at most about FB_CAM_SWAY), the hips' shift, the crouch and the dip */
    private fbPose;
    /** a full-body model's body motion at (x, y), the waist's part first, then the ankles':
     *  - the upper body's own motion (upperOffset: breathing and the turn-follow from the hips up, the waist's turn as one
     *    piece above the waist band);
     *  - the legs take the hips' shift and the crouch by a weight going straight from 1 at the hips to 0 at the ankles, so
     *    a leg stays a straight line and the feet stay; the talking dip moves only what is above the waist band;
     *  - body layers: the hips' tilt and the hem (partsOffset);
     *  - then everything above the ankle band turns about the ankles' midpoint (the legs lean as straight lines).
     *  Arms go by height: a hand hanging beside the thigh moves with the thigh */
    private fullBodyOffset;
    /** what a full-body model's body layers take on top: the hips' tilt (its own band at the hips, and down the legs) and
     *  the hem (from a little above the hips, most at the hem line, gone a little below it), with a slow breath across
     *  its width */
    private partsOffset;
    /** a full-body model's springs, one sub-step: the hips follow the upper body and shift their weight a little by
     *  themselves, the hem hangs behind the hips and the sway. physicsScale scales all of it (0: they rest) */
    private stepFb;
    /** torso lags the head; the chest spring lags the torso (only when the rig asks for it) */
    private stepBody;
    /** automatic movement (the player's drivers and actions): the webcam's sideways move `x` and distance `s`, a talking bob `talkHop`
     *  (<= 0), an action's move `actY` (a hop: a crouch, then a flight) and the webcam's lean `camY`, as shares of the view
     *  (y up). A half-body model moves the picture by their sum, as `move` always has. A full-body model (anchors.body)
     *  keeps its feet on the ground line: the sideways move sways it from the ankles (fbPose; render() does not slide
     *  it), a hop's crouch and the webcam's lean down (at most CROUCH_CAM) crouch it, the talking bob dips only the upper
     *  body, only an action's flight lifts the whole figure, and a lean up is not followed (it would float) */
    setMove(x: number, s: number, talkHop: number, actY: number, camY: number): void;
    /** closed mouth, no hold pending (a new model, a test starting a clip) */
    resetMouth(): void;
    private stepMouth;
    /** how far frame `i` is along with mouthOpen `m` (0..1): within a frame the opening keeps moving a little */
    private frameEase;
    /** the long hair's swing one step: its pivot halfway between the hair's root on the head and the neck on the torso. Strength =
     *  tuning.hairBack (or hair) x tuning.hairSway (1 by default): 0 keeps every frame as before */
    private stepSway;
    /** Kynesis: a standing figure's flight in model px (y down, so <= 0 in the air). The picture's lift is applied by the
     *  view, after the springs: without this they never felt a takeoff or a landing. 0 on a half-body model, whose move is
     *  already part of what its springs follow, and before the first frame */
    private airWas;
    private airY;
    private stepPhysics;
    /** one frame: time, physics, the mesh. `mesh` false keeps the physics going without moving the mesh (a puppet not
     *  drawn this frame: the multi-view player's drawn views, only one or two of which show at a time) */
    update(dt: number, mesh?: boolean): void;
    /** every layer's vertices at the current params, springs and torso: into each layer's out */
    private deform;
    /** the ears' springs, one physics sub-step: each root where the head puts it (and the torso under the head) */
    private stepSoft;
    /** the cheeks' and the masses' springs, one physics sub-step. A mass's middle is where the torso's rigid motion puts it
     *  (breathing, the turn it follows, a full-body pose), plus on a half-body model the picture's own move (a hop, the
     *  talking bob), plus the head's turn, nod and roll times its `head` (+ turn and + roll: + x; + nod: up) */
    private stepShift;
    /** Soft parts: each vertex in a part's field moves by the part's motion, worked out from its place AT REST, so every
     *  layer at one place moves by exactly the same amount (parts.ts moveVertices); a layer that draws from outB (brows
     *  over the bangs) moves it alike */
    private applySoft;
    /** the touch reaction as this model plays it (reactionIds), looked up again only when one of its fields changes */
    private touchIds;
    /** the touch reaction, a frame: the expression the run of presses picks (reactionPick, the run's drawn one in place of
     *  the tap's), and the faces eased toward it (stepReactions): a new one comes in full over the last before that one
     *  goes */
    private stepReaction;
    /** the touch reaction's face on top and its weight as shown now; null when none shows */
    get touchReactionShown(): {
        expression: string;
        weight: number;
    } | null;
    /** A pointer on a soft part that takes one: a cheek, which a press dents and pushes a little in, a drag pulls (softly,
     *  within its reach) and letting go springs back; while held the touch reaction shows. (x, y): model px as the last
     *  frame drew them (canvasToModel), as poke takes them. 'down' returns whether a cheek took the pointer: the place at
     *  rest under it (through the face's mesh as drawn) is where a cheek's weight is past TAKE, the heaviest one there; the
     *  page then keeps the gesture from its other uses, and a pointer not taken is the page's (a poke). 'move' and 'up'
     *  return whether one was held; 'cancel' lets go as 'up' does and the reaction fades at once (the system took the
     *  pointer: a second finger, the page hidden). Nothing takes it while the cheeks' strength is 0 */
    touch(phase: 'down' | 'move' | 'up' | 'cancel', x: number, y: number): boolean;
    /** whether a pointer holds a soft part (touch) */
    get touching(): boolean;
    /** where the pointer holding a soft part went down (model px as drawn), null when none does */
    get touchAt(): [number, number] | null;
    private drawLayer;
    /** The model's first frame draws everything it may draw later once first, out of sight. A browser may put off a
     *  texture's upload (and the GPU's setup for a way of drawing) until its first use: the first blink could stall on the
     *  closed lashes, the first glance on the eyes' masks, a first expression on its picture. Here: the irises' masks into their
     *  framebuffer (as a glance draws them), then every texture of every layer into one pixel of the canvas, as it is drawn
     *  plainly, and an eye's whites into the stencil with the colour off and an iris through it (as an eye at rest is drawn).
     *  The frame's own masks and its clear (the scissor off again) come after: nothing of this shows */
    private warm;
    /** softIris: the whites of each eye whose iris sits off it (a glance, a blink), as they show this frame, into a
     *  channel each (maskCh) of a texture over their box in drawing-buffer pixels; the iris is then drawn times them
     *  (uMode 2) instead of through the stencil, whose 1-bit cut at alpha 0.5 is a staircase wherever the iris crosses
     *  it. First thing in the frame: switching framebuffers half way through costs a tiled GPU a store and a
     *  reload of the canvas */
    private drawMasks;
    render(): void;
    /** An attachment follows the same deformations and projection as the last rendered frame. */
    anchor(name: AnchorName): AttachmentAnchor | null;
    /** a point on the canvas (CSS px from its top-left) in model px, as the last frame drew it */
    canvasToModel(px: number, py: number): [number, number];
    /** a flick at model point (x, y): every chain passing near it is thrown, the nearest joint hardest (a tap on a twin
     *  tail, the ahoge, a cord). Returns how many chains it moved */
    poke(x: number, y: number, strength?: number): number;
    /** The keyforms measured again, after the feel settings' turn, nod or fringe changed since the model was built: each
     *  key's field is the clip's pose less the rig's own at that key, which turns by turn and nod, its bangs as far off the
     *  face as fringe has them. Measured from rest as a load
     *  measures them, so the character draws as it would built with these settings; the motion going on is kept (every
     *  field resetPhysics resets is put back). Nothing to do for a model without keyforms */
    retune(): void;
    /** springs back to rest (eval / screenshots must not inherit wind sway) */
    resetPhysics(): void;
    snapshot(): string;
    /** For tools (an editor, QA): every layer drawn in the last frame, bottom first, with its mesh as that frame deformed
     *  it: the vertices at rest and as drawn (model px, x y pairs) and the triangles (vertex index triples). A view of the
     *  puppet's own arrays, good until the next frame: read it, never write to it */
    meshes(): readonly MeshView[];
    /** A layer's own picture at (X, Y) of its place at rest (model px): straight RGBA, 0-255. Null outside its box, or for a
     *  layer the model does not have. Read back from the GPU: one pixel at a time, for a click, not for every frame */
    rgbaAt(id: string, X: number, Y: number): [number, number, number, number] | null;
    /** What is under the drawing-buffer pixel (px, py) (from the top left) in the frame last drawn, whatever the pose: the
     *  layers drawn there, top first, each looked up through its own mesh, so a turned head still names the hair it shows
     *  and `rest` is the place in the layer's picture, which does not move with the pose. A layer counts where its picture's
     *  alpha there is at least `faint`, an iris only inside its eye's whites (at least half opaque there, as the stencil
     *  cuts it); the walk stops after `solid` layers at least half opaque. `at` is the point in model px. Each layer's
     *  picture is its main one (a mouth's frames and an expression's talking copy are not read) */
    layersAt(px: number, py: number, { faint, solid }?: {
        faint?: number;
        solid?: number;
    }): {
        at: [number, number];
        layers: LayerHit[];
    };
    private pickFb;
    /** straight RGBA (0-255) of a layer's texture at (X, Y) of its rest place (model px), null outside it. Leaves the
     *  picking framebuffer bound */
    private texelOf;
}
/** a layer's mesh as the last frame drew it (Puppet.meshes): a view of the puppet's own arrays, good until the next frame */
export interface MeshView {
    readonly id: string;
    readonly group: string;
    readonly role?: string;
    readonly clip?: string;
    /** the vertices at rest and as drawn, model px, x y pairs */
    readonly rest: ArrayLike<number>;
    readonly out: ArrayLike<number>;
    /** the triangles, vertex index triples */
    readonly tri: ArrayLike<number>;
}
/** a layer under a point (Puppet.layersAt): its picture's colour there (straight RGBA 0-255) and the place in it, at rest */
export interface LayerHit {
    id: string;
    role?: string;
    group: string;
    rgba: [number, number, number, number];
    rest: [number, number];
}
/** a keyforms.json the runtime can read safely (an untrusted file: a field of the wrong size would be read past its
 *  end): version 1, its grid in range, at most 32 keys, every field and mask exactly the grid's size in base64 */
export declare function keyformsFit(K: KeyformFile): boolean;
/** textures.bin of the model at baseUrl at its images' version (tex), as load() asks for it: a page that knows the
 *  version beforehand can start fetching it before the player loads */
export declare function packUrl(baseUrl: string, tag: string): string;
/** an image from the pack (or a file the user picked), decoded like any other (the same Image path, so the textures come
 *  out the same) */
export declare function loadBlob(b: Blob): Promise<HTMLImageElement>;
export declare function loadImage(src: string): Promise<HTMLImageElement>;
/** lidCurve's models: front-view anime and painterly characters, whose closed eye is a drawn row of lashes. Not chibi or
 *  mascot (the closed eye is an arc or a bead: the fitted line came out tilted and the eye closed into a lemon or a half
 *  moon), not glasses (the frame may sit in the lid layer), not turned builds: those were not checked */
export declare function lidCurveFits(m: ModelDef): boolean;
/** the classic idle: a few sines and a first-order follow. The player's own (livliv.ai's
 *  pages use a livelier one) */
export declare class IdleDriver {
    nextBlink: number;
    blinkT: number;
    look: {
        x: number;
        y: number;
    };
    blinkRate: number;
    /** how long each blink holds the eyes shut (s): BLINK_HOLD goes with Puppet.blinkHandover; 0: as before */
    blinkHold: number;
    nextSaccade: number;
    gaze: {
        x: number;
        y: number;
    };
    apply(P: Params, t: number, dt: number): void;
}
