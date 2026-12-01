# Male/Female button for the 3D explorer

Date: 2026-11-29. Approved by the user in conversation on 2026-11-29 ("Looks right").
Corrected while planning (2026-11-29): 10 male-body layer files stay unchanged (the earlier "12" counted wrong), the
NIH organs come as three single files instead of the 78 MB archive, the breasts come from the breast model already
downloaded, and the export helpers are loaded rather than moved.

Replaces the explorer part of `2026-11-27-female-body-mode-design.md` (female mode following the Female Reproductive
switch, female parts tagged inside the existing layer files). That design's other goals (ileum, caecum, the remaining
textbook gaps) are not part of this work.

## Intent

The explorer's body is Z-Anatomy's, which is male. The user wants a **Male | Female** button: Male shows every layer
male, Female shows every layer female. The male model must not change.

No openly licensed whole female body like Z-Anatomy exists (searched 2026-11-29: Z-Anatomy has no female version;
the NIH female set has no skull, ribs, arm bones, muscles or peripheral nerves; the Sketchfab female sculpts have no
organs and no named parts; complete female models are commercial). So Female mode keeps the Z-Anatomy body and swaps
in female versions of only the parts that differ by sex.

## Goals

1. A **Male | Female** button at the top of the systems list in the student and teacher explorers. It starts on
   Male on every visit.
2. Female mode shows, for every switched-on layer:

   | System | Hidden in Female mode | Shown in Female mode |
   |---|---|---|
   | Reproductive | the male reproductive layer | the female reproductive layer, now with both mammary glands (glands and ducts) |
   | Urinary | `za_urethra`, `za_urinary_bladder` | female urethra (about 4 cm), female urinary bladder |
   | Circulatory | `za_left_testicular_artery`, `za_left_testicular_vein`, `za_right_testicular_artery_r`, `za_right_testicular_vein`, `za_deep_artery_of_penis_l/_r`, `za_dorsal_artery_of_penis_l/_r`, `za_deep_dorsal_vein_of_penis`, `za_superficial_dorsal_veins_of_penis` | left and right ovarian arteries and veins, left and right uterine arteries and veins |
   | Skeletal | `za_hip_bone_l`, `za_hip_bone_r`, `za_sacrum`, `za_coccyx` | female hip bones, sacrum and coccyx, **only if they pass the fit test below**; otherwise skipped and reported |
   | Digestive, respiratory, lymphatic, endocrine, nervous, muscular | nothing | nothing (same in both bodies) |

3. Today's male view is unchanged. The 10 male-body layer files in `system_model/layers/` (every `.glb` except
   `reproductive-female.glb`) and `clusters.json` are byte-for-byte the same; `manifest.json` only gains entries.

## Non-goals

- A whole female body: height, proportions, skin, face, muscles and bones away from the pelvis stay Z-Anatomy's.
- Female pelvic floor muscles (no source found).
- Remembering the button choice between visits.
- Lessons, slide decks, quizzes, games and dashboard cards: they keep the two reproductive systems as they are.
- The ileum, caecum and other gaps from the 2026-11-27 design.

## Anti-goals (failure even if it technically works)

- Any change to the male view or to the 10 male-body layer files.
- A female part that floats, pokes through a bone, or leaves a visible gap where it meets a Z-Anatomy part.
- A gap on screen while the female files load or if they fail: male parts are hidden only after their female
  replacements are in place.
- A hidden part that can still be clicked, hovered, framed by the camera, or listed in a study section,
  or that comes back when the study tray closes.
- Female mode with every layer on drawing noticeably slower than Male mode.
- A source whose licence is not CC BY, CC BY-SA or CC0, or a source left uncredited.

## Approaches considered

- **A. Small female add-on files (chosen).** New files hold only the female parts and list the male parts they
  replace. The existing layer files are never re-exported.
- **B. Tag parts inside each layer.** The 2026-11-27 design. Rejected: the male files would be re-exported (about
  35 minutes in Blender) and change on disk.
- **C. A full female copy of every layer.** Rejected: duplicates about 15 MB of identical parts.

## Design

### What the user sees

- A two-button **Male | Female** control above the system switches. The pressed button is marked with
  `aria-pressed`.
