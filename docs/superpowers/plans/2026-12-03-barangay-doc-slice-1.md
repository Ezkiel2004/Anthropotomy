# Barangay Doc, Slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Barangay Doc, a 3D doctor game that teaches while students play, with its first case (Game-day ACL), saved progress, and the teacher's Cases tab.

**Architecture:**
- **Engine:** a pure case engine (`doc/engine.js`) runs the scan, chart and treat steps from case data. Node tests it.
- **Stage:** a three.js r128 stage (`doc/stage3d.js`) draws Blender-built GLBs. It has fixed camera shots, a stencil-clipped X-ray lens, and picking against invisible region meshes.
- **Shell:** the game plugs into the existing shell. The shell gets small additions that keep the other games working: preload, a stage layer, a UI layer, and a case list.
- **Server:** `case_key` on plays, a `case_total` board, and `cases.php`.
- **Approval gates:** the user approves images before any visual work starts.

**Tech Stack:**
- vanilla JS (ES modules);
- three.js r128 (vendored: `GLTFLoader` and `DRACOLoader`);
- PHP 8 / MySQL;
- the Node test runner and headless Chrome over CDP;
- Blender 5.2 headless (`D:/blender.exe`), with the MPFB2 add-on only after the user's OK.

**Spec:** `docs/superpowers/specs/2026-12-03-barangay-doc-design.md`

## Global Constraints

- **The game:**
  - key `barangay-doc`, title `Barangay Doc`, tagline `Scan, treat and learn how body systems work together.`
  - case keys `tired, garden, acl, asthma, temperature, vaccine, reef, busy-day`; this slice builds `acl` only.
