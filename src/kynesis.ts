// Kynesis, all of it in one import: the character player, its voice, the room, the stage that puts them together,
// and the control layer for language models. Each part is also its own entry (kynesis/stage, kynesis/room,
// kynesis/control, kynesis/voice) for a page that wants only one.
export * from './index'
export { createSpeech, startLipSync, type LipSync, type LipSyncOptions, type Speech } from './voice'
export {
  textToVisemes, wordVisemes, shapeParams, soundShape, timedShapes, englishNumber, ENGLISH, MOUTH_SHAPES, SHAPE_PARAMS, LipPlan, StreamBeats,
  type LipSyncMode, type SpeechOptions, type SpeechWords, type HeardWords, type MouthShape, type MouthTarget, type VisemeWord, type VisemeLanguage,
  type Timings, type WordTiming, type VisemeTiming, type CharacterTiming, type TimedShape, type StreamOptions, type StreamSource, type StreamChunk,
  type StreamFormat, type StreamPath, type VoiceStream,
} from './voice'
export { createRoom, roomTint, type Room, type RoomLight, type RoomScene } from './room'
export { createStage, STAGE_ACTIONS, beatTime, zoneAt, type Stage, type StageAction, type StageOptions, type TouchResult } from './stage'
export type { StageStreamOptions } from './stage'
export type { AudioTable, Beat, Clip, Persona, Zone, ZoneAnchors, ZoneName } from './persona'
export { Life, LIFE_STYLES, type LifeStyle, type LifeStyleName } from './runtime/life'
export { createCharacterLight, lightGain, type CharacterLight } from './light'
export { MOOD_FULL, MOOD_HINTS, moodPlan } from './mood'
export { LOOKS, fromToolCall, parseTags, perform, runBeats, systemPrompt, toolSchema, type ControlStage, type Parsed } from './control'