- Only one reproductive switch is listed: "Reproductive System" in Male, "Female Reproductive System" in Female. If
  the reproductive layer is on when the body changes, it stays on and shows the other body's organs.
- The rule that blocks one reproductive switch while the other is on (`EXCLUSIVE`, `blockingSystem`, `blockerOf`) is
  deleted: the two switches are never listed together any more.
- Opening the explorer with `?system=reproductive-female` starts in Female.
- A teacher's hidden systems and the student preview behave as today in both bodies.

### Files

- New: `system_model/layers/urinary-female.glb`, `circulatory-female.glb` and, if the pelvis passes, `skeletal-female.glb`.
  Each holds only female parts, with the same part extras as the other layers (part id, name, description), and a
  scene extra `replaces`: the ids of the male parts it stands in for.
- Changed: `system_model/layers/reproductive-female.glb` gains the two mammary glands. This file is female-only.
- `manifest.json` gets entries for the new files like the other layers.
- A female part that is the same structure as a male one keeps its name (Urethra, Urinary bladder) and gets the
  female description. New part ids start with `fem_`.
- The add-on's URL is the system's model URL with `.glb` replaced by `-female.glb`, for the systems listed in one
  constant in `anatomy-layers-core.js`. No database change.

### Explorer

- The engine holds a body sex, `male` by default, and exposes `setBodySex(sex)`.
- In Female mode, a switched-on system with an add-on (including one switched on later, or still loading when the
  body changed) loads it (once; it stays loaded) into the same layer root, so
  its parts belong to that system for part cards, study sections and quizzes. Once it is in place, the parts
  in `replaces` are hidden. Male mode hides the add-on's parts and shows the replaced ones again.
- Switching bodies after the first load only changes visibility, so it is instant. Hidden parts are not drawn by
  three.js and are skipped by picking (measured: with every layer on, Female mode hides about 29,000 of 2.8 million
  triangles and adds about as many).
- If an add-on fails to load, the male parts stay visible and the system's status line says the female parts could
  not load.
- Hidden parts are skipped by picking, hover, camera framing, the study tray and study sections (the explorer has no
  part search, so there is nothing to hide there). The study
  tray restores only the parts it hid itself. If the focused or hovered part becomes hidden, focus and hover clear.
- Which parts show for a body sex is one pure function in `anatomy-layers-core.js`, with a unit test next to the
  existing ones in `tests/unit/`.

### Sources and fitting

- **NIH HuBMAP Human Reference Atlas, Visible Human Female** (CC BY 4.0), three single-organ files from
  `cdn.humanatlas.io/digital-objects/ref-organ/` (about 20 MB in all, instead of the 78 MB whole-body archive):
  `pelvis-female/v1.3` (1.6 MB), `urinary-bladder-female/v1.2` (0.77 MB), `blood-vasculature-female/v1.3` (17.9 MB).
  Download needs the user's OK at that step. Used for: the female pelvis (hip bones, sacrum, coccyx), urinary bladder,
  uterine arteries and veins. Credit: Browne, Schlehlein, Herr, Quardokus, Bueckle, Börner, HuBMAP CCF 3D Reference
  Object Library.
- **Human Female Breast Anatomy** (docjana, CC BY, already downloaded to `system_model/sources/breast/`): the mammary
  glands and ducts, one breast mirrored for the other side. Chosen over the NIH glands (38 MB) because it includes its
  own pectoral muscle, which is fitted onto Z-Anatomy's pectoralis major; the NIH glands have nothing in Z-Anatomy to
  fit against.
- **Bony Pelvis, Supply, Organs from MRI** (audreybyrd, CC BY, already downloaded to `system_model/sources/pelvis_mri/`):
  the female urethra, cut from its bladder.
- **Ovarian arteries and veins:** the Z-Anatomy testicular vessels' path down to the pelvic brim, continued as a
  smooth tube of the same radius along the suspensory ligament to the ovary.
- Parts are fitted with the similarity fit `tools/blender/export_female_reproductive.py` uses (onto the matching
  Z-Anatomy structures, then pushed clear of bones). The new export script loads those helpers from that file the way
  it already loads `export_layers.py`, so no code moves. Each source gets
  `tools/blender/sources/<name>/README.md` (title, author, link, licence, what is used, what the export changes).