- **Server:** `GAMES['barangay-doc'] = ['title' => 'Barangay Doc', 'max_score' => 100, 'min_sec' => 5, 'max_sec' => 1800, 'cases' => ['acl'], 'board' => 'case_total']`.
- **Levels:**

  | | Easy | Medium | Hard |
  |---|---|---|---|
  | Lens radius (share of the stage's shorter side) | 0.17 | 0.14 | 0.12 |
  | Penalty per mistake | 10 | 15 | 20 |
  | Hint | gradual | within 2× the target radius | none |

- **Scan:**
  - the hold is 0.6 s, counted in `update(dt)`;
  - the keyboard moves the lens 4% of the stage per press, and Enter completes the hold;
  - with touch, the lens sits 60 px above the finger, clamped inside the stage.
- **Scoring:**
  - coins `max(40, 100 − mistakes × penalty)`;
  - stars `[40, 70, 90]`;
  - points use the shell's rule, ×1, 1.5 or 2.
- **Stats:**
  - `hits` = found scans + correct Checks + right tools;
  - `misses` = mistakes;
  - `friendly_hits` = 0;
  - `best_combo` = the longest run of hits with no mistake.
- **Ranks** (by the sum of best coins per case):

  | Sum | Rank |
  |---|---|
  | 0 | Student nurse |
  | 100 | Nurse |
  | 250 | Resident |
  | 450 | Doctor |
  | 650 | Head of the health center |

- **Motion:**
  - a camera move takes 0.6 s, and a tool fly-in takes 0.5 s;
  - with Reduce motion: cuts instead of moves, tools appear instead of flying, and no case file turn, lens pulse or breathing.
- **3D:**
  - three.js comes only from `assets/vendor/three/` and is injected by Barangay Doc's `preload`. No other game loads it.
  - The pixel ratio is capped at 1.5 on touch screens and 2 elsewhere.
  - `preserveDrawingBuffer` is off.
  - The scene renders only when it is dirty.
- **GLB contract:** node names `patient`, `inner_<part>` (`extras.scan` is `bone`, `ok` or `hurt`), `target_<step>` (`extras.radius` in m), `region_<name>` (`extras.label`), `tool_<key>`, `anchor_<key>`, `cam_<shot>`.
- **Budgets:**
  - `clinic.glb`: 1.5 MB and 40,000 triangles or fewer;
  - each case GLB: 3 MB and 60,000 triangles or fewer, of which the patient 25,000 and the inner layer 20,000 or fewer;
  - textures 1024 px or smaller, PNG or JPEG;
  - Draco-compressed.
- **Copy:**
  - The ACL texts are word for word from spec section 3.1.
  - The UI strings are word for word: "Pick a case", "Not open yet", "Your teacher hasn't opened a case yet.", "Couldn't load your progress", "Case closed", "Coins", "Rank: <title>", "Case total this week", "Getting the patient ready…", "Couldn't load the patient.", "The 3D view stopped. Retry", "This game needs 3D graphics, which are turned off in this browser or device.", "Pick at least one first.", "Pick a tool first", "Tap the knee", "Already done. Try another tool.", "Lens over the <label>".
- **Icons:** the Phosphor sprite only, with no emoji.
- **Image gates:**
  - Gate A (Task 1) comes before any code.
  - Gate B (Task 9) comes before the detailed models.
  - Gate C (Task 10) comes after the final models.
  - At each gate, the images go to the user with `SendUserFile`, and work waits for their approval. Approved images are kept in `docs/superpowers/specs/assets/barangay-doc/`.
- **Commits:** after each task, with a dated title such as `… (2026-12-03)`, ending with the Co-Authored-By line, pushed to `main`.
- **Suites:**
  - unit: `node --test "tests/unit/*.test.mjs"`
  - assets: `node tests/doc-assets.mjs`
  - syntax: `node tests/check-syntax.mjs`
  - integration: `tests/integration.mjs`, against a `anthropotomy_test_*` database on `127.0.0.1:8091` (README, Testing)
  - browser: `tests/browser.mjs`, in Chrome on port 9225 with `--window-size=1366,900`

## Review Focus

1. **Rotating a phone or resizing mid-scan:** the lens stays inside the stage, and finding the target uses its current projection, not a stale one. *(Task 6, browser)*
2. **Pausing during the 0.6 s hold:** the hold doesn't finish while paused, carries on after Resume, and the paused time isn't counted in `duration_sec`. *(Task 2 unit, Task 6 browser)*
3. **Double presses:**
   - pressing Check twice quickly counts one mistake;
   - pressing Finish case twice saves once;
   - tapping the knee twice with one tool applies it once.

   *(Task 2 unit, Task 7 browser)*
4. **The case GLB fails to load after the menu:** the tray shows "Couldn't load the patient." with Retry, and Retry starts the case. The round's time starts only once the case has loaded. *(Task 6 browser)*
5. **A teacher closes a case while a student is playing it:** the save still succeeds, and the student's next case list shows "Not open yet". *(Task 3 integration, Task 8 browser)*

---

### Task 1: Gate A — preview images

**Files:**
- Create:
  - `tools/blender/barangay_doc/preview_blockout.py`
  - `docs/superpowers/specs/assets/barangay-doc/3d/{intro,scan-skin,scan-xray,treat,case-file}.png`
  - `docs/superpowers/specs/assets/barangay-doc/mockups.html`
  - `docs/superpowers/specs/assets/barangay-doc/screens/*.png`

- [ ] **Step 1: Render the blockout headless** (factory startup, nothing saved).
  - **The clinic:** a room with a window, an examination bed, a cabinet, a desk and posters.
  - **Migo:** a stand-in made of simple shapes, sitting on the bed with his legs out.
  - **The knee:** the real right-knee parts from `system_model/layers/skeletal.glb`, inside a stand-in leg.
  - **The X-ray look:** a dark blue field, pale bone, teal for intact ligaments, and the ACL in red, cut in two.
  - **The shots:** `cam_intro`, `cam_scan` (skin and X-ray passes from one camera), `cam_treat` (with stand-in tools) and `cam_file`.
- [ ] **Step 2: Build `mockups.html`.**
  - **Screens at 375×812:** the case list, the case intro, scan, chart, treat, the case file, and Case closed.
  - **Screens at 1366×768:** scan, and the teacher's Cases tab.
  - The screens use the renders, with the X-ray pass clipped to the lens circle.
  - Screenshot each screen with headless Chrome.
- [ ] **Step 3:** Send every image to the user with `SendUserFile`. Then **stop and wait.** Write their changes into the spec, and re-render if they ask for it.
- [ ] **Step 4: Commit** the approved images and any spec changes, then push.

### Task 2: Case engine and the ACL data

**Files:**
- Create:
  - `assets/js/games/doc/engine.js`
  - `assets/js/games/doc/cases/acl.js`
- Test: `tests/unit/barangay-doc.test.mjs`

**Interfaces:**
- **Constants:**
  - `export const LEVELS = {easy: {lens: 0.17, penalty: 10, hint: 'gradual'}, medium: {lens: 0.14, penalty: 15, hint: 'near'}, hard: {lens: 0.12, penalty: 20, hint: 'none'}}`
  - `export const HOLD_SECONDS = 0.6`, `STARS = [40, 70, 90]`, and `RANKS = [{min: 0, title: 'Student nurse'}, …]`, with the values from Global.
- **Scoring helpers:**
  - `export const coinsFor = (mistakes, level) => Math.max(40, 100 - mistakes * LEVELS[level].penalty)`
  - `export function rankFor(bestByCase) → {title, total, next: {title, min} | null}`. It sums the values.
  - `export function hintWarmth(distPx, radiusPx, level) → number`:
    - Easy: `clamp(1 − (dist − r) / (6r), 0, 1)`;
    - Medium: 1 when `dist ≤ 2r`, otherwise 0;
    - Hard: 0.
- **Case data:**
  - `export function validateCase(data) → string[]` returns problems, or an empty array.
  - `cases/acl.js` exports `default {key, title, patient: {name, age, complaint, initials, portrait}, model: 'models/acl.glb', kit, steps: [...], caseFile: {parts, chain, closing}}`. The steps are:
    - `{type: 'scan', shot: 'cam_scan', target: 'target_acl', label, sublabel, found}`
    - `{type: 'chart', shot: 'cam_scan', prompt, options: [{key, label, group: 'required' | 'allowed' | 'wrong', text}], correct}`
    - `{type: 'treat', shot: 'cam_treat', prompt, target: 'region_knee', targetLabel: 'knee', tools: [{key, label, right, text}], shape: {name: 'swelling', after: ['ice', 'wrap'], value: 0.6}}`

    Tool keys are `ice, wrap, pillow, crutches, heat, ball`. Every text is word for word from spec 3.1.
- **`export function createCase(data, level) → session`:**
  - `session.state` is `{stepIndex, mistakes, hits, combo, bestCombo, hold, found, picked: Set, used: Set, tool, finished}`.
  - `session.step` is the current step's data.
  - Events have the form `{type, text?, key?}`.
- **Session methods:**

  | Method | Returns | Behaviour |
  |---|---|---|
  | `scan(dt, distPx, radiusPx)` | events | Grows `hold` while `dist ≤ r` and resets it to 0 outside. Emits `found` once, when `hold ≥ HOLD_SECONDS`. |
  | `next()` | events | Moves on after `found`, a correct Check or the last right tool. Emits `step`, or `file` after the last step. |
  | `toggle(key)` | — | Adds or removes a chart pick. |
  | `check()` | events | Emits `error` ("Pick at least one first."), `mistake` or `right`. After a correct Check, it is a no-op until `next()`. |
  | `pick(key)` | — | Picks a tool. |
  | `apply(onTarget)` | events | Emits `error` ("Pick a tool first" / "Tap the knee" / "Already done. Try another tool."), `tool` (with `right` and `text`), `shape` (`{name, value}`) and `treated`. |
  | `result()` | `{score, stats}` | Sets `finished`, and returns the same object every time it is called. |

- **The Check rule:**
  1. If any wrong option is picked, emit `mistake` with that option's `text`.
  2. Otherwise, if a required option is missing, emit `mistake` with the first missing option's `text`.
  3. On Easy from the 2nd mistake on, append ` Look at <label>.`
  4. When correct, emit `right` with `correct` followed by the `text` of each allowed option picked.

- [ ] **Step 1: Write the failing tests.**
  - `levels and constants match the spec`: deep-equals `LEVELS`, `STARS` and `RANKS`, and `HOLD_SECONDS === 0.6`.
  - `coins`:
    - `coinsFor(0, 'easy') === 100`
    - `coinsFor(2, 'easy') === 80`
    - `coinsFor(2, 'medium') === 70`
    - `coinsFor(3, 'hard') === 40`
    - `coinsFor(9, 'easy') === 40`
  - `rank`:
    - `rankFor({}).title === 'Student nurse'`
    - `rankFor({acl: 100}).title === 'Nurse'`
    - `rankFor({a: 300, b: 350}).title === 'Doctor'`
    - `rankFor({a: 650}).next === null`
  - `warmth`:
    - Easy is 1 at `dist = r` and 0 at `dist = 7r`;
    - Medium is 1 at `2r` and 0 at `2.01r`;
    - Hard is 0.
  - `scan`:
    - `scan(0.3, 5, 10)` twice → `found`;
    - `scan(0.3, 5, 10)`, then `scan(0.1, 50, 10)`, then `scan(0.3, 5, 10)` → no `found` (the hold reset);
    - with no `scan` calls (paused), `hold` doesn't change. *(Review Focus 2)*
  - `chart`:
    - `check()` with nothing picked → `error`, and `mistakes` stays 0;
    - Respiratory → a mistake with the wrong text;
    - Skeletal only → the Muscular text;
    - on Easy, the 2nd mistake ends with ` Look at Muscular.`;
    - Skeletal + Muscular + Nervous → `right`, and the text includes the Nervous note;
    - `check()` again straight away → `[]`, and `mistakes` is unchanged. *(Review Focus 3)*
  - `treat`:
    - `apply(true)` with no tool → "Pick a tool first";
    - `pick('heat')` then `apply(false)` → "Tap the knee";
    - `apply(true)` → a wrong `tool`, and `mistakes + 1`;
    - ice, then wrap → `shape {name: 'swelling', value: 0.6}` once;
    - ice again → "Already done. Try another tool." *(Review Focus 3)*
    - all 4 right tools → `treated`.
  - `result`: on Easy, playing with 2 mistakes gives `{score: 80, stats: {hits: 6, misses: 2, friendly_hits: 0, best_combo: …}}`, with `best_combo` computed from that sequence. A second `result()` returns the same object.
  - `ACL data valid`:
    - `validateCase(acl)` is empty;
    - every option is in exactly one group;
    - tool keys are unique;
    - every tool has its text;
    - the case file has 4 parts and 4 chain chips.
- [ ] **Step 2:** Run the unit suite. Expected: FAIL (missing module).
- [ ] **Step 3:** Implement `engine.js` and `acl.js` (no DOM and no three.js).
- [ ] **Step 4:** Run the unit suite. Expected: PASS.
- [ ] **Step 5: Commit** `Barangay Doc: case engine and the Game-day ACL case data (date)`, then push.

### Task 3: Server — case_key, the case total board, cases.php

**Files:**
- Modify:
  - `api/helpers.php` (`GAMES` entry; `BADGE_METRICS['cases_closed']`; `gameMetrics()`)
  - `database/migrate.php`:
    - `case_key VARCHAR(40) NULL`;
    - the index `idx_game_plays_case (student_id, game_key, case_key)`, added only if missing;
    - the badge seed `first-case` "First Patient" (`cases_closed`, threshold 1, icon `first-aid-kit`), with `INSERT IGNORE`
  - `api/games/plays.php`
  - `api/games/leaderboard.php`
- Create: `api/games/cases.php`
- Test: `tests/integration.mjs`

**Interfaces:** as in spec section 7. The closed list is stored in `app_settings.barangay_doc_closed_cases` as a JSON array.

- [ ] **Step 1: Write the failing integration tests**, beside Neuron Link's.
  - **Saving a case:** a `barangay-doc` play saves with `{case_key: 'acl', difficulty: 'easy', score: 80, duration_sec: 40, stats: {hits: 6, misses: 2, friendly_hits: 0, best_combo: 4}}`. It returns 201 and points 80.
  - **Refused with 422:**
    - no `case_key`;
    - `case_key: 'nope'`;
    - a Germ Smash play that carries `case_key`;
    - score 101;
    - 4 s;
    - 1801 s.
  - **`case_total` board:**
    - The student has ACL 80 and ACL 90 this week, so the board shows 90 (the best per case, summed).
    - A second student reaches 90 later. The tie goes to the earlier student.
    - `best` = `{all_time: 90, week: 90}`.
  - **`GET cases.php?game=barangay-doc`:**
    - as a student: `open` deep-equals `['acl']`, and `cases[0]` = `{case_key: 'acl', best_score: 90, plays: 2}`;
    - as a teacher with `section`: the student row has `cases.acl === 90`;
    - as a teacher without `section`: only `{open}`;
    - `?game=germ-smash` → 422.
  - **`POST cases.php`:**
    - as a student → 403;
    - as a teacher, `{game: 'barangay-doc', case_key: 'acl', open: false}` → `open: []`;
    - then a student's ACL save still returns 201 *(Review Focus 5)*;
    - then `open: true` → `['acl']`;
    - a bad body → 422.
  - **Badges:** after the first ACL save, `new_badges` contains "First Patient", and the `cases_closed` metric is 1.
- [ ] **Step 2:** Set up the test database, start the server, and run the integration suite. Expected: FAIL on the new checks only.
- [ ] **Step 3:** Implement the changes, following spec section 7.
- [ ] **Step 4:** Run the integration suite. Expected: PASS, with the other games' checks unchanged.
- [ ] **Step 5: Commit** `Barangay Doc server: case keys on plays, case total board, cases API, First Patient badge (date)`, then push.

### Task 4: Shell additions

**Files:**
- Modify:
  - `assets/js/games/shell.js`
  - `student/play.html` (`#gameStage`, `#gameUi`, `#s-cases`)
  - `assets/css/play.css`
- Test:
  - `tests/unit/game-shell.test.mjs`
  - `tests/browser.mjs` (the existing game blocks)

**Interfaces:**
- **New pure exports:**
  - `export function caseRows(cases, progress, {preview}) → [{key, title, patient, portrait, stars, state: 'open' | 'closed'}]`
    - Stars come from `starsFor(best_score, STARS)`, or 0 when the case hasn't been played.
    - A closed case is listed with state `'closed'`. In preview it can still be chosen.
  - `export function caseListNotice(rows, failed, preview) → string | null`
    - It returns "Couldn't load your progress" when `failed`.
    - It returns "Your teacher hasn't opened a case yet." when every row is closed and it isn't preview.
  - `export function saveBody({key, difficulty, score, duration, stats, roundId, caseKey}) → string`: the JSON body. It adds `case_key` only when `caseKey` is given.
- **Hooks a game may set:**
  - `preload(api, progress)` (async; it moves the bar from 40% to 100%);
  - `countdown: false`;
  - `cases`;
  - `scoreLabel`;
  - `overText`.
- **The api gains:**
  - `api.stage` (the `#gameStage` element);
  - `api.ui` (the `#gameUi` element);
  - `api.gameOver({score, stats, caseKey})`.
- **Rounds with cases:**
  - `instance.start(level, caseKey)`.
  - Restart and Play Again reuse the last case.
  - The menu best row shows `Rank: <title>` from `rankFor`, imported by the game. The shell asks `game.menuSummary?.()`, a promise of a string.
  - High Scores uses "Case total this week" when `game.boardLabel` is set.
  - A row with at least 1 star has a **Case file** button. It shows `game.caseFile(caseKey)`, a DOM node with no 3D, in a `#s-casefile` panel with Back.
  - The case list header shows `game.caseListHeader?.(progress)`: a DOM node with the rank and the kit row.
  - If `game.needsWebGL` is set and no WebGL context can be made, the case list shows only "This game needs 3D graphics, which are turned off in this browser or device."
- **`__gameDebug`** gains `caseKey`.

- [ ] **Step 1: Write the failing unit tests.**
  - `caseRows`:
    - best 80 → 2 stars;
    - unplayed → 0;
    - closed → state `closed`;
    - preview keeps closed rows choosable.
  - `caseListNotice`: covers all three outcomes.
  - `saveBody`:
    - without `caseKey`, there's no `case_key` key, so it is byte-identical to today's body for Germ Smash;
    - with `caseKey: 'acl'`, `case_key: 'acl'` is there.
- [ ] **Step 2:** Run the unit suite. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The `#s-cases` screen sits between the menu and `#s-new`. It uses real buttons, Up and Down move between rows, Back returns, and it follows the approved Gate A mockup.
  - `#gameStage` and `#gameUi` are shown as in spec section 2.
  - `hudDistance` shows only when `hud()` gets a number for `distance`.
  - `countdown: false` goes straight to playing.
  - `overText` sets the game over title and the announcement.
- [ ] **Step 4:** Run the unit suite and the browser suite. Expected: PASS. Germ Smash, Cell Runner and Neuron Link behave exactly as before: the countdown, the HUD fields and the save body.
- [ ] **Step 5: Commit** `Game shell: preload, 3D stage and UI layers, case list, case keys on saves (date)`, then push.

### Task 5: Model pipeline on placeholders, and the GLB contract test

**Files:**
- Create in `tools/blender/barangay_doc/`:
  - `common.py`: helpers for export, triangle count, extras and Draco
  - `contract.json`: the required nodes for each GLB, extras, the `swelling` morph, and the budgets
  - `build_clinic.py`
  - `build_case.py`
  - `render_stills.py`
- Create:
  - `assets/games/barangay-doc/models/{clinic,acl}.glb` (placeholders)
  - `assets/games/barangay-doc/{backdrop,card}.webp` (placeholders)
  - `tests/doc-assets.mjs`

**Interfaces:**
- **Commands:**
  ```
  D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/build_case.py -- --case acl --placeholder
  D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/build_clinic.py -- --placeholder
  D:/blender.exe -b --factory-startup --python tools/blender/barangay_doc/render_stills.py -- --placeholder
  ```
- **ACL nodes in the contract:**
  - `patient`, with the morph `swelling`
  - `inner_femur`, `inner_tibia`, `inner_fibula`, `inner_patella` (scan `bone`)
  - `inner_pcl`, `inner_mcl`, `inner_lcl`, `inner_menisci` (`ok`)
  - `inner_acl_a`, `inner_acl_b` (`hurt`)
  - `target_acl` (radius 0.035)
  - `region_thigh`, `region_knee`, `region_shin`, `region_foot`, `region_torso`, with labels `thigh`, `knee`, `shin`, `foot`, `body`
  - `tool_` and `anchor_` for `ice`, `wrap`, `pillow`, `crutches`, `heat`, `ball`
  - `cam_intro`, `cam_scan`, `cam_treat`, `cam_file`
- **Clinic nodes:** `clinic`.
- **Export settings:** glTF exporter with Draco, cameras, extras (custom properties) and morph targets turned on.

- [ ] **Step 1: Write `tests/doc-assets.mjs`** (failing). It:
  - reads each GLB's JSON chunk;
  - checks every node in `contract.json` and every name `cases/acl.js` mentions (target, region, tool and anchor nodes, shots);
  - checks the `extras.scan`, `extras.radius` and `extras.label` values;
  - checks that the patient mesh has the target name `swelling`;
  - checks the budgets: file size, and triangles from the accessor counts in the GLB JSON.
- [ ] **Step 2:** Run it. Expected: FAIL (no models).
- [ ] **Step 3:** Implement the scripts. `--placeholder` builds the contract from simple shapes. `build_case.py` checks the export against `contract.json` and exits with code 1 on any problem.
- [ ] **Step 4:** Run the three commands, then the asset test. Expected: PASS.
- [ ] **Step 5: Commit** `Barangay Doc: Blender build scripts, GLB contract and placeholder models (date)`, then push.

### Task 6: The 3D stage, the scan step and the game module

*Starts only after Gate A is approved.*

**Files:**
- Create:
  - `assets/js/games/doc/stage3d.js`
  - `assets/js/games/doc/tray.js`
  - `assets/js/games/barangay-doc.js`
- Copy as placeholder sounds into `assets/games/barangay-doc/`: Germ Smash's `beep`, `chime`, `pop`, `buzz` and `gameover`, saved as `scan`, `found`, `apply`, `wrong` and `closed` (each with its `.m4a`).
- Modify:
  - `assets/js/games/shell.js` (`GAMES` entry, card `../assets/games/barangay-doc/card.webp`)
  - `assets/css/play.css` (the stage and tray layout from spec section 1)
- Test:
  - `tests/unit/barangay-doc.test.mjs` (contract)
  - `tests/browser.mjs`

**Interfaces:**
- Consumes: Task 2 (`createCase`, `LEVELS`, `hintWarmth`, `rankFor`), Task 4 (the hooks, `api.stage`, `api.ui`), and Task 5's GLBs.
- **`stage3d.js`** exports `createStage(container, {reducedMotion}) → stage`. The stage has:

  | Method | Returns | Notes |
  |---|---|---|
  | `load(url, onProgress)` | Promise | |
  | `shot(name, {instant})` | — | |
  | `setLens({x, y, r, warmth} \| null)` | — | |
  | `targetScreen(node)` | `{x, y, r} \| null` | in CSS px |
  | `regionAt(x, y)` | `{name, label} \| null` | |
  | `flyTool(key, {instant})` | Promise | |
  | `rejectTool(key)` | — | |
  | `setShape(name, value)` | — | |
  | `glow(nodes)` | — | |
  | `render()` | — | does nothing unless dirty |
  | `resize()` | — | |
  | `onLost(cb)` | — | |
  | `dispose()` | — | |

- **The lens:**
  1. Draw the scene with `inner_*` hidden.
  2. Write a circle into the stencil.
  3. Clear the depth buffer.
  4. Draw `inner_*` and a dark field quad where the stencil is set.
  - Scan colours: `bone` #DCE9F5, `ok` #5DCAA5, `hurt` #E24B4A, and the field #0C2A44.
- **`barangay-doc.js`** default export: `{key, title, tagline, theme, howToPlay (4 steps, sprite icons), assets: {images: {backdrop: 'backdrop.webp'}, sounds: {scan, found, apply, wrong, closed}}, stars: STARS, roundSeconds: null, countdown: false, scoreLabel: 'Coins', overText: 'Case closed', boardLabel: 'Case total this week', cases: [{key: 'acl', title: 'Game-day ACL', patient: 'Migo, 16', portrait: null}], menuSummary, preload, drawBackdrop, create}`.
  - `create()` returns `{start(level, caseKey), update(dt), draw(), pointer(x, y, kind), key(code), destroy()}`.
  - With `?seed=` it sets `window.__doc = {step, target(), scanAt(x, y), tapTarget(), idle, shape(name)}`.

- [ ] **Step 1: Write the failing tests.**
  - **Unit contract:**
    - key, title, tagline;
    - `stars === STARS`;
    - `countdown === false`;
    - 4 howToPlay steps with icons in the sprite;
    - sound files exist with `.m4a` copies.
  - **Browser** (`play.html?game=barangay-doc&seed=1`):
    - The menu loads.
    - `window.THREE` is defined here but undefined on `?game=germ-smash`.
    - Pick a case lists Game-day ACL. Pick Easy.
    - The intro shows "Migo, 16" and the complaint. Press Start.
    - Drag (pointer events) to `__doc.target()`. After 0.7 s, the tray shows the found text and the label "Torn ACL" is visible.
    - **Review Focus 1:** resize to 375×812 mid-scan, then `scanAt(__doc.target())`, and the target is found.
    - **Review Focus 2:**
      - hold for 0.3 s, pause for 2 s → not found;
      - resume and hold for 0.4 s → found;
      - `duration_sec` excludes the pause (checked in Task 7's save).
    - **Review Focus 4:**
      - block `acl.glb` with CDP `Fetch` → "Couldn't load the patient.";
      - unblock and press Retry → the intro shows.
    - **Context loss:** `WEBGL_lose_context.loseContext()` → "The 3D view stopped. Retry"; Retry → back on the same step.
    - **Keyboard:** the arrow keys move the lens (its position changes by 4% of the stage), and Enter finds the target when the lens is on it.
    - **Region announcements:** the announcer says "Lens over the knee".
    - **No WebGL:** a fresh page where `HTMLCanvasElement.prototype.getContext` returns null for `webgl` (set with CDP `Page.addScriptToEvaluateOnNewDocument`) shows the "needs 3D graphics" message on the case list.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, following the approved mockups.
  - Tray header: "Step 1 of 3: scan".
  - The lens ring is an SVG circle in `#gameUi`.
  - The label is a DOM element at `targetScreen()`.
- [ ] **Step 4:** Run the unit and browser suites. Expected: PASS. Take screenshots at 1366×900 and 375×812.
- [ ] **Step 5: Commit** `Barangay Doc: 3D stage, X-ray lens and the scan step (date)`, then push.

### Task 7: Chart, treat, case file and saving

**Files:**
- Modify:
  - `assets/js/games/barangay-doc.js`
  - `assets/js/games/doc/tray.js`
  - `assets/js/games/doc/stage3d.js`
  - `assets/css/play.css`
- Test: `tests/browser.mjs`

- [ ] **Step 1: Write the failing browser tests**, continuing Task 6's round.
  - **Chart:**
    - Check with nothing picked → "Pick at least one first.";
    - Respiratory → the wrong text;
    - Check pressed twice within 50 ms → one mistake (`__gameDebug` coins show 90) *(Review Focus 3)*;
    - Skeletal + Muscular + Nervous → the right text with the Nervous note, and the systems glow.
  - **Treat:**
    - `tapTarget()` with no tool → "Pick a tool first";
    - Heat pad on the knee → the "Not yet…" text, and coins 80;
    - Ice pack, then a second tap → "Already done. Try another tool." *(Review Focus 3)*;
    - Compression wrap → `__doc.shape('swelling') === 0.6`;
    - Pillow (raise leg), then Crutches with the keyboard's "Use on knee" button.
  - **Case file:**
    - a heading;
    - a table with 4 rows (Femur, Tibia, ACL, Thigh muscles);
    - 4 chain chips;
    - the closing line.
  - **Finish case:**
    - pressed twice → exactly 1 POST to `plays.php` (CDP network) *(Review Focus 3)*;
    - the game over screen shows "Case closed", coins 80, 2 stars and "Saved";
    - the POST body has `case_key: 'acl'`, and `duration_sec` doesn't include Task 6's paused time *(Review Focus 2)*.
  - **Teacher preview:** nothing is posted.
  - **Play Again:** reopens the ACL intro at Easy.
  - **Reduce motion:** with Reduce motion on, `__doc.idle` is true straight after a tool is applied (the tool appears instead of flying), and a step change cuts the camera.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, following spec section 1 and the approved mockups.
  - Each step's camera shot.
  - Tools fly in to their anchors, and wrong tools shake and fade.
  - The case file panel, with its slow turn on the `cam_file` shot.
  - Sounds: `found`, `apply`, `wrong`, `closed`, plus `scan` near the target on Easy and Medium.
  - The patient breathes with a 1% scale, which is off with Reduce motion.
- [ ] **Step 4:** Run every suite. Expected: PASS. Take screenshots.
- [ ] **Step 5: Commit** `Barangay Doc: chart, treat, case file and saving for Game-day ACL (date)`, then push.

### Task 8: Gallery card, teacher Cases tab and badges

*Starts only after Gate A is approved.*

**Files:**
- Modify:
  - `student/games.html`
  - `assets/js/games/student-page.js`
  - `teacher/games.html`
  - `assets/js/games/teacher-page.js`
  - `assets/icons/interface.svg` (add `first-aid-kit` from Phosphor)
- Test:
  - `tests/browser.mjs`
  - `tests/navigation.mjs`

- [ ] **Step 1: Write the failing tests.**
  - **Gallery:** the card shows "Rank: Student nurse · 0 of 1 cases closed", and after Task 7's round, "1 of 1 cases closed".
  - **Teacher Cases tab:**
    - the address is `#cases`;
    - there's a section picker;
    - the student's row shows 2 stars under Game-day ACL;
    - switching ACL to closed shows a toast and keeps the switch state after a reload.
  - **Student after the case is closed:**
    - the case list shows "Not open yet" and the case can't be chosen *(Review Focus 5)*;
    - "Your teacher hasn't opened a case yet." is shown;
    - after the teacher reopens it, the case can be chosen.
  - **Badges:**
    - the Badges tab's metric list includes "Cases closed";
    - the student's badges show "First Patient".
  - **Menu and case list:**
    - the menu shows "Rank: Student nurse";
    - the case list header shows the rank and the kit row with "X-ray lens";
    - the ACL row's Case file button opens the case file (4 parts) without loading 3D, and Back returns to the list.
  - **Navigation:** the gallery and the teacher's Try links list four games.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, following spec section 8 and the approved mockup.
- [ ] **Step 4:** Run every suite. Expected: PASS.
- [ ] **Step 5: Commit** `Barangay Doc: gallery card, teacher Cases tab, Cases closed badge metric (date)`, then push.

### Task 9: Gate B — model blockouts, and the MPFB2 install

- [ ] **Step 1: Render blockout images** from `build_clinic.py` and `build_case.py`, with the real proportions but no detail.
  - **The clinic:** its layout and colours.
  - **Migo:** his pose and the bed height.
  - **Every camera shot.**
  - **The tool shapes.**
  - **The knee:** the Z-Anatomy parts fitted inside the leg.
- [ ] **Step 2:** Send the images with `SendUserFile`. In the same message, ask to install MPFB2, giving the source (the official MakeHuman site or its GitHub releases), the file name, its size, and its CC0 asset licence as published. **Stop and wait** for the approval of the images and an answer about the install.
- [ ] **Step 3:** Write the user's changes into the spec. Commit the approved blockouts, then push.

### Task 10: Final models, stills and Gate C

**Files:**
- Modify:
  - `tools/blender/barangay_doc/build_clinic.py`
  - `tools/blender/barangay_doc/build_case.py`
  - `tools/blender/barangay_doc/render_stills.py`
  - `README.md` (a Barangay Doc section: rebuild commands, sources and licences, including the Z-Anatomy CC BY-SA 4.0 credit for `acl.glb`)
  - `assets/js/games/barangay-doc.js` (`portrait: 'portraits/migo.webp'`, and the Z-Anatomy credit on the How to Play screen)
- Source `.blend` files go in `D:/Capstone_Model_Backup/barangay-doc/` (`clinic.blend`, `migo.blend`).
- Output:
  - `models/{clinic,acl}.glb`
  - `portraits/migo.webp` (512×512, alpha)
  - `card.webp` (1280×720)
  - `backdrop.webp` (1920×1080)
- If the user prefers, the sounds are replaced with Kenney CC0 files they have approved.

- [ ] **Step 1: The clinic.** Low-poly, as approved at Gate B, with baked lighting. The posters use our own text.
- [ ] **Step 2: Migo.**
  - Made with MPFB2: the low-poly proxy, a jersey and shorts, and a long-sitting pose with the right leg straight.
  - The `swelling` shape key on the right knee.
  - 25,000 triangles or fewer.
  - *(Without MPFB2: the CC0 pack the user approved.)*
- [ ] **Step 3: The knee.**
  - Taken from `system_model/layers/skeletal.glb`:
    - `za_femur_r`, `za_tibia_r`, `za_fibula_r`, `za_patella_r`;
    - `za_anterior_cruciate_ligament_r` (bisected into `inner_acl_a` and `inner_acl_b`, 4 mm apart);
    - `za_posterior_cruciate_ligament_r`;
    - `za_fibular_collateral_ligament_r`;
    - `za_superficial_part_of_tibial_collateral_ligament_r`;
    - `za_medial_meniscus_r` and `za_lateral_meniscus_r`.
  - Fitted rigidly into Migo's straight leg: one uniform scale and a transform found from the hip, knee and ankle markers. No warp is needed.
  - The inner layer is 20,000 triangles or fewer.
- [ ] **Step 4:** Build the tools, cameras and regions, then run `build_case.py --case acl`. Expected: the contract and budgets pass, and the script exits with 0. Then run `render_stills.py`.
- [ ] **Step 5:** Run every suite, including the browser tests against the real models. Expected: PASS.
- [ ] **Step 6: Gate C.**
  - Send the renders of each shot, the stills, and screenshots at 1366×900 and 375×812.
  - Ask the user to play the case on their phone at `http://localhost/Anthropotomy` (Ctrl+F5).
  - **Stop and wait** for their approval or changes.
- [ ] **Step 7: Commit** `Barangay Doc: Blender clinic, Migo and knee models, stills (date)`, then push.

### Task 11: Final check and review

- [ ] Run every suite on a fresh test database. Check `git status`: only the intended files have changed, and the user's unrelated changes are untouched.
- [ ] Run a whole-branch review on the most capable model, and fix its Critical and Important findings test-first.
- [ ] Push. Report the outcome, the deferred minor items, and the content check the science teacher still needs to do on the ACL texts.
