# Barangay Doc: a 3D game that teaches while students play — design

Date: 2026-12-03 (revised the same day: real-time 3D)
Builds on `2026-10-25-entertainment-games-design.md` (the game shell, scoring, weekly leaderboard, badges), `2026-10-30-cell-runner-design.md` (HUD fields, game settings) and `2026-10-30-neuron-link-design.md` (the debug hook for browser tests). Everything there still applies unless this document changes it.

## Goal

Barangay Doc is the fourth game. It is the first one that teaches the life science competencies on the teacher's topic list while the student plays. The student works at a barangay health center, shown in 3D. A patient arrives, or a field call comes in. The student:
1. scans the patient's 3D body to find the problem, with a lens that shows the bones, airways, cells or heat inside;
2. charts which body systems (or plant parts) are involved;
3. treats the patient with the right 3D tools;
4. reads a case file that sets out the structure and function of each part.

Each case covers one competency (section 3).

The game belongs to the doctor-simulation genre, the same genre as Doctor Hero by FOMO Games: a patient arrives, you scan and treat them with tools, earn coins and rank up. **Only the genre is shared.** The name, characters, models, art, sounds, screens and cases are all our own. Nothing from Doctor Hero is copied or traced, and its name is not used anywhere in the app.

**Done means (slice 1):**
- Barangay Doc opens from the Games gallery and plays the Game-day ACL case in 3D, from the start to the case file, on phone and desktop. On the user's phone it runs smoothly.
- The clinic, Migo and the knee's inner anatomy are Blender models exported by repeatable scripts.
- A finished case saves its coins. The student's rank and stars for each case appear, and the weekly leaderboard counts them.
- Teachers see each student's best stars for each case in a section, and can open or close each case.
- Germ Smash, Cell Runner and Neuron Link still work exactly as before.

The other cases ship in later slices (section 9), each with its own plan.

## Decisions

**The user chose (2026-11-20 to 2026-12-03 conversations):**
- A game in the style of Doctor Hero that teaches while students play, with every asset original.
- Barangay Doc over System Rescue. System Rescue's live meters become a step type inside the asthma and temperature cases.
- **Real-time 3D**, with the models built in Blender on the user's PC (`D:/blender.exe`, version 5.2).
- **Patients based on the Sketchfab "Female cartoon character"** (CC BY), changed into a male and a female patient who are clearly different people (section 5).
- To write this spec with the recommended options for the rest (their standing instruction).

**Recommended defaults** (the user reviews these with the spec):
1. **Learning steps, for this game only.** The 2026-10-25 rule "no quiz mechanics" stays for the other three games. Barangay Doc asks the student to choose body systems and to sort actions on purpose, because the user asked for a game that teaches.
2. **3D in the browser with the project's own three.js** (r128, in `assets/vendor/three/`, with `GLTFLoader` and `DRACOLoader`), the same library the anatomy explorer uses. No game engine and no new library.
3. **Fixed camera shots**, not free orbiting. Each step has its own shot (full body, close-up, treatment), and the camera moves smoothly between them. Dragging always moves the scanner, so it can't be confused with turning the camera.
4. **Phones first:** compressed models, a triangle budget, a capped pixel ratio, and a scene that only redraws when something changes (sections 4 and 5).
5. **Inside the existing shell and plays API**, with small changes that keep the other games working (section 2), not a separate page.
6. **New Game opens a case list first**, then the level (Easy, Medium, Hard).
7. **Teachers open and close cases.** By default, every case that has been built is open.
8. **Rank and kit are earned, not bought.** There is no shop and nothing to spend. Coins are the case score.
9. **Practice only.** Nothing touches quizzes, grades or the gradebook.

## Approaches considered

| Approach | Trade-offs | Verdict |
|---|---|---|
| **A. Real-time 3D (three.js) inside the current shell, with cases as data plus one model file each** | Needs a 3D stage and a model pipeline. One engine and one stage for every case; a new case is a data file and a Blender export. | **Chosen,** with the user's call for 3D. Reuses loading, settings, pause, saving, high scores, the leaderboard and badges, plus the explorer's three.js and Draco. |
| B. Pre-rendered 3D: Blender renders saved as images, with 2D gameplay | Light on phones, but the camera can't move, the lens can only show a matching second image, and every shot needs its own render. | Rejected: it isn't really 3D, and every change means re-rendering. |
| C. A game engine (Unity or Godot) exported to WebGL | The closest match to commercial games, but much larger downloads, a second toolchain, and it can't use the shell, the API or the existing tests. | Rejected. |
| D. 2D scenes drawn in code | The cheapest and lightest option. | Replaced by A at the user's request. |
| E. Question gates added to the existing games | Cheapest of all. | Rejected on 2026-11-20: the learning feels added on. |

## Scope

