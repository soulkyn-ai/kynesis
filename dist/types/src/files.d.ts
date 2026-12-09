import type { LoadOptions } from './base.js';
import type { ModelSource } from './index.js';
/** The package's own model.json among its files' paths: the shallowest, the shortest path that is `model.json` or ends
 *  in `/model.json` (the first of those as long, in the order given). What load() plays; undefined when there is none.
 *  For a tool that reads a package's files before handing them to the player */
export declare function packageModelJson(paths: Iterable<string>): string | undefined;
/** Original model files for a portable project. Keeps the manifest, metadata and watermark unchanged.
 * A remote folder includes all declared textures and optional files; a failed fetch rejects the export. */
export declare function modelFiles(source: ModelSource, options?: Pick<LoadOptions, 'signal' | 'onProgress'>): Promise<Map<string, Blob>>;
