import type { Params } from './runtime/params.js';
/** from this strength up the redrawn face shows; below it, only the hint */
export declare const MOOD_FULL = 0.5;
/** what a strength asks for: `face` 0 or 1 (the redrawn face), `hint` 0..1 (how far the pose goes). The hint grows to
 *  the switch and stays, at 40 %, under the redrawn face, which already carries the mood */
export declare function moodPlan(strength: number): {
    face: 0 | 1;
    hint: number;
};
/** the pose that hints at each common mood, at full hint: brows (−1..1), lids (added to the opening), the head (degrees)
 *  and, for shy, the eyes aside. A mood not listed has no hint: below MOOD_FULL it shows nothing */
export declare const MOOD_HINTS: Record<string, Partial<Params>>;
/** the hint as it shows: it follows its target over about 0.2 s, and one mood's hint fades as the next one's comes */
export declare class MoodHint {
    private shown;
    private want;
    private out;
    set(id: string | null, hint: number): void;
    update(dt: number): Partial<Params>;
}
