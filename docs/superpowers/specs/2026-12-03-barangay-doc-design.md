# Barangay Doc: a game that teaches while students play — design

Date: 2026-12-03
Builds on `2026-10-25-entertainment-games-design.md` (the game shell, scoring, weekly leaderboard, badges), `2026-10-30-cell-runner-design.md` (HUD fields, game settings) and `2026-10-30-neuron-link-design.md` (the debug hook for browser tests). Everything there still applies unless this document changes it.

## Goal

Barangay Doc is the fourth game. It is the first one that teaches the life science competencies on the teacher's topic list while the student plays. The student works at a barangay health center. A patient arrives, or a field call comes in. The student:
1. scans to find the problem;
2. charts which body systems (or plant parts) are involved;
3. treats the patient with the right tools;
4. reads a case file that sets out the structure and function of each part.

Each case covers one competency (section 3).

The game belongs to the doctor-simulation genre, the same genre as Doctor Hero by FOMO Games: a patient arrives, you scan and treat them with tools, earn coins and rank up. **Only the genre is shared.** The name, characters, art, sounds, screens and cases are all our own. Nothing from Doctor Hero is copied or traced, and its name is not used anywhere in the app.

**Done means (slice 1):**
- Barangay Doc opens from the Games gallery and plays the Game-day ACL case from the start to the case file, on phone and desktop.
- A finished case saves its coins. The student's rank and stars for each case appear, and the weekly leaderboard counts them.
- Teachers see each student's best stars for each case in a section, and can open or close each case.
- Germ Smash, Cell Runner and Neuron Link still work exactly as before.

The other cases ship in later slices (section 8), each with its own plan.

## Decisions

**The user chose (2026-11-20 to 2026-12-03 conversations):**
- A game in the style of Doctor Hero that teaches while students play, with every asset original.
- Barangay Doc over System Rescue. System Rescue's live meters become a step type inside the asthma and temperature cases.
- To write this spec with the recommended options for the rest (their standing instruction).

**Recommended defaults** (the user reviews these with the spec):
1. **Learning steps, for this game only.** The 2026-10-25 rule "no quiz mechanics" stays for the other three games. Barangay Doc asks the student to choose body systems and to sort actions on purpose, because the user asked for a game that teaches.
2. **2D, not 3D.** Scenes are drawn on the shell's canvas so the game runs smoothly on student phones. The 3D explorer was only just tuned for phones. Doctor Hero is 3D, but the learning doesn't need it.
3. **Inside the existing shell and plays API**, with small changes that keep the other games working (section 2), not a separate page.
4. **New Game opens a case list first**, then the level (Easy, Medium, Hard).
5. **Teachers open and close cases.** By default, every case that has been built is open.
6. **Rank and kit are earned, not bought.** There is no shop and nothing to spend. Coins are the case score.
7. **Practice only.** Nothing touches quizzes, grades or the gradebook.

## Approaches considered

| Approach | Trade-offs | Verdict |
|---|---|---|
| **A. One game in the current shell, with cases as data** | Needs small shell additions. One engine; each new case is mostly a data file and one scene. | **Chosen.** Reuses loading, settings, pause, saving, high scores, the leaderboard and badges. |
| B. A separate page and engine outside the shell | Free to lay out anything, but loading, settings, pause, saving and high scores all have to be rebuilt. | Rejected: duplicate work. |
| C. 3D patients in three.js, using the explorer's anatomy layers | Closest to Doctor Hero's look, with real anatomy. | Rejected for now: heavy on phones and slow to build. The scene layer is separate, so 3D scenes could replace 2D ones later. |
| D. Question gates added to the existing games | Cheapest. | Rejected on 2026-11-20: the learning feels added on, and it undoes the no-quiz rule for those games. |

## Scope

- **New:**
  - `assets/js/games/barangay-doc.js`: the game module (menu backdrop, case runner)
  - `assets/js/games/doc/engine.js`: pure logic for case state, step rules, coins, stars, stats and rank, with no DOM access
  - `assets/js/games/doc/cases/acl.js`: the ACL case data
  - `assets/js/games/doc/scenes/knee.js`: draws the knee's skin and X-ray layers and defines its named regions
  - `assets/js/games/doc/tray.js`: the DOM tray (step header, buttons, feedback line, case file)
  - `assets/games/barangay-doc/`: `card.webp`, sounds, and patient portraits later
  - `api/games/cases.php`
  - `tests/unit/barangay-doc.test.mjs`
