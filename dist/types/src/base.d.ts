import { type ActionId as AnyAction } from './runtime/actions.js';
import { type Params, type Tuning } from './runtime/params.js';
import { type ParameterProfile, type ParameterSample } from './profile.js';
export { LivLivError, type LivLivErrorCode } from './errors.js';
export type { Tuning };
/** a short move: see act() */
export type ActionId = Exclude<AnyAction, 'away'>;
export interface PlayerOptions {
    /** Map final live parameters after idle, drivers and actions. Recorded poses bypass this mapping. */
    parameterProfile?: ParameterProfile;
    /** move by itself: breathe, blink, sway, look around (default true). Off: only your params and drivers move it */
    idle?: boolean;
    /** the eyes and head follow the pointer anywhere on the page ('page', the default), only over the canvas
     *  ('canvas'), or not at all (false) */
    followPointer?: 'page' | 'canvas' | false;
    /** drawing-buffer pixels per CSS pixel at most (default 2; 1 saves power on high-DPI screens) */
    maxPixelRatio?: number;
    /** start the frame loop at once (default true) */
    autoplay?: boolean;
    /** keep drawing outside the viewport (default false), for live pose/output streams. Browser background throttling still applies */
    renderWhenHidden?: boolean;
    /** the language expression names are picked in (`expressions[].label`; a BCP 47 tag, default the browser's) */
    lang?: string;
    /** LivLiv models: a seed for the soft parts' twitches and the touch reaction's draws (`expressions`), so every load
     *  twitches at the same moments and draws the same (tests, recordings); missing or null, they come at random. The idle
     *  motion's own randomness is not this */
    partsSeed?: number | null;
}
/** what the canvas shows of a full-body character: 'frame' its head and chest, as a half-body character fills the
 *  canvas; 'whole' the whole figure; 'knee' from the head down to a little below the knees */
export type Fit = 'frame' | 'whole' | 'knee';
/** where the character sits in the canvas: x, y move it by shares of the canvas (y up), zoom scales it about the
 *  center; head: frame the head instead of the whole drawing (avatars, chat bubbles; a BodyPlayer does not use it);
 *  fit: a full-body character's shot ('frame' when missing). A half-body character fills the canvas whatever it says,
 *  and a BodyPlayer does not use it */
export interface View {
    x: number;
    y: number;
    zoom: number;
    head: boolean;
    fit?: Fit;
}
/** A complete displayed pose, independent of the character format. Safe to keep for a recording or send to another
 *  player. The move includes actions; the view is applied separately. */
export interface PlaybackPose {
    /** the final params, in the ranges of PARAM_RANGES */
    params: Params;
    /** the picture's move: x, y shares of the canvas (y up), s a scale. Actions, the talking bob and drivers included.
     *  On a full-body character, see crouch */
    move: {
        x: number;
        y: number;
        s: number;
    };
    /** each expression's weight as shown, 0..1 */
    expr: Record<string, number>;
    /** the player's view (see View) */
    view: View;
    /** Full-body characters only (never set for a half-body one, which ignores them). A full-body character keeps its
     *  feet on the ground: `move.x` sways it from the ankles instead of sliding it, `move.y` is only an action's lift
     *  (>= 0), `crouch` how far the hips go down (a hop's crouch, a lean toward the camera) and `dip` how far the upper
     *  body dips on a syllable, as shares of the frame's height (<= 0). `talk` is the talking bob the dip came from (a
     *  share of the canvas, <= 0): renderPose() draws the dip, not it */
    crouch?: number;
    /** see crouch */
    dip?: number;
    /** see crouch */
    talk?: number;
}
/** one frame being put together, as a driver sees it */
export interface Frame {
    /** the pose so far: write to it (for this frame only) */
    readonly params: Params;
    /** seconds since the last frame, and since the model loaded */
    readonly dt: number;
    readonly time: number;
    /** a face tracker drives the head this frame (lip sync then leaves the head alone) */
    tracked: boolean;
    /** add to params, kept in their ranges */
    add(offsets: Partial<Params>): void;
    /** move the picture: x, y shares of the canvas (y up), s a scale. A full-body character keeps its feet on the ground:
     *  x sways it from the ankles, and a move down crouches it (a little at most) instead of sinking it */
    readonly move: {
        x: number;
        y: number;
        s: number;
    };
    /** a talking bob (a share of the canvas, <= 0), apart from move: a full-body character dips its upper body on it
     *  instead of sinking whole. Lip sync writes it */
    talk: number;
    /** the character stands on a ground line (a full-body character): the player keeps its feet there */
    readonly grounded: boolean;
}
/** something that moves the character each frame: face tracking and lip sync are drivers, and your own code can be */
export interface Driver {
    /** lower runs first: face tracking -10, yours 0 (default), lip sync 10 */
    order?: number;
    update(frame: Frame, player: Host): void;
    /** called when it is removed, or the player disposed */
    dispose?(): void;
}
/** what a driver, the lip sync and the face tracking need of a player: a Player, or a BodyPlayer (kynesis/body) */
export interface Host {
    /** adds a driver; returns a function that removes it */
    use(driver: Driver): () => void;
    /** blinks now (with the idle motion on) */
    blink(): void;
    /** the character's feel settings (see Tuning). Lip sync reads `mouth`, face tracking `mouth` and `expr`. A host of your
     *  own may leave it out: everything at 1 */
    readonly tuning?: Readonly<Tuning>;
}
/** how far a load has come: the files coming in (0..1, in step order, 1 once they are all here; where the size is not
 *  known it stays at 0 until then), then the character going in */
