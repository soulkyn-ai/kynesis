/** what set() takes, and what `settings` holds */
export interface RoomLight {
    /** the picture's own lamps, 0..1.5 (1 = as painted) */
    own: number;
    /** the room without its lamps, 0..1.5 */
    amb: number;
    /** the moving light's strength, 0..4 (0 = off) */
    str: number;
    /** its distance into the picture, metres */
    dist: number;
    /** how dark its shadows are, 0..1 */
    sh: number;
    /** how much the picture shifts with the pointer and the sway, 0..1 */
    par: number;
    /** 0 relit, 1 the picture, 2 lights out, 3 depth, 4 normals, 5 own light only */
    mode: number;
    /** the own lamps flicker (candles) */
    flicker: boolean;
    /** a slow camera sway */
    sway: boolean;
    /** where the moving light is, -0.5..0.5 from the middle, y up */
    px: number;
    py: number;
    /** the moving light's colour, '#rrggbb' */
    col: string;
}
/** a room's scene.json */
export interface RoomScene {
    size: [number, number];
    files: {
        color: string;
        depth: string;
        normals: string;
        unlit?: string;
    };
    [key: string]: unknown;
}
export interface Room {
    /** the settings as they are (read them; change them with set()) */
    readonly settings: Readonly<RoomLight>;
    /** loads a room folder (a URL ending in "/"); the room showing stays until the new one has all arrived. Resolves
     *  false when another load() overtook this one */
    load(base: string): Promise<boolean>;
    /** changes some settings; unknown keys and values of the wrong type are ignored */
    set(changes: Partial<RoomLight>): void;
    /** the light the room gives something standing in it, for tinting a character: r, g, b 0..1 (1, 1, 1 before a room
     *  is loaded). Follows `own` and `amb` */
    light(): [number, number, number];
    /** a soft shadow on the floor: centre x, y and half width as shares of the canvas (y down), strength 0..1; null removes it */
    feet(at: {
        x: number;
        y: number;
        width: number;
        strength?: number;
    } | null): void;
    /** draws one frame now (the room draws by itself while it sways or flickers, and after each set()) */
    draw(seconds?: number): void;
    /** stops drawing and frees the GPU objects */
    dispose(): void;
}
/** the pure part of light(): what a room whose lamps give `ownShare` of its brightness shows of each colour */
export declare function roomTint(unlit: [number, number, number], own: [number, number, number], amb: number, ownGain: number): [number, number, number];
/** A room on a canvas. Throws where WebGL2 is missing. */
export declare function createRoom(canvas: HTMLCanvasElement): Room;