- **Changed:**
  - `assets/js/games/shell.js`: the `GAMES` entry and the shell additions in section 2
  - `student/play.html`: the `#gameUi` region and the case list screen
  - `assets/css/play.css`
  - `api/helpers.php`: the `GAMES` entry and the `cases_closed` badge metric
  - `api/games/plays.php`: `case_key`
  - `api/games/leaderboard.php`: the `case_total` board
  - `database/migrate.php`: the `case_key` column, its index and a badge seed
  - `student/games.html` and `assets/js/games/student-page.js`: the gallery card summary
  - `teacher/games.html` and `assets/js/games/teacher-page.js`: the Cases tab
  - `assets/icons/interface.svg`: only for Phosphor icons that are missing (for example `first-aid-kit`)
  - `README.md` and the tests
- **Out of scope:**
  - every case after Game-day ACL (designed in section 3, built in later slices)
  - 3D scenes
  - a shop, or spending coins
  - multiplayer
  - grades or the gradebook

## 1. How a case plays

**Flow:**
```
Main menu → New Game → Pick a case → Pick a level → Case intro → steps → Case file → Finish case → Game over
```
- **Case intro:** the patient's portrait, name, age and complaint, with a Start button. The game draws it in `#gameUi`. There is no 3-2-1 countdown.
- **Time:** the round's time counts from the case intro, not counting pauses. A case left open for more than 30 minutes (`max_sec`) can't be saved, and the shell's existing 422 message explains this.
- **Game over:** the shell's existing screen shows coins (the score), stars, points, new badges and the save status.

**Layout:**
- **Scene:** the canvas shows the body part or the field site, with the scanner on top.
- **Tray:** a DOM region the game owns (`#gameUi`). It holds:
  - the step header ("Step 2 of 3: chart the case");
  - the prompt;
  - the step's buttons;
  - a feedback line with `aria-live="polite"`.
- **Portrait screens up to 600 px wide:** the scene takes the top 58% and the tray sits below it.
- **Wider screens:** the scene is on the left and the tray is a 360 px column on the right.
- **HUD:** coins (the score field, labelled "Coins"), Pause and Mute. There is no timer and no combo.

**Step types.** Slice 1 builds the first three.

| Type | What the student does | Used in |
|---|---|---|
| `scan` | Drags the scanner lens over the scene. The lens shows the inside layer: bones and ligaments, airways, cells or heat. Holding the lens on the target finds it. | every case |
| `chart` | Picks every body system or plant part involved, then presses Check. | every case |
| `treat` | Picks a tool, then taps the target on the scene. A right tool works and says why. A wrong tool says why not. Every right tool is needed. | ACL, asthma, temperature, garden |
| `live` (slice 2) | Meters change every second and actions push them back, as in System Rescue. The student wins by keeping every meter above its fail line until time runs out. | asthma, temperature |
| `route` (slice 3) | Drags a path through parts in order, for example water through root hairs, then xylem, then leaves. | tired in class, garden |
| `timeline` (slice 3) | Steps through stages ("vaccine day", "two weeks later", "outbreak") and acts in each one. | vaccine day |
| `sort` (slice 4) | Drags cards into two bins. | reef and mangrove |
| `queue` (slice 5) | Gives limited beds, medicine and water to a growing line of patients. | busy day |

### The scan step

- **The lens:**
  - Its radius is 14% of the scene's shorter side (17% on Easy, 12% on Hard).
  - With a mouse, the lens follows the pointer while it hovers or drags.
  - With touch, the lens sits 60 px above the finger, so the finger doesn't cover what it shows.
- **Keyboard:** the arrow keys move the lens 4% of the scene per press. Enter holds the lens in place for the full hold time.
- **Finding the target:** the lens centre must stay within the target radius for 0.6 s. The target radius is set by each case. The hold time is counted in `update(dt)`, so it stops while the game is paused.
- **Hints:**
  - Easy: the lens ring turns gradually from blue to amber as it gets closer to the target.
  - Medium: the ring turns amber only within 2× the target radius.
  - Hard: there is no hint.
- **When the target is found:**
  - the lens snaps onto it;
  - a label with a leader line appears;
  - the tray shows the case's "found" text and a Next button.
- **Screen readers:** each scene names its regions (for example thigh, knee, shin, foot). The announcer says "Lens over the knee" whenever the lens moves into a new region.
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

### The treat step

- The tools are buttons. The student picks one, then taps the target on the scene.
- **Keyboard and screen reader users:** picking a tool also shows a "Use on <target>" button.
- **Taps that don't apply a tool:**
  - tapping the scene with no tool picked says "Pick a tool first";
  - tapping away from the target says "Tap the <target>".
