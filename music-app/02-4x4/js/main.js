/**
 * Main: state, play/edit, loop scheduling, modals.
 */

import { createInitialState } from './state.js';
import { parseMelody } from './parser.js';
import { playMelody, setMasterVolume, getAudioTime, stopAllVoices } from './audio.js';
import { stepDurationSec } from './loopScheduler.js';
import {
  renderGrid,
  syncTopBar,
  buildAllMelodiesText,
  parseAllMelodiesText,
} from './ui.js';

// --- State ---
let state = createInitialState();
let isPlayMode = true;
/** @type {Set<number>} buttons waiting for loop head (blink red) */
const loopWaitButtons = new Set();
/** @type {Set<number>} buttons currently looping (replaying at each loop head) */
const loopPlayingButtons = new Set();
/** @type {Map<number, number>} last loop-head serial each button was played in */
const lastPlayedLoopHeadSerial = new Map();
/** @type {number} monotonically increasing loop-head counter */
let loopHeadSerial = 0;
/** @type {number} current beat position inside loop [0, loopBeats) */
let loopBeatPosition = 0;
/** @type {number} last audio time used for beat-accumulator updates */
let lastLoopCheckAudioTime = getAudioTime();

// --- DOM ---
const playEditToggle = document.getElementById('play-edit-toggle');
const bpmInput = document.getElementById('bpm');
const loopBeatsInput = document.getElementById('loop-beats');
const volumeInput = document.getElementById('volume');
const showAllBtn = document.getElementById('show-all-btn');
const buttonGrid = document.getElementById('button-grid');
const editorModal = document.getElementById('editor-modal');
const editorMode = document.getElementById('editor-mode');
const editorMelody = document.getElementById('editor-melody');
const editorWarnings = document.getElementById('editor-warnings');
const editorSave = document.getElementById('editor-save');
const editorCancel = document.getElementById('editor-cancel');
const allModal = document.getElementById('all-modal');
const allTextarea = document.getElementById('all-textarea');
const allErrors = document.getElementById('all-errors');
const allApply = document.getElementById('all-apply');
const allClose = document.getElementById('all-close');
const beatCountEl = document.getElementById('beat-count');
const appEl = document.querySelector('.app');
const clearBtn = document.getElementById('clear-btn');

let editingButtonIndex = -1;

// --- Apply parsed melody to a button state ---
function applyParseToButton(button, melody) {
  const { tokens, warnings } = parseMelody(melody);
  button.melody = melody;
  button.parsedTokens = tokens;
  button.warnings = warnings;
}

// Parse initial default melodies so they are ready to play and visible in indicators.
state.buttons.forEach((btn) => {
  if (btn.melody) {
    applyParseToButton(btn, btn.melody);
  }
});

// --- Read global settings from inputs (and clamp) ---
function readGlobals() {
  state.bpm = Math.max(20, Math.min(400, parseInt(bpmInput.value, 10) || 120));
  state.loopBeats = Math.max(1, Math.min(64, parseInt(loopBeatsInput.value, 10) || 8));
  state.masterVolume = Math.max(0, Math.min(100, parseInt(volumeInput.value, 10) || 50));
  bpmInput.value = String(state.bpm);
  loopBeatsInput.value = String(state.loopBeats);
  volumeInput.value = String(state.masterVolume);
  setMasterVolume(state.masterVolume);
}

// --- Render ---
function render() {
  syncTopBar(state, bpmInput, loopBeatsInput, volumeInput, playEditToggle, isPlayMode);
  if (appEl) {
    appEl.classList.toggle('edit-mode', !isPlayMode);
  }
  renderGrid(
    buttonGrid,
    state.buttons,
    isPlayMode,
    Array.from(loopWaitButtons),
    onGridButtonClick,
    stepDurationSec(state.bpm),
    loopPlayingButtons
  );
}

