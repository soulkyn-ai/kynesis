/** the shared building blocks any part may carry (FORMAT.md Appendix E.4): cuts across an axis, lines that keep still,
 *  a grid of how much each place may move, layer groups left where they are, and the fields the part needs a reader to
 *  know (a reader that does not know one skips the part) */
export interface SharedDef {
    cuts?: {
        axis: 'x' | 'y';
        from: number;
        to: number;
    }[];
    pins?: {
        line: [number, number][];
        near: number;
        far: number;
    }[];
    mask?: {
        origin: [number, number];
        step: number;
        size: [number, number];
        data: string;
    };
    avoid?: string[];
    needs?: string[];
}
/** an upright animal ear as model.json gives it (FORMAT.md, Appendix E). Model px; a missing field takes EAR's default */
export interface EarDef extends SharedDef {
    kind: 'ear';
    id: string;
    /** root first (where the ear meets the head), then toward the tip: the field is 0 at the root and rises to 1 along it */
    spine: [number, number][];
    /** half the band's width across the spine, at the root and at the tip (linear between): all of the ear inside it */
    width: [number, number];
    /** the soft edge past the width, a share of width[0] */
    feather?: number;
    /** the share of the spine over which the weight rises to 1: less turns the upper ear stiffly and bends only its base */
    bend?: number;
    /** the spring: its frequency (Hz) and damping ratio */
    hz?: number;
    damp?: number;
    /** how far the root's acceleration throws it (1: a free pendulum of the ear's length) */
    drive?: number;
    /** the most it turns either way (degrees) */
    max_angle?: number;
    /** 0..1: how much it keeps hanging as the head rolls */
    hang?: number;
    /** a twitch's peak (degrees, outward); 0: it never twitches */
    twitch?: number;
    /** seconds between twitches, drawn evenly from this range */
    twitch_every?: [number, number];
}
/** a cheek (FORMAT.md, Appendix E.2): a soft ellipse a pointer presses and pulls */
export interface CheekDef extends SharedDef {
    kind: 'cheek';
    id: string;
    center: [number, number];
    radius: [number, number];
    /** the share of the radii at full weight */
    core?: number;
    /** the spring it comes back on, let go */
    hz?: number;
    damp?: number;
    /** how far a drag pulls it (model px, a soft limit; CHEEK_REACH x radius[0] when missing) */
    reach?: number;
    /** the share of `reach` it may be pushed toward the face's middle */
    inward?: number;
    /** a press: the dent's depth, and how far the whole is pushed in (a share of reach) */
    press?: number;
    squish?: number;
}
/** a soft mass (FORMAT.md, Appendix E.3): one or two lobes, each moving whole as the body moves, the give in a band round
 *  them */
export interface MassDef extends SharedDef {
    kind: 'mass';
    id: string;
    lobes: {
        center: [number, number];
        radius: [number, number];
    }[];
    /** the band past a lobe, up, to the sides and down, in its radii */
    band?: [number, number, number];
    hz?: number;
    damp?: number;
    /** the second lobe's spring: its frequency, a share of the first's, and its travel shown */
    pair?: {
        hz?: number;
        gain?: number;
    };
    /** how much more the lower part of a lobe travels than its top */
    swing?: number;
    /** how much it narrows as it drops and widens as it lifts */
    squash?: number;
    /** how far the body's acceleration throws it, the share of that sideways, and how far it trails the body (s) */
    drive?: number;
    side?: number;
    lag?: number;
    /** the head's turn, nod and roll as the body's motion at the mass (model px per degree) */
    head?: [number, number, number];
    /** how far it rises at a full breath (model px), and a push down as the mouth opens (model px per opening per second) */
    breath?: number;
    talk?: number;
    /** the most it moves (model px, a soft limit) */
    max: number;
}
/** an entry of rig.parts as a writer gives it: a kind this player knows, or any other (skipped) */
export type PartDef = EarDef | CheekDef | MassDef | {
    kind: string;
    id: string;
    [field: string]: unknown;
};
/** the shared building blocks as the player plays them */
export interface Shared {
    cuts: {
        axis: 'x' | 'y';
        from: number;
        to: number;
    }[];
    pins: {
        line: [number, number][];
        near: number;
        far: number;
    }[];
    /** the grid's first point, its step (model px), its size in points, a value 0-255 a point, row by row */
    mask: {
        x0: number;
        y0: number;
        step: number;
        w: number;
        h: number;
        data: Uint8Array;
    } | null;
    avoid: string[];
}
/** an ear as the player plays it: every field there and in range */
export type Ear = Required<Omit<EarDef, keyof SharedDef>> & Shared;
export type Cheek = Required<Omit<CheekDef, keyof SharedDef>> & Shared;
export type Mass = Required<Omit<MassDef, keyof SharedDef | 'pair'>> & {
    pair: {
        hz: number;
        gain: number;
    };
} & Shared;
/** a part as the player plays it */
export type Part = Ear | Cheek | Mass;
/** each ear field's default and range (FORMAT.md Appendix E): the values the ears were tuned to */
export declare const EAR: {
    readonly feather: readonly [0.35, 0, 2];
    readonly bend: readonly [1, 0.05, 1];
    readonly hz: readonly [5, 0.5, 20];
    readonly damp: readonly [0.5, 0, 2];
    readonly drive: readonly [4, 0, 20];
    readonly max_angle: readonly [12, 0, 45];
    readonly hang: readonly [0, 0, 1];
    readonly twitch: readonly [7, 0, 30];
};
export declare const EAR_EVERY: readonly [number, number];
/** twitch_every's range (s) */
export declare const EVERY_RANGE: readonly [number, number];
/** a cheek's: as the pinching was tuned */
export declare const CHEEK: {
    readonly core: readonly [0.4, 0.05, 0.95];
    readonly hz: readonly [5, 0.5, 20];
    readonly damp: readonly [0.3, 0.05, 2];
    readonly inward: readonly [0.4, 0, 1];
    readonly press: readonly [0.45, 0, 1];
    readonly squish: readonly [0.5, 0, 1];
};
/** a cheek's reach when the model gives none, a share of its radius across */
export declare const CHEEK_REACH = 0.16;
/** a mass's (the head, the breath and the talk have ranges by the canvas: MASS_SCALED) */
export declare const MASS: {
    readonly hz: readonly [2, 0.5, 6];
    readonly damp: readonly [0.3, 0.05, 1.5];
    readonly swing: readonly [0.12, 0, 0.5];
    readonly squash: readonly [0.15, 0, 0.5];
    readonly drive: readonly [0.5, 0, 3];
    readonly side: readonly [1, 0, 1.5];
    readonly lag: readonly [0.05, 0, 0.3];
};
/** the band past a lobe, and its range */
export declare const MASS_BAND: readonly [number, number, number], BAND_RANGE: readonly [number, number];
/** the second lobe's spring, and its ranges */
export declare const MASS_PAIR: {
    readonly hz: readonly [0.92, 0.7, 1];
    readonly gain: readonly [0.9, 0.5, 1];
};
/** the head (px a degree), the breath (px) and the talk (px per opening per second): 0 when missing, at most this share of
 *  the canvas's longer side (a size the motion never comes near, on any canvas) */