- **New:**
  - `assets/js/games/barangay-doc.js`: the game module (menu backdrop, preload, case runner)
  - `assets/js/games/doc/engine.js`: pure logic for case state, step rules, coins, stars, stats and rank, with no DOM and no three.js
  - `assets/js/games/doc/stage3d.js`: the 3D stage (renderer, camera shots, the scanner lens, picking, tool animations), shared by every case
  - `assets/js/games/doc/tray.js`: the DOM tray (step header, buttons, feedback line, case file)
  - `assets/js/games/doc/cases/acl.js`: the ACL case data
  - `assets/games/barangay-doc/models/clinic.glb` and `models/acl.glb`
  - `assets/games/barangay-doc/`: `card.webp`, `backdrop.webp`, `portraits/migo.webp` and sounds
  - `tools/blender/barangay_doc/`: `common.py`, `build_clinic.py`, `build_case.py`, `render_stills.py`, and the GLB contract in `contract.json`
  - `api/games/cases.php`
  - `tests/unit/barangay-doc.test.mjs` and `tests/doc-assets.mjs` (the GLB contract check)
- **Changed:**
  - `assets/js/games/shell.js`: the `GAMES` entry and the shell additions in section 2
  - `student/play.html`: the `#gameStage` and `#gameUi` regions, and the case list screen
  - `assets/css/play.css`
  - `api/helpers.php`: the `GAMES` entry and the `cases_closed` badge metric
  - `api/games/plays.php`: `case_key`
  - `api/games/leaderboard.php`: the `case_total` board
  - `database/migrate.php`: the `case_key` column, its index and a badge seed
  - `student/games.html` and `assets/js/games/student-page.js`: the gallery card summary
  - `teacher/games.html` and `assets/js/games/teacher-page.js`: the Cases tab
  - `assets/icons/interface.svg`: only for Phosphor icons that are missing (for example `first-aid-kit`)
  - `README.md`: a Barangay Doc section on how to rebuild the models, and the licences
  - the tests
- **Out of scope:**
  - every case after Game-day ACL (designed in section 3, built in later slices)
  - rigged character animation (slice 1 patients hold a pose; section 5)
  - free camera orbiting
  - a shop, or spending coins
  - multiplayer
  - grades or the gradebook

## 1. How a case plays

**Flow:**
```
Main menu → New Game → Pick a case → Pick a level → Case intro → steps → Case file → Finish case → Game over
```
- **Case intro:**
  - The 3D clinic shows the patient on the examination bed, in the `cam_intro` shot.
  - The tray shows the patient's portrait, name, age and complaint, with a Start button.
  - There is no 3-2-1 countdown.
- **Steps:** each step moves the camera to its own shot over 0.6 s. With reduce motion, the camera cuts straight to the shot.
- **Game over:** the shell's existing screen shows coins (the score), stars, points, new badges and the save status.
- **Time:** the round's time counts from the case intro, not counting pauses. A case left open for more than 30 minutes (`max_sec`) can't be saved, and the shell's existing 422 message explains this.

**Layout:**
- **Stage:** the WebGL canvas (`#gameStage`) shows the clinic, the patient, the tools and the scanner.
- **Tray:** a DOM region the game owns (`#gameUi`). It holds:
  - the step header ("Step 2 of 3: chart the case");
  - the prompt;
  - the step's buttons;
  - a feedback line with `aria-live="polite"`.
- **Portrait screens up to 600 px wide:** the stage takes the top 58% and the tray sits below it.
- **Wider screens:** the stage is on the left and the tray is a 360 px column on the right.
- **HUD:** coins (the score field, labelled "Coins"), Pause and Mute. There is no timer and no combo.

**Step types.** Slice 1 builds the first three.

| Type | What the student does | Used in |
|---|---|---|
| `scan` | Drags the scanner lens over the 3D body. Inside the lens the skin disappears and the inside layer shows: bones and ligaments, airways, cells or heat. Holding the lens on the target finds it. | every case |
| `chart` | Picks every body system or plant part involved, then presses Check. | every case |
| `treat` | Picks a tool, then taps the target on the 3D body. The tool's 3D model moves into place and the feedback says why it works. A wrong tool says why not. Every right tool is needed. | ACL, asthma, temperature, garden |
| `live` (slice 2) | Meters change every second and actions push them back, as in System Rescue. The student wins by keeping every meter above its fail line until time runs out. | asthma, temperature |
| `route` (slice 3) | Drags a path through 3D parts in order, for example water through root hairs, then xylem, then leaves. | tired in class, garden |
| `timeline` (slice 3) | Steps through stages ("vaccine day", "two weeks later", "outbreak") and acts in each one. | vaccine day |
| `sort` (slice 4) | Drags cards into two bins. | reef and mangrove |
| `queue` (slice 5) | Gives limited beds, medicine and water to a growing line of patients in the 3D clinic. | busy day |

### The scan step

- **The lens:** a circle on screen.
  - Its radius is 14% of the stage's shorter side (17% on Easy, 12% on Hard).
  - With a mouse, the lens follows the pointer while it hovers or drags.
  - With touch, the lens sits 60 px above the finger, so the finger doesn't cover what it shows.
  - Inside the circle, the stage draws the case's `inner_*` meshes in their scan material (for example X-ray) on a dark field. Everything else is drawn as normal. Section 4 covers how.
