/**
 * Loop scheduler: loop period from BPM and loopBeats, next loop head time.
 */

/**
 * @param {number} bpm
 * @returns {number} beat duration in seconds
 */
export function beatDurationSec(bpm) {
  return 60 / Math.max(1, bpm);
}

/**
 * @param {number} bpm
 * @returns {number} step duration in seconds (0.5 beat)
 */
export function stepDurationSec(bpm) {
  return beatDurationSec(bpm) * 0.5;
}

/**
 * @param {number} bpm
 * @param {number} loopBeats
 * @returns {number} loop period in seconds
 */
export function loopPeriodSec(bpm, loopBeats) {
  return beatDurationSec(bpm) * Math.max(1, loopBeats);
}

/**
 * Compute the next loop head (audio time) after a given time.
 * Uses a stable reference: we define loop head 0 at context creation or first use.
 *
 * @param {number} currentAudioTime
 * @param {number} loopPeriodSec
 * @param {number} loopStartAudioTime reference time that is a loop head (e.g. 0 or first press)
 * @returns {{ nextLoopHead: number, isAtHead: boolean }}
 */
export function nextLoopHead(currentAudioTime, loopPeriodSec, loopStartAudioTime) {
  const elapsed = currentAudioTime - loopStartAudioTime;
  const positionInLoop = elapsed % loopPeriodSec;
  const isAtHead = positionInLoop < 0.001; // within 1ms
  if (isAtHead) {
    return { nextLoopHead: currentAudioTime, isAtHead: true };
  }
  const untilNext = loopPeriodSec - positionInLoop;
  return { nextLoopHead: currentAudioTime + untilNext, isAtHead: false };
}

/**
 * Time from now until the next loop head.
 * @param {number} currentAudioTime
 * @param {number} loopPeriodSec
 * @param {number} loopStartAudioTime
 * @returns {number} seconds until next loop head
 */
export function secUntilNextLoopHead(currentAudioTime, loopPeriodSec, loopStartAudioTime) {
  const { nextLoopHead: head } = nextLoopHead(currentAudioTime, loopPeriodSec, loopStartAudioTime);
  return Math.max(0, head - currentAudioTime);
}

/**
 * Current beat index within the loop (0-based). Loop head = beat 0.
 * @param {number} currentAudioTime
 * @param {number} bpm
 * @param {number} loopBeats
 * @param {number} loopStartAudioTime
 * @returns {{ beat0Based: number, beat1Based: number }}
 */
export function currentBeatInLoop(currentAudioTime, bpm, loopBeats, loopStartAudioTime) {
  const period = loopPeriodSec(bpm, loopBeats);
  const beatDur = beatDurationSec(bpm);
  const elapsed = currentAudioTime - loopStartAudioTime;
  const positionInLoop = ((elapsed % period) + period) % period;
  const beat0Based = Math.min(Math.floor(positionInLoop / beatDur), loopBeats - 1);
  const beat1Based = beat0Based + 1;
  return { beat0Based, beat1Based };
}