- **A right tool:**
  - it draws its overlay on the scene;
  - its button gets a check mark;
  - its "why" text shows in the feedback line.
- **A wrong tool:** it counts as 1 mistake and shows its "why not" text.
- **A tool already used:** "Already done. Try another tool." It isn't a mistake.
- The step ends once every right tool has been used.

### The case file

- After the last step, a panel opens over the scene and scrolls on its own if needed. It shows:
  - the parts table (part, structure, function);
  - the chain of effects, as 3–5 chips;
  - the closing line;
  - a **Finish case** button, which calls `api.gameOver`.
- The case file is fixed text from the case data. Any case with at least 1 star can open its case file again from the case list.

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
- **Rank:** taken from the sum of the student's best coins for each case, all time, whether the case is open or closed.

  | Rank | Sum of best coins |
  |---|---|
  | Student nurse | 0 |
  | Nurse | 100 |
  | Resident | 250 |
  | Doctor | 450 |
  | Head of the health center | 650 |

  The rank shows on the case list header, the menu and the gallery card.
- **Kit:** each case with at least 1 star adds its tool to the kit, shown as a row of icons on the case list header. The tools are the X-ray lens, airway scope, thermal camera, microscope, field kit and dive kit. The kit is for show and doesn't change gameplay.

## 2. Shell additions

These additions keep the other three games working unchanged.

1. **`cases` on a game module:** an array of case summaries `{key, title, patient, scene}`.
   - When a game has `cases`, New Game shows a **Pick a case** screen before Pick a level.
   - Each row shows the case number, title, patient line and stars (from `cases.php`).
   - A closed case shows "Not open yet" and can't be chosen. Cases that aren't built yet aren't listed.
   - If every case is closed, the screen says "Your teacher hasn't opened a case yet."
   - If `cases.php` fails, the list shows every built case as open and without stars, plus "Couldn't load your progress" and a Retry button. Closing a case is a teaching aid, not a security control, so play isn't blocked.
   - In teacher preview, the list shows every built case. Closed ones are marked, but teachers can still play them.
   - The shell calls `instance.start(level, caseKey)` and remembers the case. Restart (from pause) and Play Again (from game over) replay the same case at the same level. Games without cases still get `start(level)`.
2. **`countdown: false`** skips the 3-2-1.
3. **`#gameUi`:**
   - It is a DOM region in `play.html`, handed to the game as `api.ui`.
   - The shell shows it only while a round is live. It is hidden during pause, settings and game over.
   - The shell empties it when a round ends.
4. **`scoreLabel: 'Coins'`** replaces the HUD's "Score" label.
5. **`hudDistance`** shows only when `hud()` receives a number for `distance`. Today it shows for every endless game. Cell Runner always sends a distance, so it doesn't change.
6. **`api.gameOver({score, stats, caseKey})`:**
   - It adds `case_key` to the save body when `caseKey` is given.
   - The game over title and its announcement use `game.overText` ("Case closed") when the game sets it, instead of "Time's up".
7. **The menu's best row:** a game with `cases` shows "Rank: Nurse" instead of "Your best".
8. **High Scores:** a game whose server entry has `board: 'case_total'` labels its list "Case total this week". The data comes from the leaderboard change in section 4.
9. **Debug hook** (browser tests only, enabled by `?seed=` as in Neuron Link): `window.__doc` exposes the current step type, the target's position in CSS pixels, and `scanAt(x, y)`.

## 3. The cases

The case list follows the order the topics are taught. The teacher opens cases as each topic comes up.