- **Keyboard:** the arrow keys move the lens 4% of the stage per press. Enter holds the lens in place for the full hold time.
- **Finding the target:**
  - Each frame, the target node's position is projected to the screen.
  - The target is found when the lens centre stays within the target's screen radius for 0.6 s.
  - The target's screen radius comes from its `radius` extra, projected the same way.
  - The hold time is counted in `update(dt)`, so it stops while the game is paused.
- **Hints:**
  - Easy: the lens ring turns gradually from blue to amber as it gets closer to the target.
  - Medium: the ring turns amber only within 2× the target radius.
  - Hard: there is no hint.
- **When the target is found:**
  - the lens moves onto it;
  - a label with a leader line appears beside it (a DOM label placed at the projected point);
  - the tray shows the case's "found" text and a Next button.
- **Screen readers:**
  - A ray cast from the lens centre hits invisible `region_*` meshes.
  - The announcer says "Lens over the knee" whenever the lens moves into a new region.
- Scanning never costs coins.

### The chart step

- The options are toggle buttons (`aria-pressed`), followed by a Check button.
- Each case sorts its options into three groups:
  - **required:** must all be picked;
  - **allowed:** may be picked, and the feedback adds a note;
  - **wrong:** must not be picked.
- **Check with nothing picked:** an inline error says "Pick at least one first." It isn't a mistake.
- **Check with a wrong pick or a missing required one:**
  - it counts as 1 mistake;
  - the feedback gives the reason, without naming the answer;
  - after 2 mistakes on Easy, the feedback names the option to fix.
- **Correct:** the feedback confirms the answer, adding the note for any allowed option that was picked.
- **The stage meanwhile:** the camera holds the close-up, and the systems involved glow softly in the X-ray view once the answer is right.

### The treat step

- The tools are buttons in the tray. The student picks one, then taps the target on the 3D body.
- **What counts as a tap on the target:** a ray cast against the target's `region_*` mesh decides it.
- **Keyboard and screen reader users:** picking a tool also shows a "Use on <target>" button.
- **Taps that don't apply a tool:**
  - tapping with no tool picked says "Pick a tool first";
  - tapping away from the target says "Tap the <target>".
- **A right tool:**
  - its 3D model (`tool_<key>`) flies in from the edge of the view to its `anchor_<key>` over 0.5 s (with reduce motion, it appears there straight away);
  - its button gets a check mark;
  - its "why" text shows in the feedback line.
- **A wrong tool:** its model appears, shakes once and fades out. It counts as 1 mistake, and its "why not" text shows.
- **A tool already used:** "Already done. Try another tool." It isn't a mistake.
- The step ends once every right tool has been used.

### The case file

- After the last step, a panel opens over the stage and scrolls on its own if needed. It shows:
  - the parts table (part, structure, function);
  - the chain of effects, as 3–5 chips;
  - the closing line;
  - a **Finish case** button, which calls `api.gameOver`.
- Behind the panel, the stage shows the inner layer on its own and turns slowly. With reduce motion, it stays still.
- The case file is fixed text from the case data. Any case with at least 1 star can open its case file again from the case list. Opened from the list, it is the panel only, with no 3D.

### Coins, stars, stats and rank

- **Coins** (the score):
  - The formula is `max(40, 100 − mistakes × penalty)`.
  - The penalty is 10 on Easy, 15 on Medium and 20 on Hard.
  - A finished case therefore always earns 40–100 coins.
  - From slice 2, a failed `live` step ends the case with 0 coins and the message "Patient sent to the hospital". The case can be tried again.
- **Stars:** the game sets `stars: [40, 70, 90]`.
- **Points:** the shell's existing rule, coins × 1, 1.5 or 2 for Easy, Medium or Hard.
- **Stats** sent at game over:
  - `hits`: right actions. Each found scan, each correct Check and each right tool counts as 1.
  - `misses`: mistakes.
  - `friendly_hits`: always 0.
  - `best_combo`: the longest run of right actions without a mistake.
- **Rank:** taken from the sum of the student's best coins for each case, all time, whether the case is open or closed. The thresholds live in `doc/engine.js`, and the gallery imports them from there.

  | Rank | Sum of best coins |
  |---|---|
  | Student nurse | 0 |
  | Nurse | 100 |
  | Resident | 250 |
  | Doctor | 450 |
  | Head of the health center | 650 |

  The rank shows on the case list header, the menu and the gallery card.
- **Kit:** each case with at least 1 star adds its tool to the kit, shown as a row of icons on the case list header. The tools are the X-ray lens, airway scope, thermal camera, microscope, field kit and dive kit. The kit is for show and doesn't change gameplay. If no Phosphor icon fits a tool, its name appears as text.

## 2. Shell additions

These additions keep the other three games working unchanged.

1. **`preload(api, progress)`:** an optional async hook on a game module.
   - The shell awaits it during loading, after the images and sounds, and before "Tap to start".
   - `progress(fraction)` moves the loading bar through its last 60%.
   - Barangay Doc uses it to load the three.js scripts and `clinic.glb`. Each case's GLB loads when that case starts, behind a short "Getting the patient ready…" bar in the tray.
   - If the hook fails, the shell shows its existing "Couldn't load the game" screen with Retry and Exit.