export type LoadProgress = {
    step: 'download';
    progress: number;
} | {
    step: 'build';
};
export interface LoadOptions {
    /** calls the load off: it rejects with an AbortError (or the signal's own reason) and the character before stays. An
     *  already aborted signal rejects at once and leaves a load that is running alone */
    signal?: AbortSignal;
    onProgress?: (progress: LoadProgress) => void;
    /** the new character takes the motion over where the one before is, instead of starting at rest: for the same character
     *  edited and loaded again (an editor's change), so its next frame goes on from its last. Its springs (hair, swinging
     *  pieces), the body's lag behind the head, the long hair's swing and the expression showing go on; its own feel settings
     *  are still the new file's. Default false: a new character starts at rest, as before */
    continueMotion?: boolean;
    /** the URL of a picture to show until the first frame (a character's cover.webp), as the canvas's CSS background: it
     *  fits the canvas's box, adds nothing to the page, and the canvas's own background comes back after. Only while the
     *  canvas shows nothing yet: over a character, that one stays until the next is ready */
    poster?: string;
}
export declare abstract class PlayerBase<Info extends {
    expressions: {
        id: string;
    }[];
}> implements Host {
    readonly canvas: HTMLCanvasElement;
    /** your values for the pose and face (ranges in PARAM_RANGES). The player never changes them */
    readonly params: Params;
    /** see PlayerOptions.idle */
    idle: boolean;
    /** Scale torso turn and lean before the user parameter mapping (0..1). Replayed poses are already scaled. */
    bodyMotion: number;
    /** see PlayerOptions.followPointer */
    followPointer: 'page' | 'canvas' | false;
    /** see PlayerOptions.renderWhenHidden */
    renderWhenHidden: boolean;
    readonly view: View;
    /** see PlayerOptions.lang */
    readonly lang: string;
    /** Called when the canvas's WebGL context is lost (a phone reclaiming the page's GPU memory, a driver reset, too many
     *  contexts on the page). The character is gone from this canvas and does not come back by itself: put a new canvas in
     *  its place and make a new player. On a page with many players, a new context can push out another: release those
     *  that have left (dispose({ release: true })) */
    onContextLost?: () => void;
    /** Called after a frame is drawn, with an independent copy of its final pose. */
    onFrame?: (pose: PlaybackPose) => void;
    private replaySize;
    protected renderSize: [number, number] | null;
    private idler;
    private parameterFilter;
    /** last frame's: a face tracker drove it, the mouth moved (the idle starts no move while the character talks) */
    private was;
    /** frames were drawn with the idle motion off since it last ran: when it goes on, it eases in from them */
    private idleGap;
    private drivers;
    private expr;
    private smile;
    private raf;
    private last;
    private visible;
    private io?;
    private queue;
    private lost;
    /** the load that a new one replaces */
    private running;
    /** the canvas's own background while a poster is showing */
    private posterOver;
    /** pose: the Params the subclass draws from, written to each frame */
    constructor(canvas: HTMLCanvasElement, pose: Params, options: PlayerOptions);
    /** the canvas's WebGL context is gone: nothing draws, and load() rejects with code 'context-lost' */
    get contextLost(): boolean;
    /** the loaded character (null before the first load) */
    get model(): Info | null;
    /** The character's feel settings as they play now, each a factor with 1 the default (see Tuning): a Player's come from
     *  its model's `tuning`, and each load starts again from the new character's own. A frozen copy */
    get tuning(): Readonly<Tuning>;
    /** the frozen copy `tuning` gives, until the settings change (setTuning) or are replaced (a load) */
    private feelView;
    /** Changes some of the character's feel settings while it plays, without loading it again (an editor's sliders): each
     *  a factor from 0 to 10, as in a model file (above 10 counts as 10); `undefined` or `null` puts one back to the
     *  character's own. The next
     *  frame shows them (on a paused player, call resize()). A name that is no setting, or a value that is no number from 0
     *  up, throws a TypeError and changes nothing, except a name `tuning` holds handed back with the value it has there
     *  (`setTuning({ ...player.tuning, mouth: 1.2 })` with a model that brings settings of its own): that one is left as it
     *  is. A load starts again from the new character's own settings. On a BodyPlayer, blink, expr and mouth count (the
     *  rest are kept, for tuning to read back) */
    setTuning(changes: Partial<Record<keyof Tuning, number | null | undefined>>): void;
    get expressions(): Info['expressions'];
    get playing(): boolean;
    /** the poster over an empty canvas, or none */
    private setPoster;
    /** Shared motion response for idle, pointer, tracking and speech. Setting it does not restart drivers. */
    get parameterProfile(): ParameterProfile;
    set parameterProfile(value: ParameterProfile);
    /** Final live parameters before and after the response mapping; null before the first live frame. */
    get parameterSample(): ParameterSample | null;
    /** Shows an expression (an id from `expressions`), easing over from the one before; null goes back to neutral.
     *  weight: how strongly, 0..1. False when the model has no such expression */
    setExpression(id: string | null, weight?: number): boolean;
    /** Plays a short move over whatever drives the character: nod, shake, tilt, hop, jump, shy */
    act(action: ActionId, strength?: number): void;
    /** Dozes (eyes closed, head down, a slow breath, expressions hidden), easing in, until setAway(false) */
    setAway(on: boolean): void;
    /** Looks toward (x, y), each -1..1 from the canvas center (y up), instead of following the pointer; null goes back to
     *  following it. Needs the idle motion on */
    lookAt(x: number | null, y?: number): void;
    /** Blinks now (with the idle motion on) */
    blink(): void;
    /** Kynesis: how far the idle motion goes: `wander` the head's and body's own wander, `moves` its idle moves (a glance,
     *  a look around, a sway), each a factor on the defaults (1: as loaded; 0: none). Breathing and blinking stay */
    setIdleAmounts(amounts: {
        wander?: number;
        moves?: number;
    }): void;
    /** Adds a driver; returns a function that removes it. On a disposed player it is disposed at once: what started
     *  while the player went (a camera, a microphone) does not stay on */
    use(driver: Driver): () => void;
    play(): void;
    pause(): void;
    /** Draws now at the canvas's current size. A playing player follows the size by itself; call this after resizing a
     *  paused one */
    resize(): void;
    /** The current frame as an image (PNG data URL), as the pose is now, the mark included */
    snapshot(): string;
    /** The final pose of the last frame, copied so a recording cannot change the player. */
    getPose(): PlaybackPose;
    /** Draws a recorded pose without running idle motion, drivers or actions again. Pause first. `dt` advances hair and
     *  other physics; `size` sets exact output pixels even on a detached canvas. The model's mark is retained. The player
     *  takes the pose's view. Nothing is drawn before a model is loaded, after dispose() or once the context is lost */
    renderPose(pose: PlaybackPose, dt?: number, size?: [number, number]): void;
    /** Stops, removes the drivers and frees the GPU memory. A load still running rejects. The canvas keeps its WebGL context
     *  and can take a new player afterwards. release: also give the context up, when the canvas is leaving the page: a
     *  browser allows about 16 at once and drops the oldest past that, which may be a character still showing. A canvas
     *  released this way takes no new player, unless it is made at once, in the same task (a framework's unmount and mount).
     *  Safari does not get the room back: reuse canvases there */
    dispose({ release }?: {
        release?: boolean;
    }): void;
    private stop;
    private draw;
    private onMove;
    private onLeave;
    private onLost;
}