| # | Case | Competency | Patient or site | Steps | Kit tool | Slice |
|---|---|---|---|---|---|---|
| 1 | Tired in class | How cells get nutrients from food and turn them into energy, in plants and animals | Ana, 15, skipped breakfast and feels dizzy in class | scan (microscope), chart, `route` (glucose and oxygen into a mitochondrion; then sunlight, water and carbon dioxide into a chloroplast), treat (a real snack) | microscope | 3 |
| 2 | School garden | How plant organs work together to move materials | A wilting pechay bed at noon, and a calamansi tree with a ring of bark cut away | scan (field kit), chart (roots, stem, leaves, xylem, phloem), `route` (water up through the xylem, sugar down through the phloem), treat (water the soil, mulch, shade) | field kit | 4 |
| 3 | Game-day ACL | How a damaged part affects the organism: skeletal and muscular | Migo, 16, landed wrong after a rebound | scan, chart, treat (section 3.1) | X-ray lens | **1** |
| 4 | PE asthma attack | How a damaged part affects the organism: respiratory and circulatory | Bea, 14, wheezing during laps | scan (airway scope), chart, `live` (oxygen, heart rate and how open the airways are; reliever inhaler, sitting upright and resting, slow breathing) | airway scope | 2 |
| 5 | Temperature check | How the nervous and endocrine systems work together to control body temperature | Lolo Ben, a tricycle driver in a noon heat wave; Kai, a hiker in Baguio at dawn in wet clothes | scan (thermal camera), chart, `live` (body temperature; shade, loosening clothes, cool water and a fan, drinking water; dry clothes, a blanket, a warm drink) | thermal camera | 2 |
| 6 | Vaccine day | How vaccines work, through the immune and lymphatic systems | Barangay vaccination day; the siblings Lia and Jun | scan (blood view), chart, `timeline` (vaccine in the arm; in a lymph node, white blood cells meet the antigen, B cells make antibodies and memory cells stay; weeks later the germ arrives and memory cells respond fast; the sibling who wasn't vaccinated responds slowly and needs care) | blood view | 3 |
| 7 | Reef and mangrove | What climate change is; how living things in the Philippines respond to it and are affected; ways to adapt and to reduce it | A coastal barangay after a marine heat wave, with corals turned white | scan (dive kit: water temperature, coral), chart, `sort` (actions into "Reduce it: cut greenhouse gases" and "Adapt: live with the changes"; planting mangroves fits both and is accepted in either, with an explanation) | dive kit | 4 |
| 8 | Busy day | The effects of overpopulation, locally and globally, from secondary sources | The health center over three "years" as the barangay grows | `queue` (more patients each day while beds, medicine and clean water stay the same; waiting times grow), then source cards and choosing responses | none | 5 |

**Topic 1** (living things as systems of parts working together; diagrams of structure and function) is covered in every case. The chart step asks which parts work together, and the case file is the structure-and-function diagram.

**Content rules for every case:**
- A science teacher checks every text before the case is released: the found text, the feedback, the why and why-not lines, and the case file.
- Medical texts give first aid and "see a doctor" advice only, never a diagnosis or treatment beyond first aid. The asthma case says to follow the student's asthma action plan and to get help if breathing doesn't improve.
- Climate and population figures appear only on source cards that name their source (for example PAGASA or PSA), its year and its link. The game shows no numbers without a source.

### 3.1 Game-day ACL (slice 1, in full)

**Patient:** Migo, 16. "Landed wrong after a rebound. Knee swollen, can't walk."

**Scene `knee`:**
- **Skin layer:** a front view of the right leg from mid-thigh to the foot.
  - Skin tone: one of Germ Smash's 8 skin tones, picked with `api.rng()` so a seeded game always shows the same tone.
  - Swelling: a soft red ellipse at the knee.
  - Shorts: a blue band at the top.
- **X-ray layer:**
  - a dark blue field;
  - the femur, tibia and fibula;
  - the two collateral ligaments in teal (intact);
  - the ACL in red, in two separated pieces (torn).
- **Regions:** thigh, knee, shin, foot.
- **Overlays for the treat step:**
  - an ice pack on the knee;
  - three wrap bands around the knee;
  - a pillow under the heel;
  - crutches beside the leg.

**Step 1, scan:**
- The target is the ACL at the centre of the knee. Its radius is 9% of the scene's height.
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

**Case file:**

| Part | Structure | Function |
|---|---|---|
| Femur | The long, strong thigh bone | Carries the body's weight down to the knee |
| Tibia | The shin bone | Carries the weight from the knee to the foot |
| ACL | A tough band of tissue inside the knee | Ties the femur to the tibia and stops the knee from sliding |
| Thigh muscles | The quadriceps at the front and the hamstrings at the back | Move the knee and hold it steady |

- **Chain of effects:** ACL tears → knee slides → thigh muscles can't steady it → walking fails.
- **Closing line:** "Migo is sent to the doctor. Many torn ACLs need surgery and months of physical therapy to make the knee muscles strong again."

## 4. Server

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

## 5. Pages

- **Gallery** (`student/games.html`): the Barangay Doc card shows "Rank: Nurse · 1 of 1 cases closed" from `cases.php`, instead of a best score.
- **Teacher Games page** (`teacher/games.html`) gets a **Cases** tab after Leaderboard and Badges:
  - It has a section picker.
  - The table has one row per student and one column per built case. Each cell shows 0–3 stars from the student's best score, or "–" if they haven't played the case.
  - Each case's column header has an Open switch (`role="switch"`). Flipping it saves straight away and shows a toast.
  - It has the same loading, empty and error-with-Retry states as the other tabs.
  - The address keeps the tab, as the other tabs do (`#cases`).
- **Badges tab:** the metric dropdown gains "Cases closed".

## 6. Art and sound

- **Scenes, tools and overlays** are drawn in code on the canvas, in a flat style using the Stage colors. Nothing is traced from another game.
- **Patient portraits:**
  - Blender renders of characters made with the MPFB2 add-on (MakeHuman for Blender).
  - MakeHuman states that the characters it exports are CC0. The builder confirms that licence before using them.
  - Each portrait is a 512×512 transparent `.webp`, lit like the other game renders, with varied natural skin tones.
  - Installing MPFB2 means a download, so it needs the user's OK first.
  - Until a portrait exists, a circle with the patient's initials stands in. Slice 1 can ship that way.
- **`card.webp`:** a 16:9 image for the gallery. It shows Migo's portrait, or his initials, over the knee scene.
- **Sounds:** from Kenney (CC0). The builder lists the chosen files for the user's OK before downloading them.
  - `scan`: the lens is near the target (Easy and Medium only)
  - `found`
  - `apply`: a right tool is used
  - `wrong`
  - `closed`: a short jingle when the case closes
  - Music is optional. Without it, the Music setting stays hidden.
- **Icons:** the Phosphor sprite only. Missing Phosphor icons are added to `interface.svg`.

## 7. Accessibility and phones

- **Keyboard:** every action works without a pointer.
  - The arrow keys move the lens, and Enter scans.
  - The tray buttons are real buttons.
  - The treat step's "Use on <target>" button applies the picked tool.
- **Announcements:** the feedback line and region changes are announced. The case file is a heading followed by a real table.
- **Reduce motion:** turns off the lens pulse and the found snap animation.
- **Small screens:** at 375×812 the page never scrolls sideways. The tray and the case file panel scroll inside themselves if their content is taller than the space.

## 8. Build order

1. **Slice 1:**
   - the engine and the `scan`, `chart` and `treat` steps;
   - the shell additions;
   - the server changes;
   - the gallery card and the teacher Cases tab;
   - the Game-day ACL case.
2. **Slice 2:** the `live` step, PE asthma attack, and Temperature check.
3. **Slice 3:** the `route` and `timeline` steps, Tired in class, and Vaccine day.
4. **Slice 4:** the `sort` step, School garden, Reef and mangrove, and source cards.
5. **Slice 5:** the `queue` step and Busy day, with its secondary sources.

For every slice:
- a science teacher checks the case texts before they are merged;
- the slice gets its own plan;
- the user checks it on `http://localhost/Anthropotomy`.

## 9. Testing

**Unit** (`tests/unit/barangay-doc.test.mjs`):
- **Scan:**
  - the hold time;
  - the lens and target radius at each level;
  - the keyboard moves the lens;
  - the region hit-test.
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

**Shell unit tests** (`tests/unit/game-shell.test.mjs`): the case list, `countdown: false`, when `#gameUi` is shown, `scoreLabel`, and when the distance shows.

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

**Browser** (`tests/browser.mjs`), on `play.html?game=barangay-doc&seed=1`:
- From the case list, play Game-day ACL on Easy:
  1. scan by dragging to the target, using `window.__doc`;
  2. chart a wrong answer, then the right one;
  3. treat with a wrong tool, then every right tool;
  4. open the case file and press Finish case;
  5. the save succeeds.
- A teacher preview posts nothing.
- After a teacher closes the case, the student sees "Not open yet".
- At 375×812 nothing scrolls sideways.
- The existing tests for the other three games still pass.

**Manual:**
- The user plays the ACL case on a phone and on a desktop, at each level.
- A science teacher reads the ACL texts.

## 10. Left to the builder

- The exact drawing of the knee scene and its overlays, within section 3.1.
- The CSS for the tray and the case list.
- How the tie-break query is written.
- Which Kenney sounds to use, with the user's OK.
- The scenes' coordinate system. Normalized coordinates (0–1) scaled to the canvas are suggested.
- The Phosphor icons for the kit tools. If none fits a tool, its name appears as text.
- Where the rank thresholds live. They should sit in `doc/engine.js`, and the gallery should import them from there, so the menu, case list and gallery always agree.