2. **`#gameStage`:**
   - It is a full-viewport layer above the 2D canvas and below the HUD, tray and panels, handed to the game as `api.stage`.
   - The game puts its WebGL canvas inside it.
   - The shell shows it only while a round is live and while the game over screen is up (dimmed, as now). Otherwise it is hidden, and the 2D canvas draws the menu backdrop as usual.
3. **`cases` on a game module:** an array of case summaries `{key, title, patient, portrait}`.
   - When a game has `cases`, New Game shows a **Pick a case** screen before Pick a level.
   - Each row shows the case number, portrait, title, patient line and stars (from `cases.php`).
   - A closed case shows "Not open yet" and can't be chosen. Cases that aren't built yet aren't listed.
   - If every case is closed, the screen says "Your teacher hasn't opened a case yet."
   - If `cases.php` fails, the list shows every built case as open and without stars, plus "Couldn't load your progress" and a Retry button. Closing a case is a teaching aid, not a security control, so play isn't blocked.
   - In teacher preview, the list shows every built case. Closed ones are marked, but teachers can still play them.
   - The shell calls `instance.start(level, caseKey)` and remembers the case. Restart (from pause) and Play Again (from game over) replay the same case at the same level. Games without cases still get `start(level)`.
4. **`countdown: false`** skips the 3-2-1.
5. **`#gameUi`:**
   - It is a DOM region in `play.html`, handed to the game as `api.ui`.
   - The shell shows it only while a round is live. It is hidden during pause, settings and game over.
   - The shell empties it when a round ends.
6. **`scoreLabel: 'Coins'`** replaces the HUD's "Score" label.
7. **`hudDistance`** shows only when `hud()` receives a number for `distance`. Today it shows for every endless game. Cell Runner always sends a distance, so it doesn't change.
8. **`api.gameOver({score, stats, caseKey})`:**
   - It adds `case_key` to the save body when `caseKey` is given.
   - The game over title and its announcement use `game.overText` ("Case closed") when the game sets it, instead of "Time's up".
9. **The menu's best row:** a game with `cases` shows "Rank: Nurse" instead of "Your best".
10. **High Scores:** a game whose server entry has `board: 'case_total'` labels its list "Case total this week". The data comes from the leaderboard change in section 7.
11. **Debug hook** (browser tests only, enabled by `?seed=` as in Neuron Link): `window.__doc` exposes:
    - the current step type;
    - the target's projected position in CSS pixels;
    - `scanAt(x, y)`;
    - `tapTarget()`;
    - whether the stage is idle (nothing animating).

## 3. The cases

The case list follows the order the topics are taught. The teacher opens cases as each topic comes up.

