/**
 * App state: global settings + 16 button configs.
 */

const STEP_UNIT_BEATS = 0.5;
const DEFAULT_BPM = 120;
const DEFAULT_LOOP_BEATS = 8;
const DEFAULT_VOLUME = 50;

/**
 * @typedef {'shot'|'loop'} ButtonMode
 * @typedef {{ mode: ButtonMode, melody: string, parsedTokens: import('./parser.js').Token[], warnings: string[] }} ButtonState
 * @typedef {{ bpm: number, loopBeats: number, stepUnitBeats: number, masterVolume: number, buttons: ButtonState[] }} AppState
 */

/** @type {{ mode: ButtonMode, melody: string }[] } */
const DEFAULT_BUTTON_PRESETS = [
  { mode: 'loop', melody: 'D4.E4.G4.A4.D4.E4G4.A4.A4' },                             // BTN00
  { mode: 'loop', melody: 'A3A3A3A3G3G3G3G3F#3F#3F#3F#3F3F3F3F3' },                   // BTN01
  { mode: 'loop', melody: '..A5...A5...E5C6B5A5E5C5' },                               // BTN02
  { mode: 'shot', melody: '' },                                                       // BTN03
  { mode: 'shot', melody: '' },                                                       // BTN04
  { mode: 'shot', melody: '' },                                                       // BTN05
  { mode: 'shot', melody: '' },                                                       // BTN06
  { mode: 'shot', melody: '' },                                                       // BTN07
  { mode: 'shot', melody: '' },                                                       // BTN08
  { mode: 'shot', melody: '' },                                                       // BTN09
  { mode: 'shot', melody: '' },                                                       // BTN10
  { mode: 'shot', melody: '' },                                                       // BTN11
  { mode: 'shot', melody: '' },                                                       // BTN12
  { mode: 'shot', melody: '' },                                                       // BTN13
  { mode: 'shot', melody: '' },                                                       // BTN14
  { mode: 'shot', melody: '' },                                                       // BTN15
];

/**
 * @returns {ButtonState}
 */
function createButton(_, index) {
  const preset = DEFAULT_BUTTON_PRESETS[index] || { mode: 'shot', melody: '' };
  return {
    mode: preset.mode,
    melody: preset.melody,
    parsedTokens: [],
    warnings: [],
  };
}

/**
 * @returns {AppState}
 */
export function createInitialState() {
  return {
    bpm: DEFAULT_BPM,
    loopBeats: DEFAULT_LOOP_BEATS,
    stepUnitBeats: STEP_UNIT_BEATS,
    masterVolume: DEFAULT_VOLUME,
    buttons: Array.from({ length: 16 }, createButton),
  };
}

export { STEP_UNIT_BEATS, DEFAULT_BPM, DEFAULT_LOOP_BEATS, DEFAULT_VOLUME };