- **Pelvis fit test.** The female pelvis is kept only if, with the skeletal, muscular, nervous and circulatory layers
  on, it meets the Z-Anatomy L5 vertebra, both femoral heads, the hip joint capsules, the sacro-iliac and pubic
  ligaments, the pubic symphysis and the pelvic floor muscles with no visible gap or overlap. The female bladder must
  meet the Z-Anatomy ureters the same way.

## Testing

- Unit test for the pure "which parts show" function.
- `git diff --stat` shows no change to the 10 male-body layer files or `clusters.json`.
- On localhost, each system in both bodies: female parts in place, no gaps, hidden parts not clickable
  or listed; switching with every layer on; the reproductive switch swapping when the body changes.
- With every layer on, turning the model in Male and in Female feels equally smooth (compare frame times).

## Left to the builder

- Which HRA mesh becomes which part, the fit landmarks per part, and cut planes where a mesh merges structures.
- Tube radius and path details for the ovarian vessels.
- Part descriptions for the new parts, in the style of the existing ones.
- The look of the Male | Female control, using the explorer's existing styles and Phosphor icons only.

## Addendum, 2026-12-01: female proportions by warping the body

The NIH female pelvis failed its fit test (2026-11-29: 6 to 35 mm gaps to Z-Anatomy's femurs, spine, ligaments and
muscles), so the skeleton first stayed male. The user then asked to test, and build, a warp instead (2026-11-30, "test
the warp on the pelvis first"; 2026-12-01, "continue").

- `tools/blender/female_warp.py` builds one thin-plate-spline space warp from the exported layer files: Z-Anatomy's hip
  bones, sacrum and coccyx are pulled onto the NIH female pelvis, while anchors keep the trunk above L3, the legs below
  mid-thigh and the arms in place. Smoothing 0.15 was chosen from a sweep: no folded part, all 206 parts touching the
  pelvis within 1.5 mm, pelvis 253 x 144 x 179 mm (female 256 x 149 x 171, male 270 x 151 x 215).
- Every layer's female add-on now also holds warped copies of that layer's parts the warp moves (`fem_<name>`, each
  replacing the male part it was made from); new add-ons appear for the systems that had none (skeletal, muscular,
  nervous, digestive, lymphatic). The female-only parts and the female reproductive layer are warped the same way, so
  every join they had is kept.
- Nothing changes in the explorer: the add-on mechanism and the API's `female_model_url` already cover any system.

## Addendum 2026-12-01 (2): the whole female body, one file per body

The user picked "Female Body Muscular System - Anatomy Study" (Ruslan Gadzhiev, Sketchfab, CC BY) as the female muscular
system, with the colour of "2284_LEGROSCOLLARDFloriane_FemaleMuscle" (HEPL3D) for the muscles in both bodies, and asked
for the breasts to come out of the female reproductive layer and for the toggle to read just "Reproductive System".

- The Sketchfab model is one sculpted mesh with no named muscles, so it only gives the shape: `female_warp.py` now pulls
  the outer surface of Z-Anatomy's muscles onto it (scaled to the same height), keeps the pelvis on the NIH female pelvis,
  holds the head, and moves each hand and foot with its forearm or shin. Surface smoothing 0.5: no folded part, all 206
  pelvis joins within 1.5 mm.
- Every part now moves, so each `<system>-female.glb` is the whole system (same part ids, plus the female-only parts) and
  the viewer loads it in place of the male layer instead of adding it on top. On a switch the old body stays on screen
  until the other has arrived. `export_female_addons.py` became `export_female_layers.py`.

## Addendum 2026-12-01 (3): the head takes the female shape too

The user asked for the head to be shaped as well. `female_warp.py` no longer holds the head bones as anchors: the outer
surface of the head and neck goes onto the model like the rest of the body. Same checks as before: no folded part, all
206 pelvis joins within 1.5 mm (worst 1.45 mm), body surface 2.4 mm off the model (median). The skull and jaw come out a
little narrower and smaller, so the neck no longer widens under a man-sized head.