function playLoopButtonsAtHead(headSerial, headAudioTime) {
  const startTime = Math.max(getAudioTime(), headAudioTime);
  const stepDur = stepDurationSec(state.bpm);
  loopPlayingButtons.forEach((index) => {
    if (lastPlayedLoopHeadSerial.get(index) === headSerial) return;
    const btn = state.buttons[index];
    if (!btn || btn.parsedTokens.length === 0) return;
    playMelody(btn.parsedTokens, stepDur, startTime);
    lastPlayedLoopHeadSerial.set(index, headSerial);
  });
}

function processLoopHeads() {
  const now = getAudioTime();
  const dt = now - lastLoopCheckAudioTime;
  if (!Number.isFinite(dt) || dt <= 0) {
    lastLoopCheckAudioTime = now;
    return;
  }

  const beatDur = 60 / Math.max(20, Math.min(400, state.bpm));
  const loopBeats = Math.max(1, Math.min(64, state.loopBeats));
  const beatsAdvanced = dt / beatDur;
  const prevPos = loopBeatPosition;
  const totalPos = prevPos + beatsAdvanced;
  const crossings = Math.floor(totalPos / loopBeats);

  if (crossings > 0) {
    for (let c = 1; c <= crossings; c += 1) {
      loopHeadSerial += 1;
      if (loopWaitButtons.size > 0) {
        loopWaitButtons.forEach((index) => loopPlayingButtons.add(index));
        loopWaitButtons.clear();
      }
      const beatsToHead = c * loopBeats - prevPos;
      const headAudioTime = lastLoopCheckAudioTime + beatsToHead * beatDur;
      playLoopButtonsAtHead(loopHeadSerial, headAudioTime);
    }
    loopBeatPosition = totalPos - crossings * loopBeats;
    render();
  } else {
    loopBeatPosition = totalPos;
  }
  lastLoopCheckAudioTime = now;
}

function onGridButtonClick(index) {
  readGlobals();
  if (isPlayMode) {
    const btn = state.buttons[index];
    if (btn.parsedTokens.length === 0) return;
    const stepDur = stepDurationSec(state.bpm);
    const now = getAudioTime();

    if (btn.mode === 'shot') {
      playMelody(btn.parsedTokens, stepDur, now);
      return;
    }

    // Loop mode: toggle. If already playing, stop. If waiting, cancel. Otherwise start (wait then repeat).
    if (loopPlayingButtons.has(index)) {
      loopPlayingButtons.delete(index);
      lastPlayedLoopHeadSerial.delete(index);
      render();
      return;
    }
    if (loopWaitButtons.has(index)) {
      loopWaitButtons.delete(index);
      render();
      return;
    }
    const loopBeats = Math.max(1, Math.min(64, state.loopBeats));
    const beatPos = ((loopBeatPosition % loopBeats) + loopBeats) % loopBeats;
    const isAtHead = beatPos < 0.02 || loopBeats - beatPos < 0.02;
    if (isAtHead) {
      loopPlayingButtons.add(index);
      playMelody(btn.parsedTokens, stepDur, now);
      lastPlayedLoopHeadSerial.set(index, loopHeadSerial);
      render();
      return;
    }
    loopWaitButtons.add(index);
    render();
  } else {
    editingButtonIndex = index;
    const btn = state.buttons[index];
    editorMode.value = btn.mode;
    editorMelody.value = btn.melody;
    editorWarnings.textContent = btn.warnings.length ? btn.warnings.join('; ') : '';
    editorModal.setAttribute('aria-hidden', 'false');
  }
}

// --- Editor modal ---
editorSave.addEventListener('click', () => {
  if (editingButtonIndex < 0) return;
  const melody = editorMelody.value;
  const btn = state.buttons[editingButtonIndex];
  btn.mode = editorMode.value === 'loop' ? 'loop' : 'shot';
  applyParseToButton(btn, melody);
  editorWarnings.textContent = btn.warnings.length ? btn.warnings.join('; ') : '';
  editorModal.setAttribute('aria-hidden', 'true');
  editingButtonIndex = -1;
  render();
});

