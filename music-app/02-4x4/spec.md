# spec.md — 16 Button Melody Grid (HTML5 + JavaScript)

## 1. Overview
A minimal HTML5/JavaScript web app that provides a 4x4 grid of round buttons.
Each button holds an editable melody string and a mode (shot/loop).
In **Play** mode, pressing a button plays the assigned melody using a **sine wave** (Web Audio API).
In **Edit** mode, pressing a button opens a modal editor to modify the melody text and shot/loop.

The app also provides a “Show All Melodies” modal to view/edit BPM, loop beats, and all button assignments in a single editable text.

## 2. Tech Stack
- Language: JavaScript (ES6+), HTML5, CSS
- Audio: Web Audio API, OscillatorNode (sine)
- No external libraries (vanilla JS)

## 3. UI Requirements

### 3.1 Global Style
- Background: **black**
- UI: **white/gray** two-tone (simple, minimal)
- Centered layout, clean spacing
- Avoid heavy visuals; only minimal blink effects

### 3.2 Top Bar (always visible)
Components (left to right, simple row):
1. **Play/Edit toggle** (single toggle button)
2. **BPM input** (number)  
   - Default: `120`
   - Range recommendation: 20–400 (implementation may clamp)
3. **Loop beats input** (number)  
   - Default: `8`
   - Meaning: `1 loop = loopBeats beats`
4. **Volume input** (number)  
   - Editable numeric value
   - Range recommendation: 0–100 (%)
   - Represents master output gain (see Audio section)
5. **Show All Melodies** button

### 3.3 Center: 4x4 Button Grid
- 16 round buttons arranged in 4 columns x 4 rows
- Button style:
  - Round shape
  - White outline on dark background (or inverted), consistent with two-tone
  - In **Play mode**, buttons may temporarily blink **red** in loop-wait state (see 7.2.2)

## 4. Data Model

### 4.1 Global Settings
- `bpm: number` (default 120)
- `loopBeats: number` (default 8)
- `stepUnitBeats: 0.5` (fixed)
- `masterVolume: number` (editable numeric; mapped to WebAudio Gain)

### 4.2 Per-Button Settings (16 items)
For each button `i` (00..15):
- `mode: "shot" | "loop"` (default `"shot"`)
- `melody: string` (default empty)
- `parsedTokens: Token[]` (cached result)
- `warnings: string[]` (last parse warnings for this button; optional)

## 5. Melody String Syntax

### 5.1 Token Types
The melody is written as a **concatenation** of tokens with no required separators, e.g.:
- `C4D5.A1-`

Tokenizer reads left-to-right and extracts the longest valid token:

- **NOTE** token: `[A-G]` + optional `#` + octave digit  
  - Examples: `C4`, `D5`, `A1`, `C#4`
  - Octave range: `0–8`
- **REST** token: `.`
- **SLUR** token: `-` (extends previous note)

Each token consumes **exactly 0.5 beat**.

### 5.2 Semantics
- **NOTE**: starts (or retriggers) sine oscillator at note frequency for 1 step (0.5 beat), unless extended by `-`
- **REST (`.`)**: silence for 1 step (0.5 beat)
- **SLUR (`-`)**: extends the immediately previous NOTE by 1 step (0.5 beat)
  - If `-` appears without a previous NOTE (e.g. starts with `-`), it is **ignored** and produces an **error warning**

### 5.3 Validation / Error Handling
- Invalid characters or malformed note fragments are **excluded** from playback and indicator.
- Parsing is **lenient**:
  - Continue parsing after invalid parts
  - Collect warnings and show them (non-blocking)
- Special rule:
  - Leading or orphan `-` is ignored **with error warning**

## 6. Timing & Loop Model

### 6.1 Step Duration
- `beatDurationSec = 60 / bpm`
- `stepDurationSec = beatDurationSec * 0.5`

### 6.2 Loop Definition
- Global loop is based on `loopBeats`.
- Loop head occurs when the global beat counter returns to 0:
  - Equivalent to a periodic boundary: `loopPeriodSec = (60 / bpm) * loopBeats`
- Loop head time is computed from a stable reference time (e.g., `loopStartAudioTime`).

## 7. Playback Behavior (Play Mode)

