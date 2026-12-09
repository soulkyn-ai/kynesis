export * from './index.js';
export { createSpeech, startLipSync, type LipSync, type LipSyncOptions, type Speech } from './voice.js';
export { createRoom, roomTint, type Room, type RoomLight, type RoomScene } from './room.js';
export { createStage, STAGE_ACTIONS, beatTime, zoneAt, type Stage, type StageAction, type StageOptions, type TouchResult } from './stage.js';
export type { AudioTable, Beat, Clip, Persona, Zone, ZoneAnchors, ZoneName } from './persona.js';
export { LOOKS, fromToolCall, parseTags, perform, runBeats, systemPrompt, toolSchema, type ControlStage, type Parsed } from './control.js';
