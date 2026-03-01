/**
 * UI: grid render, indicator dots, top bar sync, modals.
 */

import { parseMelody } from './parser.js';

const STEP_BEATS = 0.5;
const MAX_INDICATOR_STEPS = 16;

/**
 * Compute which of the first 16 "positions" (4x4) get a filled dot for NOTE.
 * REST and SLUR advance position but don't draw.
 * @param {import('./parser.js').Token[]} tokens
 * @returns {boolean[]} length 16, true = filled dot
 */
export function indicatorDots(tokens) {
  const dots = Array(MAX_INDICATOR_STEPS).fill(false);
  let pos = 0;
  for (const t of tokens) {
    if (pos >= MAX_INDICATOR_STEPS) break;
    if (t.type === 'note') {
      dots[pos] = true;
      pos += 1;
    } else if (t.type === 'rest' || t.type === 'slur') {
      pos += 1;
    }
  }
  return dots;
}

/**
 * @param {HTMLElement} gridEl
 * @param {import('./state.js').ButtonState[]} buttons
 * @param {boolean} isPlayMode
 * @param {number[]} loopWaitButtonIndexes indexes of buttons currently in loop-wait (blink red)
 * @param {(index: number) => void} onButtonClick
 * @param {number} [stepDurationSecForBlink] optional step duration in sec for blink animation (0.5 beat)
 * @param {Set<number>} [loopPlayingIndexes] indexes of buttons currently repeating in loop mode
 */
export function renderGrid(gridEl, buttons, isPlayMode, loopWaitButtonIndexes, onButtonClick, stepDurationSecForBlink, loopPlayingIndexes) {
  gridEl.innerHTML = '';
  const loopWaitSet = new Set(loopWaitButtonIndexes);
  const loopPlayingSet = new Set(loopPlayingIndexes || []);
  for (let i = 0; i < 16; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'grid-btn';
    btn.dataset.index = String(i);
    btn.setAttribute('aria-label', `Button ${i}`);
    if (loopWaitSet.has(i)) {
      btn.classList.add('loop-wait');
      if (typeof stepDurationSecForBlink === 'number') {
        btn.style.animationDuration = stepDurationSecForBlink + 's';
      }
    }
    if (loopPlayingSet.has(i)) {
      btn.classList.add('loop-playing');
    }

    // Indicator dots: reflect current melody for this button (NOTE = filled, REST/SLUR = advance)
    const dots = indicatorDots(buttons[i].parsedTokens);
    const dotsEl = document.createElement('div');
    dotsEl.className = 'indicator-dots';
    dotsEl.setAttribute('aria-hidden', 'true');
    dots.forEach(filled => {
      const dot = document.createElement('span');
      dot.className = 'dot';
      if (filled) dot.classList.add('filled');
      dotsEl.appendChild(dot);
    });
    btn.appendChild(dotsEl);

    btn.addEventListener('click', () => onButtonClick(i));
    gridEl.appendChild(btn);
  }
}

/**
 * Sync top bar inputs from state.
 * @param {{ bpm: number, loopBeats: number, masterVolume: number }} state
 * @param {HTMLInputElement} bpmEl
 * @param {HTMLInputElement} loopBeatsEl
 * @param {HTMLInputElement} volumeEl
 * @param {HTMLButtonElement} toggleEl
 * @param {boolean} isPlayMode
 */
export function syncTopBar(state, bpmEl, loopBeatsEl, volumeEl, toggleEl, isPlayMode) {
  bpmEl.value = String(state.bpm);
  loopBeatsEl.value = String(state.loopBeats);
  volumeEl.value = String(state.masterVolume);
  // Toggle shows the mode you will switch to when clicked.
  toggleEl.textContent = isPlayMode ? 'Edit' : 'Play';
  toggleEl.setAttribute('aria-pressed', String(!isPlayMode));
}

/**
 * Build "Show All" text from state.
 * @param {import('./state.js').AppState} state
 * @returns {string}
 */
export function buildAllMelodiesText(state) {
  const lines = [
    `BPM=${state.bpm}`,
    `LOOP_BEATS=${state.loopBeats}`,
    `VOLUME=${state.masterVolume}`,
  ];
  state.buttons.forEach((b, i) => {
    lines.push(`BTN${String(i).padStart(2, '0')}=${b.mode}:${b.melody}`);
  });
  return lines.join('\n');
}

/**
 * Parse "Show All" text and return updates + errors.
 * Unspecified BTN lines => clear (shot, "").
 * @param {string} text
 * @returns {{ bpm?: number, loopBeats?: number, volume?: number, buttons?: { index: number, mode: 'shot'|'loop', melody: string }[], errors: string[] }}
 */
export function parseAllMelodiesText(text) {
  const result = { errors: [] };
  const buttons = Array(16).fill(null).map(() => ({ mode: 'shot', melody: '' }));

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) {
      result.errors.push(`Line ${i + 1}: missing "="`);
      continue;
    }
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();

    if (key === 'BPM') {
      const n = parseInt(value, 10);
      if (Number.isNaN(n)) result.errors.push(`Line ${i + 1}: invalid BPM`);
      else result.bpm = Math.max(20, Math.min(400, n));
    } else if (key === 'LOOP_BEATS') {
      const n = parseInt(value, 10);
      if (Number.isNaN(n)) result.errors.push(`Line ${i + 1}: invalid LOOP_BEATS`);
      else result.loopBeats = Math.max(1, Math.min(64, n));
    } else if (key === 'VOLUME') {
      const n = parseInt(value, 10);
      if (Number.isNaN(n)) result.errors.push(`Line ${i + 1}: invalid VOLUME`);
      else result.volume = Math.max(0, Math.min(100, n));
    } else if (/^BTN\d{2}$/.test(key)) {
      const idx = parseInt(key.slice(3), 10);
      if (idx < 0 || idx > 15) {
        result.errors.push(`Line ${i + 1}: invalid button index`);
        continue;
      }
      const colon = value.indexOf(':');
      if (colon === -1) {
        result.errors.push(`Line ${i + 1}: expected mode:melody`);
        continue;
      }
      const mode = value.slice(0, colon).trim().toLowerCase();
      const melody = value.slice(colon + 1);
      if (mode !== 'shot' && mode !== 'loop') {
        result.errors.push(`Line ${i + 1}: mode must be shot or loop`);
        continue;
      }
      buttons[idx] = { mode, melody };
    }
  }

  result.buttons = buttons.map((b, idx) => ({ index: idx, mode: b.mode, melody: b.melody }));
  return result;
}