editorCancel.addEventListener('click', () => {
  editorModal.setAttribute('aria-hidden', 'true');
  editingButtonIndex = -1;
});

editorModal.addEventListener('click', (e) => {
  if (e.target === editorModal) {
    editorModal.setAttribute('aria-hidden', 'true');
    editingButtonIndex = -1;
  }
});

// --- Show All modal ---
showAllBtn.addEventListener('click', () => {
  readGlobals();
  allTextarea.value = buildAllMelodiesText(state);
  allErrors.textContent = '';
  allModal.setAttribute('aria-hidden', 'false');
});

allApply.addEventListener('click', () => {
  const text = allTextarea.value;
  const parsed = parseAllMelodiesText(text);
  if (parsed.bpm != null) state.bpm = parsed.bpm;
  if (parsed.loopBeats != null) state.loopBeats = parsed.loopBeats;
  if (parsed.volume != null) {
    state.masterVolume = parsed.volume;
    setMasterVolume(parsed.volume);
  }
  if (parsed.buttons) {
    parsed.buttons.forEach(({ index, mode, melody }) => {
      const btn = state.buttons[index];
      btn.mode = mode;
      applyParseToButton(btn, melody);
    });
  }
  bpmInput.value = String(state.bpm);
  loopBeatsInput.value = String(state.loopBeats);
  volumeInput.value = String(state.masterVolume);
  allErrors.textContent = parsed.errors.length ? parsed.errors.join('\n') : '';
  loopBeatPosition = loopBeatPosition % Math.max(1, Math.min(64, state.loopBeats));
  lastLoopCheckAudioTime = getAudioTime();
  render();
});

allClose.addEventListener('click', () => {
  allModal.setAttribute('aria-hidden', 'true');
});

allModal.addEventListener('click', (e) => {
  if (e.target === allModal) allModal.setAttribute('aria-hidden', 'true');
});

// --- Clear button: stop all audio and loop states ---
if (clearBtn) {
  clearBtn.addEventListener('click', () => {
    // Stop all audio voices
    stopAllVoices();
    // Clear loop-related states
    loopPlayingButtons.clear();
    lastPlayedLoopHeadSerial.clear();
    loopWaitButtons.clear();
    loopHeadSerial = 0;
    loopBeatPosition = 0;
    lastLoopCheckAudioTime = getAudioTime();
    // Re-render grid (no buttons visually active)
    render();
  });
}

// --- Play/Edit toggle ---
playEditToggle.addEventListener('click', () => {
  isPlayMode = !isPlayMode;
  render();
});

// --- Top bar inputs: sync state on change ---
const onTempoChange = () => {
  readGlobals();
  loopBeatPosition = loopBeatPosition % Math.max(1, Math.min(64, state.loopBeats));
  lastLoopCheckAudioTime = getAudioTime();
  render();
};
bpmInput.addEventListener('input', onTempoChange);
bpmInput.addEventListener('change', onTempoChange);
loopBeatsInput.addEventListener('input', onTempoChange);
loopBeatsInput.addEventListener('change', onTempoChange);
volumeInput.addEventListener('input', () => {
  const v = Math.max(0, Math.min(100, parseInt(volumeInput.value, 10) || 50));
  volumeInput.value = String(v);
  state.masterVolume = v;
  setMasterVolume(v);
});

// --- Init ---
setMasterVolume(state.masterVolume);
render();

function updateBeatDisplay() {
  const loopBeats = Math.max(1, Math.min(64, state.loopBeats));
  const beat1Based = Math.min(Math.floor(loopBeatPosition) + 1, loopBeats);
  beatCountEl.textContent = `Beat ${beat1Based} / ${loopBeats}`;
}
let beatAnimationId = 0;
function tickBeat() {
  processLoopHeads();
  updateBeatDisplay();
  beatAnimationId = requestAnimationFrame(tickBeat);
}
tickBeat();
