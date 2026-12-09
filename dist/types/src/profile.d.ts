import { type Params } from './runtime/params.js';
export declare const TRACKING_PARAMETERS: readonly ["angleX", "angleY", "angleZ", "eyeLOpen", "eyeROpen", "eyeBallX", "eyeBallY", "browLY", "browRY", "mouthOpen", "smile", "bodyX"];
export type TrackingParameter = (typeof TRACKING_PARAMETERS)[number];
/** A standard tracking parameter mapped to a model's preferred range. Reversing output reverses motion. */
export interface ParameterRule {
    input: [number, number];
    output: [number, number];
    /** Additional smoothing, 0 (immediate) .. 1 (half a second). */
    smoothing: number;
    /** Response exponent, .2 .. 3; 1 is linear. Signed response curves preserve the linear zero-input result. */
    curve: number;
}
export type ParameterProfile = Partial<Record<TrackingParameter, ParameterRule>>;
export type ParameterSample = {
    input: Params;
    output: Params;
};
export type TrackingProfile = ParameterProfile;
export type TrackingSample = ParameterSample;
export declare function parameterRule(key: keyof Params): ParameterRule;
/** Reads a saved/imported profile; unknown channels and invalid ranges do not become driver instructions. */
export declare function readTrackingProfile(value: unknown): TrackingProfile;
/** Maps normalized tracking parameters for camera, controller or network inputs. */
export declare class TrackingFilter {
    private rules;
    private previous;
    private last;
    constructor(profile?: TrackingProfile);
    get profile(): TrackingProfile;
    set profile(value: TrackingProfile);
    get sample(): TrackingSample | null;
    apply(input: Params, dt: number): Params;
    reset(): void;
}