### 7.1 Polyphony
- Multiple buttons can be triggered concurrently.
- **Max simultaneous voices: 8**
- If exceeded: stop the **oldest** active voice to free capacity.

### 7.2 Per-Button Mode

#### 7.2.1 Shot Mode
When the button is pressed:
- Start immediately at current audio time
- Play tokens sequentially, each token consuming `stepDurationSec`
- Stop automatically when tokens end

#### 7.2.2 Loop Mode
When the button is pressed:
1. Compute time until the **next loop head**
2. During the waiting period (from press to loop head):
   - The button background **blinks red** at `0.5 beat` intervals (ON/OFF)
3. At loop head:
   - Start playback aligned to that loop head time
   - Play tokens once (shot-like), then stop

Notes:
- If button is pressed exactly on a loop head, it should start immediately (no wait).

### 7.3 Audio Envelope (click prevention)
- Fixed envelope per note event:
  - attack: **5ms**
  - release: **30ms**
- Envelope is applied via GainNode automation (recommended approach).

### 7.4 Tuning / Pitch
- 12-TET, **A4 = 440Hz**
- NOTE token maps to frequency via MIDI note math.

## 8. Edit Mode

### 8.1 Button Editor (Modal)
When in Edit mode and a grid button is clicked, open a modal editor:

Header:
- `shot / loop` toggle (per-button setting)

Body:
- Melody text input (single-line or textarea)
- Optional warnings area (shows parse warnings/errors on save)

Footer:
- Save / Cancel

Save behavior:
- Parse & validate melody
- Store `mode` and `melody`
- Store warnings (if any)
- Close modal

If severe parse issues exist (e.g. orphan `-` only, or invalid tokens only):
- Still allow save, but show warnings.
- Melody may effectively become empty if no valid tokens exist.

## 9. Button Indicator Display (Play Mode)

### 9.1 Rule
In **Play mode**, each button displays up to **16** small filled circles inside the button to indicate NOTE positions.
- The 16 positions correspond to an internal **4x4** layout (not drawn), filled:
  - left-to-right, top-to-bottom
- For each parsed token in order:
  - NOTE: draw a filled circle at the next position
  - REST (`.`): advance position (no circle)
  - SLUR (`-`): advance position (no circle)
- If tokens exceed 16 steps: **ignore the rest** (no “+” marker)

Example:
- `C4.C5-D4` → circles at step 1, 3, 5 → visual like `○  ○  ○` (with gaps)

## 10. Show All Melodies (Bulk View / Edit)

### 10.1 Display (Modal)
Clicking “Show All Melodies” opens a modal containing an editable textarea with the format:

BPM=120
LOOP_BEATS=8
VOLUME=50
BTN00=shot:C4D4..
BTN01=loop:C3-…
…
BTN15=shot:….

- `BTNxx` uses `00..15`
- Value format: `mode:melody` where mode is `shot` or `loop`

### 10.2 Apply Changes
- The textarea is editable.
- On Apply:
  - Parse and apply:
    - `BPM=...`
    - `LOOP_BEATS=...`
    - `VOLUME=...`
    - `BTN00..BTN15=...`
  - **Unspecified BTN lines are cleared**:
    - If a button line is missing, set:
      - `mode="shot"`, `melody=""`
  - Parse errors:
    - Apply all valid lines
    - Show an error list for invalid lines (non-blocking)
    - Invalid lines do not modify state

Recommended parsing rules:
- Ignore empty lines and comment lines starting with `#`
- Trim spaces around `=`

## 11. Volume Model
- Volume is numeric input and maps to master GainNode.gain.
- Recommended accepted range:
  - `0` to `100` (clamp outside)
- Default value (implementation choice):
  - e.g. `50` (safe loudness)

## 12. Non-Functional Requirements
- Works in modern browsers (Chrome/Safari/Firefox recent).
- No external dependencies.
- Simple, maintainable structure:
  - Separate modules/sections for:
    - parsing
    - audio engine
    - UI state/render
    - loop scheduler
- Keep visuals minimal; blinking is the only “effect”.

## 13. Remaining Confirmations (only if needed)
- None blocking. If needed later:
  - exact min/max for BPM, LOOP_BEATS, VOLUME
  - whether “Show All” should preserve unspecified buttons (currently: clear)