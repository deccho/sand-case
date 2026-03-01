/**
 * Audio engine: Web Audio API, sine oscillators, envelope, max 8 voices.
 * A4 = 440 Hz. Envelope: attack 5ms, release 30ms.
 */

const MAX_VOICES = 8;
const ATTACK_MS = 5;
const RELEASE_MS = 30;

/** @type {AudioContext|null} */
let ctx = null;

/** @type {GainNode|null} */
let masterGain = null;

/**
 * Single voice: oscillator + gain envelope.
 * @typedef {{ oscillator: OscillatorNode, gainNode: GainNode, startTime: number, endTime: number }} Voice
 */

/** @type {Voice[]} */
const activeVoices = [];

function getContext() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = ctx.createGain();
    masterGain.connect(ctx.destination);
  }
  return ctx;
}

/** Get current Web Audio time (for scheduling). */
export function getAudioTime() {
  return getContext().currentTime;
}

/**
 * Set master volume (0–100). Maps to gain 0..1 (or similar curve).
 * @param {number} percent 0–100
 */
export function setMasterVolume(percent) {
  const p = Math.max(0, Math.min(100, Number(percent)));
  if (!masterGain) getContext();
  masterGain.gain.setValueAtTime(p / 100, ctx.currentTime);
}

/**
 * Stop all currently active voices immediately.
 */
export function stopAllVoices() {
  const context = getContext();
  const now = context.currentTime;
  for (const v of activeVoices) {
    stopVoice(v, now);
  }
  activeVoices.length = 0;
}

/**
 * Remove voices that ended before a given time.
 * @param {number} atTime
 */
function pruneVoices(atTime) {
  for (let i = activeVoices.length - 1; i >= 0; i--) {
    if (activeVoices[i].endTime <= atTime) {
      activeVoices.splice(i, 1);
    }
  }
}

/**
 * Stop a voice at (or after) a given audio time.
 * @param {Voice} voice
 * @param {number} atTime
 */
function stopVoice(voice, atTime) {
  const context = getContext();
  const t = Math.max(context.currentTime, atTime);
  try {
    voice.gainNode.gain.cancelScheduledValues(t);
    voice.gainNode.gain.setValueAtTime(0, t);
  } catch (_) {}
  try {
    voice.oscillator.stop(t);
  } catch (_) {
    try { voice.oscillator.stop(); } catch (_) {}
  }
}

/**
 * Enforce max simultaneous voices at a given start time.
 * This caps overlapping voices (polyphony), not total scheduled notes.
 * @param {number} startTime
 */
function enforceVoiceLimitAt(startTime) {
  pruneVoices(startTime);
  if (activeVoices.length < MAX_VOICES) return;
  // Stop the oldest overlapping voice.
  activeVoices.sort((a, b) => a.startTime - b.startTime);
  const oldest = activeVoices.shift();
  if (oldest) stopVoice(oldest, startTime);
}

/**
 * Schedule one note: sine at freq, with attack/release envelope.
 * @param {number} freq
 * @param {number} startTime audio time
 * @param {number} durationSec
 */
function scheduleNote(freq, startTime, durationSec) {
  const context = getContext();
  enforceVoiceLimitAt(startTime);

  const osc = context.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  const gainNode = context.createGain();
  gainNode.gain.setValueAtTime(0, startTime);
  const attackEnd = startTime + ATTACK_MS / 1000;
  const releaseStart = startTime + Math.max(0, durationSec - RELEASE_MS / 1000);
  gainNode.gain.linearRampToValueAtTime(1, attackEnd);
  gainNode.gain.setValueAtTime(1, releaseStart);
  gainNode.gain.linearRampToValueAtTime(0, releaseStart + RELEASE_MS / 1000);

  osc.connect(gainNode);
  gainNode.connect(masterGain);
  osc.start(startTime);
  osc.stop(releaseStart + RELEASE_MS / 1000 + 0.01);

  const endTime = releaseStart + RELEASE_MS / 1000 + 0.01;
  activeVoices.push({ oscillator: osc, gainNode: gainNode, startTime, endTime });
  // Prune from active when finished (best-effort). Use endTime so sequential notes don't count as polyphony.
  setTimeout(() => {
    pruneVoices(getContext().currentTime);
  }, Math.max(0, (endTime - context.currentTime) * 1000) + 50);
}

/**
 * Build note events with timing preserved:
 * - Each token consumes exactly 1 step.
 * - NOTE starts a note event at that step.
 * - SLUR extends the previous NOTE by 1 step.
 * - REST creates silence for 1 step.
 *
 * @param {import('./parser.js').Token[]} tokens
 * @returns {{ freq: number, startStep: number, durationSteps: number }[]}
 */
function buildTimedNoteEvents(tokens) {
  /** @type {{ freq: number, startStep: number, durationSteps: number }[]} */
  const events = [];
  /** @type {{ freq: number, startStep: number, durationSteps: number } | null} */
  let current = null;
  let step = 0;

  const flush = () => {
    if (!current) return;
    events.push(current);
    current = null;
  };

  for (const tok of tokens) {
    if (tok.type === 'note') {
      flush();
      current = { freq: tok.freq, startStep: step, durationSteps: 1 };
      step += 1;
      continue;
    }

    if (tok.type === 'slur') {
      if (current) {
        current.durationSteps += 1;
      }
      step += 1;
      continue;
    }

    // rest
    flush();
    step += 1;
  }

  flush();
  return events;
}

/**
 * Play melody (parsed tokens) starting at given audio time.
 * @param {import('./parser.js').Token[]} tokens
 * @param {number} stepDurationSec
 * @param {number} startAudioTime
 */
export function playMelody(tokens, stepDurationSec, startAudioTime) {
  const events = buildTimedNoteEvents(tokens);
  for (const ev of events) {
    const t = startAudioTime + ev.startStep * stepDurationSec;
    const durationSec = ev.durationSteps * stepDurationSec;
    scheduleNote(ev.freq, t, durationSec);
  }
}
