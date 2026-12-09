/** what a package may hold before anything is decoded; model.json and keyforms.json as format.ts says */
export declare const ZIP_LIMITS: {
    entries: number;
    bytes: number;
    modelJson: number;
    keyforms: number;
};
/** whether these bytes begin a ZIP (a local file header, or the end record of an empty one) */
export declare function isZip(b: Blob): Promise<boolean>;
/** A path that would leave its package: absolute, on a drive, or with a `.` or `..` segment (`/` as the separator). Unzip
 *  refuses a package holding one, and so does modelFiles(), which also refuses names a file cannot safely have when a
 *  tool writes it out (control characters, `:`) */
export declare const leavesPackage: (path: string) => boolean;
/** the package's files by path (no folders, no __MACOSX / ._ / .DS_Store litter). Throws on what it cannot or must
 *  not read; a deflated keyforms.json the browser cannot inflate is left out (the character plays on the rig alone) */
export declare function unzip(zip: Blob, signal?: AbortSignal): Promise<Map<string, Blob>>;