export declare const MASS_SCALED: {
    readonly head: number;
    readonly breath: number;
    readonly talk: number;
};
/** the kinds this player plays */
export declare const PART_KINDS: readonly string[];
/** tuning.parts above this counts as this: the parts' motion at twice its own is as far as a picture bends cleanly */
export declare const PARTS_GAIN_MAX = 2;
/** tuning.parts as the player reads it: 0 (off) to PARTS_GAIN_MAX, anything not a number from 0 up the default 1 */
export declare function partsGain(v: unknown): number;
/** The soft parts of a model this player plays: its rig.parts read as untrusted input. Never throws: an entry of a kind
 *  this player does not know, or that needs a field it does not know, is skipped; one that is not valid (FORMAT.md
 *  Appendix E) is dropped and said so through `warn`; a list that is no list, or longer than LIMITS.parts, is not read
 *  at all. A field missing or null takes its default (null: a build's None, as everywhere in the model); a number out of
 *  its range is brought into it, a length past the canvas's longer side to that side. Ids are unique across the kinds.
 *  At most LIMITS.ears ears, LIMITS.cheeks cheeks and LIMITS.masses masses, and LIMITS.maskBytes of masks in all */
export declare function readParts(model: {
    canvas: [number, number];
    rig?: {
        parts?: unknown;
    };
}, warn?: (why: string) => void): Part[];
/** Kynesis: the most a body's acceleration throws a mass, as a share of its reach held steadily (stepShift) */
export declare const THROW_REACH = 0.6;
/** What a cheek held shows (Puppet.touchReaction): `expression` at `weight`, from the press until `tap` s after the
 *  pointer lets go. By gesture, others: presses that each come within `gap` s of the last one letting go are a run, and
 *  from its `poke.from`-th press poke's expression shows, from its `many.from`-th many's (over poke's); a press held
 *  `hold.after` s turns to hold's, which stays after it lets go. An expression is an id of the model's ('shy' also finds
 *  a model's own expression labelled as the standard shy one); '' or one the model does not have: none by it (for poke,
 *  many and hold: as if not given). With `expressions`, each run shows one of them, drawn at its first press, in place
 *  of `expression` */
export interface TouchReaction {
    expression: string;
    weight: number;
    tap: number;
    /** each run of presses draws one of these at random at its first press, never the one the run before showed while
     *  there is another, and shows it in place of `expression` (poke, many and hold still show over it). Ids the model
     *  does not have are left out; none left (or none given): `expression`. Drawn from partsSeed's numbers when it is set.
     *  A change counts from the next run: the run going on keeps the one it drew. The first 64 are read */
    expressions?: readonly string[];
    /** from the run's `from`-th press (default 3) */
    poke?: {
        expression: string;
        from?: number;
    };
    /** from the run's `from`-th press (default 6), over poke */
    many?: {
        expression: string;
        from?: number;
    };
    /** once a press is held `after` s (default 0.8): once a press, and it stays after letting go */
    hold?: {
        expression: string;
        after?: number;
    };
    /** a press within this many seconds of the last one letting go goes on its run (default 2) */
    gap?: number;
}