| # | Case | Competency | Patient or site | Steps | Kit tool | Slice |
|---|---|---|---|---|---|---|
| 1 | Tired in class | How cells get nutrients from food and turn them into energy, in plants and animals | Ana, 15, skipped breakfast and feels dizzy in class | scan (microscope: zooms from the arm into a 3D muscle cell), chart, `route` (glucose and oxygen into a mitochondrion; then sunlight, water and carbon dioxide into a chloroplast in a 3D leaf cell), treat (a real snack) | microscope | 3 |
| 2 | School garden | How plant organs work together to move materials | A wilting pechay bed at noon, and a calamansi tree with a ring of bark cut away | scan (field kit), chart (roots, stem, leaves, xylem, phloem), `route` (water up through the xylem, sugar down through the phloem), treat (water the soil, mulch, shade) | field kit | 4 |
| 3 | Game-day ACL | How a damaged part affects the organism: skeletal and muscular | Migo, 16, landed wrong after a rebound | scan, chart, treat (section 3.1) | X-ray lens | **1** |
| 4 | PE asthma attack | How a damaged part affects the organism: respiratory and circulatory | Bea, 14, wheezing during laps | scan (airway scope), chart, `live` (oxygen, heart rate and how open the airways are; reliever inhaler, sitting upright and resting, slow breathing) | airway scope | 2 |
| 5 | Temperature check | How the nervous and endocrine systems work together to control body temperature | Lolo Ben, a tricycle driver in a noon heat wave; Kai, a hiker in Baguio at dawn in wet clothes | scan (thermal camera), chart, `live` (body temperature; shade, loosening clothes, cool water and a fan, drinking water; dry clothes, a blanket, a warm drink) | thermal camera | 2 |
| 6 | Vaccine day | How vaccines work, through the immune and lymphatic systems | Barangay vaccination day; the siblings Lia and Jun | scan (blood view), chart, `timeline` (vaccine in the arm; in a lymph node, white blood cells meet the antigen, B cells make antibodies and memory cells stay; weeks later the germ arrives and memory cells respond fast; the sibling who wasn't vaccinated responds slowly and needs care) | blood view | 3 |
| 7 | Reef and mangrove | What climate change is; how living things in the Philippines respond to it and are affected; ways to adapt and to reduce it | A coastal barangay after a marine heat wave, with corals turned white | scan (dive kit: water temperature, coral), chart, `sort` (actions into "Reduce it: cut greenhouse gases" and "Adapt: live with the changes"; planting mangroves fits both and is accepted in either, with an explanation) | dive kit | 4 |
| 8 | Busy day | The effects of overpopulation, locally and globally, from secondary sources | The 3D health center over three "years" as the barangay grows | `queue` (more patients each day while beds, medicine and clean water stay the same; waiting times grow), then source cards and choosing responses | none | 5 |

**Topic 1** (living things as systems of parts working together; diagrams of structure and function) is covered in every case. The chart step asks which parts work together, and the case file is the structure-and-function diagram.

**Content rules for every case:**
- A science teacher checks every text before the case is released: the found text, the feedback, the why and why-not lines, and the case file.
- Medical texts give first aid and "see a doctor" advice only, never a diagnosis or treatment beyond first aid. The asthma case says to follow the student's asthma action plan and to get help if breathing doesn't improve.
- Climate and population figures appear only on source cards that name their source (for example PAGASA or PSA), its year and its link. The game shows no numbers without a source.

### 3.1 Game-day ACL (slice 1, in full)

**Patient:** Migo, 16. "Landed wrong after a rebound. Knee swollen, can't walk."

**Models in `acl.glb`** (node names follow the contract in section 5):
- **`patient`:** Migo, a teenage Filipino basketball player in a jersey and shorts, sitting on the examination bed with his right leg out straight.
  - The knee has a swelling shape key: puffier, with a reddish tint on the skin material around it.
- **`inner_*`** (the knee, fitted inside Migo's right leg):
  - the femur's lower end, the tibia's upper end and the fibula;
  - the patella;
  - the medial and lateral collateral ligaments (intact, teal);
  - the posterior cruciate ligament (intact, teal);
  - the anterior cruciate ligament, in two separated, frayed pieces (torn, red);
  - the menisci.
- **Scan material:** dark blue field, pale bone, teal for intact ligaments, red for the torn one.
- **`target_acl`:** an empty at the tear. Its `radius` extra is 0.035 m.
- **`region_*`** meshes: `region_thigh`, `region_knee`, `region_shin`, `region_foot`, `region_torso`.
- **Tools:**
  - `tool_ice` (an ice pack) and `tool_wrap` (an elastic wrap, as three bands around the knee);
  - `tool_pillow` (a pillow under the heel, which raises the leg);
  - `tool_crutches` (leaning on the bed);
  - `tool_heat` (a heat pad) and `tool_ball` (a basketball, for "Keep playing"; the wrong tools).
  - Each tool has an `anchor_<key>`.
- **Cameras:**
  - `cam_intro`: Migo on the bed, full body;
  - `cam_scan`: a close-up of the right knee from the front;
  - `cam_treat`: the leg from the side, at bed height;
  - `cam_file`: a three-quarter view of the inner knee, for the case file.

**Step 1, scan:**
- The target is the ACL.
- The label reads "Torn ACL", with "Ties femur to tibia" underneath.
- Found text: "Found it: the ACL is torn. It's a tough band inside the knee that ties the thigh bone (femur) to the shin bone (tibia) and stops the knee from sliding."

**Step 2, chart:** "Which body systems are hurt? Pick all that apply."

| Option | Group | Feedback |
|---|---|---|
| Skeletal | required | If missing: "Look again: the ACL is a ligament, and ligaments join bone to bone." |
| Muscular | required | If missing: "Look again: the thigh muscles have to work harder to steady a knee without its ACL." |
| Nervous | allowed | Note: "Nerves carry the pain signal, but the damage is in the skeletal and muscular systems." |
| Respiratory, Digestive | wrong | "Breathing and digestion aren't affected by a knee injury. Look again." |

When correct: "Right. Bones, ligaments and muscles work as one system. When one part tears, walking fails."

**Step 3, treat:** "First aid: pick a tool, then tap the knee. Use every safe tool."

| Tool | Right? | Text |
|---|---|---|
| Ice pack | yes | "Ice pack: cold narrows the blood vessels, so there is less swelling and pain." |
| Compression wrap | yes | "Compression wrap: gentle pressure stops fluid from pooling in the knee." |
| Pillow (raise leg) | yes | "Raised leg: fluid drains back toward the heart, so the swelling goes down." |
| Crutches | yes | "Crutches: resting the knee stops the bones from sliding and damaging the cartilage." |
| Heat pad | no | "Not yet. Heat widens blood vessels and makes fresh swelling worse. Try something cold." |
| Keep playing | no | "Not safe. Without the ACL the knee slips, and the thigh muscles can't hold it steady." |

Once the ice and the wrap are on, the swelling shape key eases down from 1 to 0.6.

**Case file:**

| Part | Structure | Function |
|---|---|---|
| Femur | The long, strong thigh bone | Carries the body's weight down to the knee |
| Tibia | The shin bone | Carries the weight from the knee to the foot |
| ACL | A tough band of tissue inside the knee | Ties the femur to the tibia and stops the knee from sliding |
| Thigh muscles | The quadriceps at the front and the hamstrings at the back | Move the knee and hold it steady |

- **Chain of effects:** ACL tears → knee slides → thigh muscles can't steady it → walking fails.
- **Closing line:** "Migo is sent to the doctor. Many torn ACLs need surgery and months of physical therapy to make the knee muscles strong again."

## 4. The 3D stage (`doc/stage3d.js`)

- **Renderer:**
  - three.js r128 from `assets/vendor/three/` (`three.min.js`, `GLTFLoader.js`, `DRACOLoader.js` and its `draco/` decoder), set up like `model-viewer.js`:
    - sRGB output and ACES tone mapping;
    - a pixel ratio capped at 1.5 on touch screens and 2 elsewhere;
    - `preserveDrawingBuffer` off.
  - `barangay-doc.js` injects the three script tags in `preload`, so the other games never load three.js.
- **Scene:** `clinic.glb` and the current case's GLB, lit by a hemisphere light and one directional light. Shadows are baked into the clinic's textures, with no real-time shadow maps.
- **Redrawing on demand:**
  - The shell's `draw()` asks the stage to render only when something has changed: the lens moved, a camera or tool is moving, a shape key changed, or the window was resized. Otherwise the frame is skipped.
  - The one exception is the case file's slow turn, which redraws every frame while the panel is open.
- **The lens:** two passes each frame that needs a redraw.
  1. Draw the scene as normal, with `inner_*` hidden.
  2. Draw the `inner_*` meshes in their scan material on the dark field, clipped to the lens circle.
  - Using the stencil buffer for the clip is suggested: a circle written into the stencil, then the inner pass drawn where it is set. A render target masked by a shader would also work.
  - The lens ring is drawn in DOM or SVG on top, so it stays crisp.
- **Picking:** a `Raycaster` against `region_*` meshes only. They are invisible and simple (each 200 triangles or fewer), so picking stays fast.
- **Camera shots:**
  - Each shot is a camera exported from Blender (`cam_*`). The stage copies its position, rotation and field of view.
  - Moves between shots ease over 0.6 s.
  - On portrait screens the field of view widens to match the camera's horizontal framing, so the subject stays in view.
- **Tool animation:** tools are hidden until they're used. When used, they move from just outside the view to their anchor.
- **Losing WebGL:** the stage listens for `webglcontextlost`. If the context is lost, it pauses the round and shows "The 3D view stopped. Retry" in the tray. Retry rebuilds the stage and puts the case back at the same step.
- **No WebGL at all:** the case list shows "This game needs 3D graphics, which are turned off in this browser or device." There is no 2D fallback.

## 5. Models and the Blender pipeline

**Where things live:**
- Source `.blend` files: `D:/Capstone_Model_Backup/barangay-doc/`, next to `Z-Anatomy.blend`. They stay out of the repository, like the other source models.
- Build scripts: `tools/blender/barangay_doc/`, committed.
- Exported GLBs: `assets/games/barangay-doc/models/`, committed.

**Scripts** (all run headless, as in the local Blender setup):
```
D:/blender.exe -b --factory-startup <source.blend> --python tools/blender/barangay_doc/<script>.py -- <args>
```
- `build_clinic.py` writes `clinic.glb`: the barangay health center room. It has an examination bed, a cabinet, a sink, a window with daylight, health posters with our own text, a scale and a desk.
- `build_case.py --case acl` writes `acl.glb`. It:
  - joins the patient, the inner layer, the tools, the region meshes, the target and the cameras;
  - applies modifiers;
  - decimates to the budget below;
  - leaves the lighting to the stage: only the clinic has baked lighting, while patients and tools use the stage's real-time lights;
  - exports a Draco-compressed GLB;
  - checks the result against `contract.json`.
- `render_stills.py` renders:
  - `portraits/<name>.webp`: 512×512, transparent;
  - `card.webp`: 1280×720, for the gallery;
  - `backdrop.webp`: 1920×1080, the clinic for the menu backdrop, which the game's `drawBackdrop` pans slowly on the 2D canvas.
  - Until a patient's portrait exists, a circle with the patient's initials stands in.
- **Placeholders:** `build_case.py --placeholder` builds the same nodes from simple shapes: a capsule leg, cylinder bones and box tools. This lets the game code be built and tested before the final models are finished.
- The Blender MCP connection is used only for short checks. Long builds run headless, because the MCP server stops when a call blocks for minutes.

**The GLB contract** (`contract.json`, checked by `build_case.py` and by `tests/doc-assets.mjs`):

| Node name | Role |
|---|---|
| `patient` | the patient, drawn as normal |
| `inner_<part>` | inner anatomy, drawn only inside the lens; `extras.scan` names its scan colour: `bone`, `ok` or `hurt` |
| `target_<step>` | an empty; `extras.radius` in metres |
| `region_<name>` | an invisible picking mesh; `extras.label` is the spoken name |
| `tool_<key>` and `anchor_<key>` | a tool's model and where it lands |
| `cam_<shot>` | a camera for a shot |

Every name a case's data mentions must exist in its GLB. The asset test fails otherwise.

**Sources for the models:**
- **Patients** (the user's choice, 2026-12-03): built from "Female cartoon character" by Raj_Kumar_Jadhav on Sketchfab (CC Attribution; 43k triangles).
  - It is changed in Blender into separate people, with different faces, hair, body shapes, skin tones and clothes. The first two are Migo (male, 16) and Bea (female, 14).
  - It is reduced to the patient budget of 25,000 triangles or fewer.
  - The credit goes in the README and on the How to Play screen.
  - Downloading it needs a Sketchfab sign-in, which only the user can do.
  - This replaces the MPFB2 plan.
- **Inner anatomy:** cut from `Z-Anatomy.blend` (the knee bones, ligaments and menisci). Each part is scaled and moved into the patient's leg, using the same warp approach as `tools/blender/female_warp.py` where a part must bend.
  - Z-Anatomy is CC BY-SA 4.0. The game's GLBs that contain its parts carry the same licence and credit, which goes in the README and on the How to Play screen.
- **Clinic and tools:** modelled in Blender from scratch, low-poly, with simple materials and baked lighting.

**Budget** (`build_case.py` refuses to export over it):
- `clinic.glb`: 1.5 MB or less, 40,000 triangles or fewer.
- Each case GLB: 3 MB or less, 60,000 triangles or fewer.
  - The patient's share is 25,000 or fewer.
  - The inner layer's share is 20,000 or fewer.
- Textures: 1024 px or smaller, PNG or JPEG.
- Materials: standard or unlit only, with no transmission or other heavy extensions.

**Posing:** patients hold one pose per case, made in Blender, with no rig in the GLB. Small life comes from code: a slow breathing scale of 1% on the patient node. Rigged animation is out of scope.

## 6. Accessibility, phones and performance

- **Keyboard:** every action works without a pointer.
  - The arrow keys move the lens, and Enter scans.
  - The tray buttons are real buttons.
  - The treat step's "Use on <target>" button applies the picked tool.
- **Announcements:** the feedback line and region changes are announced. The WebGL canvas is `aria-hidden`, and everything it shows is also said in the tray. The case file is a heading followed by a real table.
- **Reduce motion:** camera cuts instead of moves, tools appear instead of flying, no case file turn, no lens pulse, and no breathing.
- **Small screens:** at 375×812 the page never scrolls sideways. The tray and the case file panel scroll inside themselves if their content is taller than the space.
- **Performance:**
  - on demand, redrawing stays smooth while the lens is dragged;
  - with nothing moving, nothing is redrawn;
  - the case GLB loads in under 5 seconds on the school's network.

  The user checks these on their own phone (the manual test in section 10).

## 7. Server

**`api/helpers.php`:**
- The `GAMES` entry:
  ```php
  'barangay-doc' => ['title' => 'Barangay Doc', 'max_score' => 100, 'min_sec' => 5, 'max_sec' => 1800, 'cases' => ['acl'], 'board' => 'case_total']
  ```
- The `cases` list grows with each slice. The planned keys are `tired`, `garden`, `acl`, `asthma`, `temperature`, `vaccine`, `reef` and `busy-day`.
- `BADGE_METRICS` gains `cases_closed`: the number of different `case_key`s with `score >= 40` in the student's `barangay-doc` plays. `gameMetrics()` computes it.

**`database/migrate.php`:**
- `addColumnIfMissing($pdo, 'game_plays', 'case_key', 'VARCHAR(40) NULL')`.
- An index on `(student_id, game_key, case_key)`, added only if it is missing (the same guard as `uq_round_uid`).
- Seeds the badge `first-case` "First Patient" with `INSERT IGNORE`: metric `cases_closed`, threshold 1, icon `first-aid-kit`.

**`POST api/games/plays.php`:**
- `case_key` is required when the game has `cases`, and must be one of them. Otherwise the request gets a 422.
- For any other game, `case_key` must be missing or null, otherwise 422.
- A case that is closed still saves, because a round started before the teacher closed it is still a real round.
- Every other rule is unchanged.

**`GET api/games/leaderboard.php?game=barangay-doc`:**
- For a game with `board => 'case_total'`, each student's score is the sum of their best score in each case this week:
  ```sql
  SUM(best) FROM (SELECT MAX(score) AS best ... GROUP BY student_id, case_key)
  ```
- `best.all_time` and `best.week` are the same sums, over all time and over this week.
- Ties go to the student whose latest counted round is earliest, then the lower `user_id`.
- The response shape is unchanged. `score` holds the sum.

**`GET api/games/cases.php?game=barangay-doc`** (new):
- **Students** get `{open: [case_key], cases: [{case_key, best_score, plays}]}` for themselves, over all time.
- **Teachers** pass `&section=`, which is checked the same way the leaderboard checks it. They get `{open: [...], students: [{user_id, full_name, cases: {acl: best_score | null}}]}`, sorted by name, for every student whose `student_profiles.section` is that section.
- **Teachers without `section`** get `{open: [...]}` only. Teacher preview uses this for its case list.
- An unknown game, or a game without `cases`, gets a 422.

**`POST api/games/cases.php`** (teachers and admins only):
- Body: `{game, case_key, open}`, where `open` is true or false.
- It stores the list of closed cases in `app_settings` under `barangay_doc_closed_cases`, as a JSON array.
- It returns `{open: [...]}`.
- A student gets a 403. A bad body gets a 422.

## 8. Pages

- **Gallery** (`student/games.html`): the Barangay Doc card shows "Rank: Nurse · 1 of 1 cases closed" from `cases.php`, instead of a best score.
- **Teacher Games page** (`teacher/games.html`) gets a **Cases** tab after Leaderboard and Badges:
  - It has a section picker.
  - The table has one row per student and one column per built case. Each cell shows 0–3 stars from the student's best score, or "–" if they haven't played the case.
  - Each case's column header has an Open switch (`role="switch"`). Flipping it saves straight away and shows a toast.
  - It has the same loading, empty and error-with-Retry states as the other tabs.
  - The address keeps the tab, as the other tabs do (`#cases`).
- **Badges tab:** the metric dropdown gains "Cases closed".

## 9. Build order

1. **Slice 1, in two parts:**
   - **Part A (code, on placeholder models):**
     - the engine, `stage3d.js`, and the `scan`, `chart` and `treat` steps;
     - the shell additions;
     - the server changes;
     - the gallery card and the teacher Cases tab;
     - the ACL case data;
     - the build scripts with `--placeholder`, and the contract test.
   - **Part B (models):**
     - the clinic;
     - Migo, from the Sketchfab base (after the user downloads it);
     - the knee from Z-Anatomy;
     - the ACL tools;
     - the stills;
     - checks on the user's phone.
2. **Slice 2:** the `live` step, PE asthma attack (Bea, with the airways and lungs), and Temperature check (Lolo Ben and Kai, with the thermal view).
3. **Slice 3:** the `route` and `timeline` steps, Tired in class (the muscle cell and the leaf cell), and Vaccine day (the arm and a lymph node).
4. **Slice 4:** the `sort` step, School garden (the pechay bed and the calamansi tree), Reef and mangrove (the coast and the corals), and source cards.
5. **Slice 5:** the `queue` step and Busy day, with its secondary sources.

For every slice:
- a science teacher checks the case texts before they are merged;
- the slice gets its own plan;
- the user checks it on `http://localhost/Anthropotomy`.

## 10. Testing

**Unit** (`tests/unit/barangay-doc.test.mjs`):
- **Scan:**
  - the hold time;
  - the lens radius at each level;
  - the keyboard moves the lens;
  - finding the target, given projected positions.
- **Chart:**
  - the required, allowed and wrong groups;
  - the mistake count;
  - pressing Check with nothing picked isn't a mistake;
  - on Easy, the option to fix is named after 2 mistakes.
- **Treat:**
  - right and wrong tools;
  - using a tool twice changes nothing;
  - the step ends once every right tool is used.
- **Scoring:**
  - the coins formula and the floor of 40, at each level;
  - stars;
  - `hits`, `misses` and `best_combo`;
  - the rank at each threshold.
- **Case data:**
  - step and tool keys are unique;
  - every tool has its text;
  - the case file isn't empty;
  - every `chart` option belongs to exactly one group.

**Assets** (`tests/doc-assets.mjs`):
- Reads each GLB's JSON chunk, without decoding the geometry.
- Checks that every node named in the case data and in `contract.json` exists.
- Checks the file-size budgets.

**Shell unit tests** (`tests/unit/game-shell.test.mjs`): `preload`, the case list, `countdown: false`, when `#gameStage` and `#gameUi` are shown, `scoreLabel`, and when the distance shows.

**Integration** (`tests/integration.mjs`):
- `plays.php` with `case_key`:
  - required for Barangay Doc;
  - an unknown key is refused;
  - refused for the other games.
- `leaderboard.php`: the `case_total` sum and the tie order.
- `cases.php`:
  - GET for a student, GET for a teacher, and the 422 cases;
  - POST to open and close as a teacher, and the 403 for a student.
- Badges: the `cases_closed` metric and the First Patient seed.

**Browser** (`tests/browser.mjs`, in installed Chrome with WebGL), on `play.html?game=barangay-doc&seed=1`:
- From the case list, play Game-day ACL on Easy:
  1. scan by dragging to the target's projected point, read from `window.__doc`;
  2. chart a wrong answer, then the right one;
  3. treat with a wrong tool, then every right tool;
  4. open the case file and press Finish case;
  5. the save succeeds.
- A teacher preview posts nothing.
- After a teacher closes the case, the student sees "Not open yet".
- At 375×812 nothing scrolls sideways.
- A forced `webglcontextlost` shows Retry, and Retry restores the step.
- The existing tests for the other three games still pass, and none of them load three.js.

**Manual:**
- The user plays the ACL case on their phone and on a desktop, at each level, and checks it runs smoothly.
- A science teacher reads the ACL texts.

## 11. Left to the builder

- Exact model shapes, materials and camera framing, within sections 3.1 and 5.
- Stencil or render target for the lens.
- The CSS for the tray and the case list.
- How the tie-break query is written.
- Which Kenney sounds to use, with the user's OK. The planned sounds:
  - `scan`: the lens is near the target (Easy and Medium only)
  - `found`
  - `apply`: a right tool is used
  - `wrong`
  - `closed`: a short jingle when the case closes
  - Music is optional. Without it, the Music setting stays hidden.
- The Phosphor icons for the kit tools.
