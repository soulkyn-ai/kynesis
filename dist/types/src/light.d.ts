/** the most the lamp adds to a colour (0.3: a clear side light that does not burn skin) and the most the far side loses */
export declare const LIGHT_MAX = 0.3, SHADE_MAX = 0.14;
/** how much the lamp adds at a point, 0..LIGHT_MAX: `d` the distance from the lamp in canvas widths, `strength` 0..1.
 *  The same curve the shader draws */
export declare function lightGain(d: number, strength: number): number;
/** how much the far side loses, 0..SHADE_MAX */
export declare function lightShade(d: number, strength: number): number;
/** a room's lamp strength (its slider, 0..4) as the character takes it, 0..1: a soft knee, so a slider at 4 does not burn */
export declare const lampStrength: (roomStrength: number) => number;
export interface CharacterLight {
    /** draws the light over what the canvas holds now. x, y: the lamp, shares of the canvas from its top left;
     *  color: r, g, b 0..1; strength 0..1 (0 draws nothing) */
    draw(lamp: {
        x: number;
        y: number;
        color: [number, number, number];
        strength: number;
    }): void;
    dispose(): void;
}
export declare function createCharacterLight(gl: WebGL2RenderingContext): CharacterLight;
