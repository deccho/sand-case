/**
 * Melody string parser.
 * Tokens: NOTE (e.g. C4, D#5), REST (.), SLUR (-).
 * Each token = 0.5 beat. Lenient parsing with warnings.
 */

const NOTE_REG = /^[A-G](#?)([0-8])/;
const REST_CHAR = '.';
const SLUR_CHAR = '-';

const OCTAVE_MIN = 0;
const OCTAVE_MAX = 8;

// A4 = 440 Hz, 12-TET: midi 69 = A4
const A4_MIDI = 69;
const SEMITONES = 12;

/**
 * @typedef {'note'|'rest'|'slur'} TokenType
 * @typedef {{ type: 'note', midi: number, freq: number }} NoteToken
 * @typedef {{ type: 'rest' }} RestToken
 * @typedef {{ type: 'slur' }} SlurToken
 * @typedef {NoteToken|RestToken|SlurToken} Token
 * @typedef {{ tokens: Token[], warnings: string[] }} ParseResult
 */

/**
 * Midi note number to frequency (12-TET, A4 = 440).
 * @param {number} midi
 * @returns {number}
 */
export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - A4_MIDI) / SEMITONES);
}

/**
 * Parse note name to midi (C0..G8). C4 = 60.
 * @param {string} letter A-G
 * @param {boolean} sharp
 * @param {number} octave 0-8
 * @returns {number}
 */
function noteNameToMidi(letter, sharp, octave) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const idx = names.indexOf(letter + (sharp ? '#' : ''));
  if (idx === -1) return 60;
  return (octave + 1) * SEMITONES + idx;
}

/**
 * @param {string} melody
 * @returns {ParseResult}
 */
export function parseMelody(melody) {
  const tokens = [];
  const warnings = [];
  let i = 0;
  const s = String(melody).trim();

  while (i < s.length) {
    const rest = s.slice(i);

    // REST
    if (rest[0] === REST_CHAR) {
      tokens.push({ type: 'rest' });
      i += 1;
      continue;
    }

    // SLUR
    if (rest[0] === SLUR_CHAR) {
      const prevType = tokens.length > 0 ? tokens[tokens.length - 1].type : null;
      if (prevType !== 'note' && prevType !== 'slur') {
        warnings.push('Orphan slur "-" ignored (no previous note)');
      } else {
        tokens.push({ type: 'slur' });
      }
      i += 1;
      continue;
    }

    // NOTE: [A-G]#?[0-8]
    const match = rest.match(NOTE_REG);
    if (match) {
      const letter = rest[0].toUpperCase();
      const sharp = match[1] === '#';
      const octave = parseInt(match[2], 10);
      if (octave >= OCTAVE_MIN && octave <= OCTAVE_MAX) {
        const midi = noteNameToMidi(letter, sharp, octave);
        tokens.push({
          type: 'note',
          midi,
          freq: midiToFreq(midi),
        });
      } else {
        warnings.push(`Invalid octave in "${rest.slice(0, match[0].length)}"`);
      }
      i += match[0].length;
      continue;
    }

    // Invalid: skip one char and warn if it's not whitespace
    const ch = rest[0];
    if (ch !== ' ' && ch !== '\t') {
      warnings.push(`Invalid character "${ch}" ignored`);
    }
    i += 1;
  }

  return { tokens, warnings };
}
