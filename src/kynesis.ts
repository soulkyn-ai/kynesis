// Kynesis, all of it in one import: the character player, its voice, the room, the stage that puts them together,
// and the control layer for language models. Each part is also its own entry (kynesis/stage, kynesis/room,
// kynesis/control, kynesis/voice) for a page that wants only one.
export * from './index'
export { createSpeech, startLipSync, type LipSync, type LipSyncOptions, type Speech } from './voice'
export { createRoom, roomTint, type Room, type RoomLight, type RoomScene } from './room'
export { createStage, STAGE_ACTIONS, beatTime, zoneAt, type Stage, type StageAction, type StageOptions, type TouchResult } from './stage'
export type { AudioTable, Beat, Clip, Persona, Zone, ZoneAnchors, ZoneName } from './persona'
export { LOOKS, fromToolCall, parseTags, perform, runBeats, systemPrompt, toolSchema, type ControlStage, type Parsed } from './control'
