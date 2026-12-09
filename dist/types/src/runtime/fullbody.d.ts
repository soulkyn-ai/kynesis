/** [x, y, confidence], model px */
export type Pt = [number, number, number];
/** a full-body model's body (model px): a pose estimator's points on the full-body picture (OpenPose's sides: _r is the
 *  character's right, on the viewer's left), the ground line the soles stand on, and where a skirt or coat ends. The
 *  player reads the hips, the ankles, ground_y and the hem; the other points are kept for later work */
export interface BodyAnchors {
    hip_l: Pt;
    hip_r: Pt;
    ankle_l: Pt;
    ankle_r: Pt;
    knee_l?: Pt;
    knee_r?: Pt;
    shoulder_l?: Pt;
    shoulder_r?: Pt;
    elbow_l?: Pt;
    elbow_r?: Pt;
    wrist_l?: Pt;
    wrist_r?: Pt;
    neck?: Pt;
    ground_y: number;
    /** the hem's height and its left and right ends there; missing: nothing hangs */
    hem_y?: number;
    hem_x?: [number, number];
}
/** the points a body may have, the four the player reads first */
export declare const BODY_POINTS: readonly ["hip_l", "hip_r", "ankle_l", "ankle_r", "knee_l", "knee_r", "shoulder_l", "shoulder_r", "elbow_l", "elbow_r", "wrist_l", "wrist_r", "neck"];
export declare const BODY_NEEDS = 4;
/** the lean (body.roll) the whole figure takes as a sway from the ankles: a rigid turn about the ankles' midpoint, so
 *  the legs lean as straight lines; the rest bends at the waist */
export declare const FB_ANKLE = 0.5;
/** the half-body follow (rig.body.roll / yaw, the idle sway's bodyZ) is tuned on a picture cut off at the chest; on a
 *  whole figure it reads bigger, so the lean and the turn-follow slide take this share of it */
export declare const FB_GAIN = 0.7;
/** the waist band, in face widths either side of the hips' midpoint: below it the legs, above it the upper body as one
 *  piece; the waist turn and the talking dip go from 0 to 1 across it */
export declare const FB_WAIST = 0.5;
/** the ankle band, in face widths above the higher ankle: the sway from the ankles goes from 0 to 1 across it */
export declare const FB_ANKLE_BAND: [number, number];
/** the webcam's sideways move sways the figure from the ankles instead of sliding the picture (the feet would slide):
 *  the neck moves by move.x frame widths, as a half-body picture slides in its default framing, softly kept under this
 *  angle (degrees) */
export declare const FB_CAM_SWAY = 3;
/** how far the webcam's lean down may crouch the character (share of the frame's height) */
export declare const CROUCH_CAM = 0.04;
/** the hips follow the upper body through a spring: FB_HIP_SLIDE of its sideways slide, FB_HIP_BACK of its lean's
 *  move the other way (a lean from the waist balances over the feet), and a slow shift of weight of their own
 *  (FB_HIP_IDLE face widths). They tilt with how far they are off centre (the hip on the side
 *  the weight went to rises) and the shoulders answer the tilt */
export declare const FB_HIP_SLIDE = 0.7, FB_HIP_BACK = 0.35, FB_HIP_IDLE = 0.035, FB_HIP_K = 9, FB_HIP_C = 4.2;
export declare const FB_HIP_REACH = 0.11, FB_HIP_TILT: number, FB_SHOULDER_ANSWER = 0.5;
/** a hem hangs: it stays behind this share of the hips' and the sway's sideways move, through a spring, with a little
 *  wind (face widths), never further out than FB_HEM_MAX face widths */
export declare const FB_HEM_LAG = 0.4, FB_HEM_K = 16, FB_HEM_C = 3.2, FB_HEM_WIND = 0.018, FB_HEM_MAX = 0.3;
/** Kynesis: in the air the hem trails the figure's vertical speed by this many seconds, on a quicker spring of its own
 *  (about 1.7 Hz, a couple of swings after landing) */
export declare const FB_HEM_AIR = 0.035, FB_HEM_AIR_K = 120, FB_HEM_AIR_C = 6;
type Box = [number, number, number, number];
type Anchors = {
    face: Box;
    neck_y: number;
    body?: BodyAnchors;
    frame?: Box;
};
/** a full-body model's geometry, worked out once at load: the hips' midpoint (the upper body turns about it), the higher
 *  ankle's height (below it the feet stay) and the ankles' midpoint (the figure sways about it), the ground line, the
 *  face width (the unit of every band), the frame's size (the unit of the moves) and the knees' height (the knee shot) */
export interface FullBody {
    hx: number;
    hy: number;
    ankleY: number;
    ax: number;
    ay: number;
    groundY: number;
    fw: number;
    uw: number;
    uh: number;
    kneeY: number;
}
export declare function fullBody(A: Anchors, canvas: [number, number]): FullBody;
/** what the camera fits into the view (model px): the head-chest frame by default, as a half-body picture fills it;
 *  'whole' the canvas; 'knee' the frame's top down to a little below the knees, as wide as the frame's shape asks */
export type Fit = 'frame' | 'whole' | 'knee';
export declare function fitBox(fit: Fit, A: Anchors, canvas: [number, number], fb: FullBody | null): Box | null;
export {};
