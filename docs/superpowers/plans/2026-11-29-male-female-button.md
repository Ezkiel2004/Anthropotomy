# Male/Female Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Male | Female button in the 3D explorer. Female mode swaps in female urinary, circulatory, pelvis and breast parts, and the male model files stay untouched.

**Architecture:** Female parts live in small add-on GLBs (`<system>-female.glb`) beside the existing layers. Each female part carries the extras `sex: "female"` and `replaces: [male part ids]`. The engine keeps a body sex, loads a layer's add-on into that layer's root, tags the replaced male parts `sex: "male"`, and sets each part's `visible` from one pure rule. The explorer adds the button, lists only the chosen body's reproductive switch, and deletes the old rule that blocked one reproductive switch while the other was on.

**Tech Stack:** Three.js r128 (vendored), plain browser JS and ES modules, Node `node:test`, playwright-core (already in `landing-src/node_modules`) with the installed Chrome, Blender 5.2 headless Python.

**Spec:** `docs/superpowers/specs/2026-11-29-male-female-button-design.md`

## Global Constraints

- These files stay byte-for-byte the same: the 10 male-body layer files in `system_model/layers/` (circulatory, digestive, endocrine, lymphatic, muscular, nervous, reproductive, respiratory, skeletal and urinary `.glb`) and `clusters.json`. `manifest.json` only gains entries, apart from the `reproductive-female` entry in Task 7.
- Sources: CC BY, CC BY-SA or CC0 only, each credited in `tools/blender/sources/<name>/README.md` (title, author, link, licence, what is used, what the export changes).
- Ask the user before every download, giving the file name, source and size.
- Female part ids start with `fem_`. Every add-on part has the extras `sex: "female"` and `replaces: [...]`, and its `system_id` is the system it belongs to (`urinary`, `circulatory` or `skeletal`).
- Join tolerance: 1.5 mm (the largest export tolerance in `manifest.json`). No more than 2% of a part may lie inside a bone or organ it touches.
- Blender: `D:/blender.exe -b --factory-startup "D:/Capstone_Model_Backup/Z-Anatomy.blend" --python-expr "p=r'C:/xampp/htdocs/Anthropotomy/tools/blender/<script>.py'; g={'__name__':'__main__','__file__':p,<globals>}; exec(compile(open(p,encoding='utf-8').read(),p,'exec'),g)"`. Run one headless Blender at a time (the machine has 8 GB of RAM) and never save the .blend file.
- UI copy: buttons "Male" and "Female"; group label "Body"; status "Female parts couldn't load"; announcement "Showing the female body." or "Showing the male body.".
- Cache-buster for every changed browser asset: `?v=20261129-body1` (Task 5 and Task 6 bump the core file to `-body2` and `-body3`).
- Icons: the Phosphor sprite only; no emoji.
- Commits: stage only the task's files. The working tree has unrelated user changes (`landing-src/scripts/render-hero.mjs`, `uploads/images/*`, `id.docx`, `screenshots/`) that must not be staged. Titles end with ` (2026-11-29)`, messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, and each task is pushed to `origin main`.

## Review Focus

1. **Body switched while a layer is still downloading:** expect one add-on in the scene and the male parts hidden once it lands (Task 3 check 5).
2. **Body switched with a part focused or the study tray open:** the tray closes, focus clears if its part is now hidden, and no hidden part comes back (Task 3 check 7).
3. **Male → Female → Male before the add-on arrives:** the view ends male, with the female parts hidden when they land (Task 3 check 6).
4. **Add-on missing or failing (404), or a lesson that swaps in its own model URL:** the male parts stay, the status says "Female parts couldn't load", and a non-layer URL never requests an add-on (Task 1 `femaleAddonUrl` test, Task 3 check 8).
5. **A layer switched off and on again in Female mode** (switching off disposes it): the base and add-on reload together, and the male parts are already hidden when the layer turns ready (Task 3 check 9).

---

### Task 1: Body-sex helpers in the layers core

**Files:**
- Modify: `assets/js/anatomy-layers-core.js` (helpers next to `blockingSystem`, add to the returned object)
- Test: `tests/unit/anatomy-layers-core.test.mjs`

**Interfaces:**
- Produces:
  - `REPRODUCTIVE = {male: 'reproductive', female: 'reproductive-female'}`
  - `FEMALE_ADDONS = ['urinary']`: system ids with an add-on file. Task 5 and Task 6 append to it.
  - `femaleAddonUrl(system: {id, modelUrl}) -> string | null`: replaces `layers/<id>.glb` at the end of `modelUrl` with `layers/<id>-female.glb`. Returns null when `id` is not in `FEMALE_ADDONS` or the URL does not end that way.
  - `shownFor(userData: object, sex: 'male' | 'female') -> boolean`: true when `userData.sex` is unset or equals `sex`.
  - `bodySystems(systems: Array<{id}>, sex) -> Array`: the list without the other body's reproductive system, order kept.
  - `pickPart` skips parts with `visible === false`, even the focused one.
  - `toggleStatus(system, state, blockerName)` returns "Female parts couldn't load" when `state.addonStatus === 'error'`, checked after the base layer's loading and error states.

- [ ] **Step 1: Write the failing tests**

```js
test('femaleAddonUrl points a layered system at its female add-on', () => {
    assert.equal(core.femaleAddonUrl({id: 'urinary', modelUrl: '../system_model/layers/urinary.glb'}), '../system_model/layers/urinary-female.glb');
    assert.equal(core.femaleAddonUrl({id: 'digestive', modelUrl: '../system_model/layers/digestive.glb'}), null);
    assert.equal(core.femaleAddonUrl({id: 'urinary', modelUrl: '../uploads/models/kidney.glb'}), null, 'a lesson or uploaded model has no add-on');
    assert.equal(core.femaleAddonUrl({id: 'urinary', modelUrl: null}), null);
});
test('shownFor shows untagged parts in both bodies and tagged parts in their own', () => {
    assert.equal(core.shownFor({}, 'male'), true);
    assert.equal(core.shownFor({}, 'female'), true);
    assert.equal(core.shownFor({sex: 'female'}, 'male'), false);
    assert.equal(core.shownFor({sex: 'female'}, 'female'), true);
    assert.equal(core.shownFor({sex: 'male'}, 'female'), false);
});
test('bodySystems lists only the chosen body\'s reproductive system', () => {
    const systems = ['skeletal', 'reproductive', 'reproductive-female', 'urinary'].map(id => ({id}));
    assert.deepEqual(core.bodySystems(systems, 'male').map(s => s.id), ['skeletal', 'reproductive', 'urinary']);
    assert.deepEqual(core.bodySystems(systems, 'female').map(s => s.id), ['skeletal', 'reproductive-female', 'urinary']);
});
test('pickPart never picks a hidden part', () => {
    const hidden = Object.assign(node({part_id: 'za_urethra'}), {visible: false}), shown = node({part_id: 'fem_urethra'});
    assert.equal(core.pickPart([{object: hidden}, {object: shown}], null), shown);
    assert.equal(core.pickPart([{object: hidden}], 'za_urethra'), null, 'not even when it is the focused part');
});
```
Add to the `toggleStatus` test:
```js
assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'ready', addonStatus: 'error'}), "Female parts couldn't load");
assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'error', addonStatus: 'error'}), "Couldn't load — select to retry");
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test tests/unit/anatomy-layers-core.test.mjs`
Expected: FAIL (`core.femaleAddonUrl is not a function` and so on).

- [ ] **Step 3: Implement the helpers listed under Interfaces in `assets/js/anatomy-layers-core.js`**

- [ ] **Step 4: Run all unit tests**

Run: `node --test "tests/unit/*.test.mjs"`
Expected: PASS, including the existing `blockingSystem` test (it is deleted in Task 4).

- [ ] **Step 5: Commit and push**: `Layers core: body-sex helpers for the female add-ons (2026-11-29)`

---

### Task 2: NIH sources and `urinary-female.glb`

**Files:**
- Create: `tools/blender/export_female_addons.py`
- Create: `tools/blender/sources/hra_vh_female/README.md`, `tools/blender/sources/pelvis_mri/README.md`
- Create (export output): `system_model/layers/urinary-female.glb`
- Modify (export output): `system_model/layers/manifest.json`
- Modify: `tests/layers-asset.mjs`

**Interfaces:**
- Consumes: from `export_layers.py`, `tag_part`, `export_temps`, `definition`, `glb_triangles`, `write_manifest` and `system_parts`, loaded the way `load_layer_tools()` does it. From `export_female_reproductive.py`, `mesh_points`, `fit_pelvis`, `evaluated_tree`, `inside_share`, `settle`, `bake`, `new_part` and `cut_part`, loaded the same way under a name other than `__main__` (this is the spec's shared module; nothing is moved).
- Produces:
  - Script global `FEMALE_ADDON_SYSTEMS`: a comma list such as `"urinary"`, the same pattern as `LAYER_EXPORT_SYSTEMS`.
  - `fit_hra() -> Matrix`: the similarity transform from the HRA pelvis (`3d-vh-f-pelvis.glb`) onto Z-Anatomy's `FIT_TARGET` bones, from `fit_pelvis`. Tasks 5 and 6 reuse it.
  - `attach(points: ndarray, index: int, target: Vector, radius: float) -> ndarray`: moves `points[index]` onto `target` and every point within `radius` of it by the same offset × `(1 - d / radius) ** 2`. Used for the ureter and urethra joins.
  - `tag_female(obj, pid, code, name, replaces)`: calls `tag_part` with `FEMALE_TEXT[pid]` as the description, then sets `obj["sex"] = "female"` and `obj["replaces"] = list(replaces)`.
  - A manifest entry `urinary-female`: `{file, system: "urinary", parts, triangles, bytes, described, source_triangles, fit_median_mm, gaps_mm}`.
  - Parts (each part uses the material of the Z-Anatomy object it replaces):

    | part_id | name | replaces |
    |---|---|---|
    | `fem_urethra` | Urethra | `za_urethra` |
    | `fem_urinary_bladder` | Urinary bladder | `za_urinary_bladder` |

- [ ] **Step 1: Ask the user to approve the download**, then save the three files into `system_model/sources/hra_vh_female/` (already ignored by Git through `system_model/sources/`). All come from the HuBMAP Human Reference Atlas, CC BY 4.0, at `https://cdn.humanatlas.io/digital-objects/ref-organ/`:
  - `pelvis-female/v1.3/assets/3d-vh-f-pelvis.glb` (1.6 MB)
  - `urinary-bladder-female/v1.2/assets/3d-vh-f-urinary-bladder.glb` (0.77 MB)
  - `blood-vasculature-female/v1.3/assets/3d-vh-f-blood-vasculature.glb` (17.9 MB; used in Task 5)

- [ ] **Step 2: Make the asset check accept add-ons, and see it fail for the missing file**

In `tests/layers-asset.mjs`, the `system_id` assertion compares against `entry.system || code`.
Run: `node tests/layers-asset.mjs` → PASS (the existing entries are unchanged).
Run: `node tests/layers-asset.mjs urinary-female` → FAIL with "At least one layer was checked".

- [ ] **Step 3: Inspect the sources**

With a short Blender MCP call or a headless print, list the mesh names, scale and axes of the HRA pelvis and bladder files and of `system_model/sources/pelvis_mri/scene.gltf`. In the MRI model, find the bladder-with-urethra mesh and its pelvis meshes. Write the names into the script's constants.

- [ ] **Step 4: Write `export_female_addons.py` for urinary**

Start with a docstring in the style of `export_female_reproductive.py` (sources, how to run, what it does). The decisions:
- Import the sources and `system_model/layers/reproductive-female.glb` (as obstacles only) into a temporary collection, then `bake` every mesh.
- Bladder: join every mesh of the HRA bladder file into one part and move it by `fit_hra()`.
- Urethra: fit the MRI pelvis bones onto `FIT_TARGET` with `fit_pelvis`. Cut the bladder-with-urethra mesh with `cut_part` at a plane through the bladder neck (`URETHRA_CUT`, point and normal in the source's coordinates, picked from the inspection like `UTERUS_CUT`) and keep the part below the plane.
- Ureter joins: for each of Z-Anatomy's left and right ureters, U is its lowest vertex and B the bladder vertex nearest U. Apply `attach(bladder, B, U, 0.020)`.
- Urethra join: apply `attach(urethra, top vertex, nearest bladder vertex, 0.6 × urethra length)`.
- Then `settle` both parts out of the obstacles: `Hip bone.l` and `Hip bone.r` (medial), the pubic symphysis (pushed back, `(0, 1, 0)`), and the imported `Vagina` and `Uterus` (pushed forward, `(0, -1, 0)`).
- Gates: raise `RuntimeError` before anything is exported if any of these fails:
  - each ureter's lowest vertex is within 1.5 mm of the bladder surface;
  - the urethra's top is within 1.5 mm of the bladder;
  - no more than 2% of the bladder lies inside the vagina, the uterus or a hip bone (`inside_share`).

  Record the gaps in `gaps_mm`.
- `FEMALE_TEXT`: a female description for each part, in the style of the Z-Anatomy definitions. The female urethra is about 4 cm long and opens into the vestibule between the clitoris and the vagina. The female bladder lies in front of the vagina and below the uterus.
- Export with `export_temps(temps, path, window, view_layer, reduce=True, textured=False)`. Write the manifest entry, then clean up as `export()` in `export_female_reproductive.py` does (remove the imported datablocks, restore the selection).

- [ ] **Step 5: Run the export**

Run the Blender command from Global Constraints with `'FEMALE_ADDON_SYSTEMS':'urinary'`.
Expected: `[layers] urinary-female: 2 parts, …`, and no gate error.

- [ ] **Step 6: Verify**

Run: `node tests/layers-asset.mjs urinary-female` → `urinary-female: 2 parts, … OK`.
Run: `git status --short system_model/layers` → only `manifest.json` modified and `urinary-female.glb` new. `git diff system_model/layers/manifest.json` adds the `urinary-female` key only.

- [ ] **Step 7: Write the two credit READMEs** (HRA: the citation from the spec. MRI pelvis: "Bony Pelvis, Supply, Organs from MRI", audreybyrd, Sketchfab `8c12064abe744fc7b13fe9aded2d4b02`, CC BY. Each says what is used and what the export changes.)

- [ ] **Step 8: Commit and push**: `Urinary layer: female urethra and bladder as an add-on file (2026-11-29)`

---

### Task 3: Engine body sex

**Files:**
- Modify: `assets/js/model-viewer.js` (layers section, `partAt` and `pointerAnchor`)
- Modify: `assets/js/explorer/viewer.js`
- Create: `tests/female-mode.mjs`

**Interfaces:**
- Consumes: Task 1's `femaleAddonUrl`, `shownFor` and the hidden-part rule in `pickPart`; Task 2's parts `fem_urethra` and `fem_urinary_bladder`, which replace `za_urethra` and `za_urinary_bladder`.
- Produces:
  - `AnatomyViewer.bodySex`: `'male'` (default) or `'female'`.
  - `AnatomyViewer.setBodySex(sex) -> Promise<void>`: resolves when every add-on it started has loaded or failed.
  - Layer state gains `system`, `addon` (Object3D or null), `addonStatus` (null, `'loading'`, `'ready'` or `'error'`) and `addonLoading` (Promise or null).
  - `viewer.js` exports `setBodySex(sex)` (resolves at once before init) and `bodySex()`.

The decisions:
- `setLayerVisible` stores `layer.system = system`.
- `fetchGltf(url, onProgress) -> Promise<gltf>` wraps `this.loader.load`, and both loaders below use it.
- `loadLayer`: in Female mode, when `femaleAddonUrl(system)` is set, start the add-on download at the same time as the base. Adopt the base, then the add-on, and only then set `status = 'ready'`. If the add-on fails, the base is still ready and `addonStatus` is `'error'`.
- `adoptLayer`'s per-node setup (base material, legacy structure, part registration, `matrixAutoUpdate`) moves into `registerParts(layer, system, root, layered)`, which `adoptAddon` also uses.
- `adoptAddon(layer, root)`:
  - If the layer was disposed or has no root, dispose `root`.
  - Otherwise: `applySystemLooks(root, layer.id)`; `registerParts`; for every id in each new part's `userData.replaces`, set `layer.parts.get(id).userData.sex = 'male'`; `layer.root.add(root)`, then `root.updateMatrixWorld(true)`; `layer.addon = root`; `addonStatus = 'ready'`; `applySex(layer)`; apply ghost materials if a part is focused.
- `applySex(layer)`: sets each part's `visible = shownFor(part.userData, this.bodySex)`. If the focused or hovered part is now hidden, it calls `clearFocus()` or `setHover(null)`.
- `setBodySex(sex)`:
  - No-op for the current sex.
  - Otherwise set `bodySex`, then `closeTray(true)`.
  - For each layer with a root: in Male, an `'error'` add-on status goes back to null so the next switch retries; `applySex(layer)`; in Female, start `loadAddon(layer)` unless the add-on is loaded or loading.
  - Return `Promise.all` of the loads it started.
- If the body changes back while an add-on is downloading, it is still adopted and `applySex` hides its parts. No special case.
- `pointerAnchor` uses the first hit whose `resolvePart(hit.object)?.visible !== false`. `disposeLayer` is unchanged, because the add-on is a child of `layer.root`.

- [ ] **Step 1: Write the failing check `tests/female-mode.mjs`**

It launches playwright-core from `landing-src/node_modules` with `executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'`, opens `http://localhost/Anthropotomy/tests/layers-harness.html` (XAMPP Apache must be running) and drives `AnatomyViewer` with `U = {id: 'urinary', name: 'Urinary System', modelUrl: '../system_model/layers/urinary.glb', structures: []}`. It counts requests for `urinary-female.glb`. Assertions, in order:
1. With urinary on in Male: `parts.get('za_urethra').visible === true`, there is no `fem_urethra`, and `addonStatus === null`.
2. After `await setBodySex('female')`: `fem_urethra` and `fem_urinary_bladder` are visible, `za_urethra.visible === false`, and `addonStatus === 'ready'`.
3. `partAt` at the screen point of `za_urethra`'s centre never returns `za_urethra`.
4. After `setBodySex('male')` and then `'female'`: the male parts were visible in between, and the add-on was requested exactly once in total.
5. `disposeLayer('urinary')`, then `setLayerVisible(U, true)` followed at once by `setBodySex('female')` with no await in between. Once settled: exactly one add-on root under `layer.root`, and `za_urethra` hidden.
6. From Male with the layer reloaded: `setBodySex('female')` then `setBodySex('male')` with no await. Once settled: `za_*` visible, `fem_*` hidden.
7. `openTray([parts.get('za_urinary_bladder')], ['Urinary bladder'])`, then `await setBodySex('female')`: `AnatomyViewer.tray === null` and `za_urinary_bladder.visible === false`.
8. In a fresh page with `page.route('**/urinary-female.glb', r => r.fulfill({status: 404}))`: Female plus urinary on gives `addonStatus === 'error'`, `za_urethra` visible, and `AnatomyLayersCore.toggleStatus(U, layerState('urinary'))` equal to "Female parts couldn't load".
9. In Female: `disposeLayer` then `await setLayerVisible(U, true)`. Right after it resolves, `za_urethra.visible === false` and `fem_urethra.visible === true`.

The script exits non-zero on the first failed assertion and prints `female mode: 9 checks OK` at the end.

- [ ] **Step 2: Run it and see it fail**

Run: `node tests/female-mode.mjs`
Expected: FAIL at check 2 (`setBodySex is not a function`).

- [ ] **Step 3: Implement the engine decisions above in `model-viewer.js`**, and the two exports in `viewer.js`.

- [ ] **Step 4: Run the check and the unit tests**

Run: `node tests/female-mode.mjs` → `female mode: 9 checks OK`
Run: `node --test "tests/unit/*.test.mjs"` → PASS

- [ ] **Step 5: Commit and push**: `Viewer: Female mode loads add-on parts and hides the male parts they replace (2026-11-29)`

---

### Task 4: Male | Female control in the explorer

**Files:**
- Modify: `student/anatomy.html`, `teacher/anatomy.html` (markup and cache-busters)
- Modify: `assets/css/explorer.css`
- Modify: `assets/js/explorer/main.js`
- Modify: `assets/js/anatomy-layers-core.js` and `tests/unit/anatomy-layers-core.test.mjs` (delete the blocking rule)
- Modify: `README.md` (explorer section)

**Interfaces:**
- Consumes: Task 1's `REPRODUCTIVE`, `bodySystems` and `shownFor`; Task 3's `viewer.setBodySex` and `viewer.bodySex`.
- Produces: `toggleStatus(system, state)` with no third parameter.

- [ ] **Step 1: Delete the blocking rule's tests and make the unit tests the target**

Delete the `blockingSystem keeps the male and female…` test and the two `blockerName` assertions in the `toggleStatus` test. Add `assert.equal(core.blockingSystem, undefined)`.
Run: `node --test tests/unit/anatomy-layers-core.test.mjs` → FAIL (the function still exists).

- [ ] **Step 2: Delete `EXCLUSIVE`, `blockingSystem` and `toggleStatus`'s `blockerName`** from the core.
Run the unit tests → PASS.

- [ ] **Step 3: Markup**

In both pages, between `#systemsToggle` and `.systems-menu__body`:
```html
<div class="body-sex" role="group" aria-label="Body">
  <button type="button" class="body-sex__btn" data-sex="male" aria-pressed="true">Male</button>
  <button type="button" class="body-sex__btn" data-sex="female" aria-pressed="false">Female</button>
</div>
```
It stays visible while the list is collapsed. Bump `explorer.css`, `anatomy-layers-core.js`, `model-viewer.js` and `explorer/main.js` to `?v=20261129-body1` in both pages, and the `./viewer.js?v=` import in `main.js`.

- [ ] **Step 4: CSS**

In `assets/css/explorer.css`, `.body-sex` is a two-button pill track: a margin of `0 6px 6px`, background `rgba(255, 255, 255, .08)`, radius 8px, `flex: none`. Each button takes half the width, is at least 36px tall and uses the chip font. A pressed button matches `.tool-btn[aria-pressed="true"]`. The focus outline matches `.system-chip:focus-visible`. Delete the three `.system-chip[aria-disabled="true"]` rules and their comment.

- [ ] **Step 5: `main.js`**

- Add `let bodySex = 'male'`. At start-up, set it to `'female'` when `params.get('system') === AnatomyLayersCore.REPRODUCTIVE.female`. Call `await viewer.setBodySex(bodySex)` right after `viewer.init`, and sync the buttons' `aria-pressed`.
- `renderChipList()`: `chipBox.replaceChildren(...AnatomyLayersCore.bodySystems(AnatomyData.systems, bodySex).map(createChip))`. It replaces the start-up `replaceChildren`.
- `setBody(sex)` runs in this order:
  1. Return for the current sex. Otherwise set `bodySex` and the buttons' `aria-pressed`.
  2. Let `other` be the other body's `REPRODUCTIVE` id and `mine` this body's. Note `wasOn = enabledOrder.includes(other)`. If it was on, `disableSystem(other)`.
  3. `renderChipList()`; `const swapping = viewer.setBodySex(sex)`.
  4. Let `target = AnatomyData.getSystem(mine)`, which is null when the student preview hides it. If `wasOn && target`, `await toggleSystem(target)`. Else, if `contextSystem?.id === other && target`, `await setContext(target)`.
  5. `announce(\`Showing the ${sex} body.\`)`, `renderAll()`, `await swapping`, `renderAll()`.
- Clicking a `.body-sex__btn` calls `setBody(button.dataset.sex)`.
- Delete `blockerOf`, its use in `renderChip` and the blocker branch in `toggleSystem`. `renderChip` calls `toggleStatus(system, state)` and no longer sets `aria-disabled`.
- `pickCluster`: `all = [...layer.parts.values()].filter(p => AnatomyLayersCore.shownFor(p.userData, viewer.bodySex()))`.

- [ ] **Step 6: Check syntax and run the unit tests**

Run: `node tests/check-syntax.mjs` → no syntax errors.
Run: `node --test "tests/unit/*.test.mjs"` → PASS.

- [ ] **Step 7: Check it in the browser on localhost**

Sign in on `http://localhost/Anthropotomy` as a throwaway local student created with PHP CLI (deleted afterwards with its foreign-key rows, see the memory note) or as the demo student in `demo users account.txt`, then open `student/anatomy.html`. Expected:
- The button shows Male pressed, and the list shows "Reproductive System" only.
- Switching on Reproductive and urinary, then pressing Female, swaps in the female organs and the female urethra and bladder, and the list shows "Female Reproductive System".
- Male swaps back.
- `?system=reproductive-female` opens with Female pressed.
- The urinary Study by section lists the female parts in Female mode.

- [ ] **Step 8: README**

Add one paragraph to the explorer section: the Male | Female button, the female add-on files and what they replace, and that `node tests/female-mode.mjs` checks the engine side.

- [ ] **Step 9: Commit and push**: `Explorer: Male | Female button; one reproductive switch per body (2026-11-29)`

---

### Task 5: `circulatory-female.glb`

**Files:**
- Modify: `tools/blender/export_female_addons.py` (circulatory)
- Create/modify (export output): `system_model/layers/circulatory-female.glb`, `manifest.json`
- Modify: `assets/js/anatomy-layers-core.js` (`FEMALE_ADDONS = ['urinary', 'circulatory']`), `tests/unit/anatomy-layers-core.test.mjs`, `tests/female-mode.mjs`, both anatomy pages (core `?v=20261129-body2`)

**Interfaces:**
- Consumes: Task 2's `fit_hra()`, `attach()`, `tag_female()` and the HRA blood vasculature file.
- Produces these parts. Arteries use the material of `Left testicular artery`; veins use `Left testicular vein`.

  | part_id | name | replaces |
  |---|---|---|
  | `fem_ovarian_artery_l` | Ovarian artery (left) | `za_left_testicular_artery` |
  | `fem_ovarian_artery_r` | Ovarian artery (right) | `za_right_testicular_artery_r` |
  | `fem_ovarian_vein_l` | Ovarian vein (left) | `za_left_testicular_vein` |
  | `fem_ovarian_vein_r` | Ovarian vein (right) | `za_right_testicular_vein` |
  | `fem_uterine_artery_l` | Uterine artery (left) | `za_deep_artery_of_penis_l`, `za_dorsal_artery_of_penis_l` |
  | `fem_uterine_artery_r` | Uterine artery (right) | `za_deep_artery_of_penis_r`, `za_dorsal_artery_of_penis_r` |
  | `fem_uterine_vein_l` | Uterine vein (left) | `za_deep_dorsal_vein_of_penis` |
  | `fem_uterine_vein_r` | Uterine vein (right) | `za_superficial_dorsal_veins_of_penis` |

- [ ] **Step 1: Add the failing tests**

In the `femaleAddonUrl` test: `assert.equal(core.femaleAddonUrl({id: 'circulatory', modelUrl: '../system_model/layers/circulatory.glb'}), '../system_model/layers/circulatory-female.glb')`. In `female-mode.mjs`, a check 10: circulatory in Female hides `za_left_testicular_artery` and shows `fem_ovarian_artery_l`. Run both → FAIL.

- [ ] **Step 2: Ovarian vessels**

For each testicular artery and vein, find where it passes closest to the external iliac artery of its side and cut it there with `cut_part`, keeping the part above. Continue it as a Blender curve tube to the ovary's upper pole (the highest vertex of `Ovary (left)` or `Ovary (right)` from the imported `reproductive-female.glb`; +X is the body's left). The curve runs through the cut point, two points that arc laterally over the pelvic brim, and the upper pole. Its bevel radius is the median distance of the kept vessel's last 20 mm of vertices to their centre line. Join the tube to the kept vessel as one part.

- [ ] **Step 3: Uterine vessels**

Take the HRA meshes for the left and right uterine arteries and veins from `3d-vh-f-blood-vasculature.glb` and move them by `fit_hra()`. Then join the ends:
- d0 is the offset that takes the proximal end (the vertex nearest Z-Anatomy's internal iliac artery or vein of that side) onto that vessel's nearest surface point.
- d1 is the offset that takes the distal end (the vertex nearest the imported `Uterus`) onto the uterus's nearest surface point.
- Every vertex moves by `(1 - t) * d0 + t * d1`, where t is its position along the vessel's main axis, from 0 at the proximal end to 1 at the distal end.

- [ ] **Step 4: Gates and export**

Raise before exporting if any of these fails:
- every join is within 1.5 mm (the cut point to the tube start, the tube end to the ovary surface, both ends of each uterine vessel to their targets);
- no vessel lies more than 2% inside a hip bone.

Run with `'FEMALE_ADDON_SYSTEMS':'circulatory'`.

- [ ] **Step 5: Implement `FEMALE_ADDONS` and bump the core cache-buster**, then verify:

Run: `node --test "tests/unit/*.test.mjs"`, `node tests/layers-asset.mjs circulatory-female`, `node tests/female-mode.mjs` → all PASS.
Run: `git status --short system_model/layers` → only `manifest.json` modified and the new file added.

- [ ] **Step 6: Commit and push**: `Circulatory layer: ovarian and uterine vessels as a female add-on (2026-11-29)`

---

### Task 6: Female pelvis fit test, then `skeletal-female.glb` or a recorded skip

**Files:**
- Modify: `tools/blender/export_female_addons.py` (skeletal)
- Modify: `tools/blender/sources/hra_vh_female/README.md` (the fit result)
- If the pelvis passes: `skeletal-female.glb`, `manifest.json`, core `FEMALE_ADDONS` plus `'skeletal'` (`?v=20261129-body3`), the unit test and `female-mode.mjs` (check 11)

**Interfaces:**
- Consumes: Task 2's `fit_hra()` and `tag_female()`; `system_parts(code)` from `export_layers.py`.
- Produces these parts (materials from the replaced bones):

  | part_id | name | replaces |
  |---|---|---|
  | `fem_hip_bone_l` | Hip bone (left) | `za_hip_bone_l` |
  | `fem_hip_bone_r` | Hip bone (right) | `za_hip_bone_r` |
  | `fem_sacrum` | Sacrum | `za_sacrum` |
  | `fem_coccyx` | Coccyx | `za_coccyx` |

  Each hip bone joins the HRA ilium, ischium and pubis meshes (compact and spongy) of its side.

- [ ] **Step 1: Write the fit test**

`pelvis_fit() -> dict`:
- The contacts are every mesh in `system_parts` of skeletal, muscular, nervous and circulatory, apart from the four replaced bones, that has a vertex within 1 mm of the Z-Anatomy pelvis surface.
- For each contact, take its vertices within 1 mm of the male pelvis. Record the p95 distance of those vertices to the fitted female pelvis surface, and the share of all its vertices inside the female pelvis.
- It passes only if every contact has p95 ≤ 1.5 mm and an inside share ≤ 2%. It returns `{passed, contacts: {name: {p95_mm, inside}}}`.

- [ ] **Step 2: Run it** with `'FEMALE_ADDON_SYSTEMS':'skeletal'`, which runs the fit test first and exports only on a pass.

- [ ] **Step 3a (pass): Export, then add `'skeletal'` to `FEMALE_ADDONS`** with its unit-test line and check 11 (`za_hip_bone_l` hidden and `fem_hip_bone_l` shown in Female). Run every check from Task 5 Step 5 for `skeletal-female`.

- [ ] **Step 3b (fail): Write nothing to `system_model/layers`.** Record the result and the 10 worst contacts in the HRA README under "Pelvis fit test, 2026-11-29". The skeletal layer stays the same in both bodies, and the final report tells the user.

- [ ] **Step 4: Commit and push**: `Skeletal layer: female pelvis add-on (2026-11-29)` or `Female pelvis: fit test recorded, pelvis skipped (2026-11-29)`

---

### Task 7: Mammary glands in `reproductive-female.glb`

**Files:**
- Modify: `tools/blender/export_female_reproductive.py`
- Create: `tools/blender/sources/breast/README.md`
- Modify (export output): `system_model/layers/reproductive-female.glb`, `manifest.json`

**Interfaces:**
- Consumes: the script's own `fit_pelvis`, `settle`, `tissue_material` and `tag_part`.
- Produces `fem_mammary_gland_l` "Mammary gland (left)" and `fem_mammary_gland_r` "Mammary gland (right)", textured. The layer goes from 15 to 17 parts. Female-only layer, so no `sex` tag.

- [ ] **Step 1: Check the target**: `node tests/layers-asset.mjs reproductive-female` passes now with 15 parts. Note `manifest.json`'s `parts: 15`.

- [ ] **Step 2: Add the breast step**

Source: `system_model/sources/breast/scene.gltf` ("Human Female Breast Anatomy", docjana, Sketchfab `e521ddef44924d67a612d41764779505`, CC BY). Its nodes are `Muscles` (pectoral muscle), `Glands`, `Ducts` and `Body` (skin, not used); it has one breast.
- Fit `Muscles` onto Z-Anatomy's pectoralis major on the same side with `fit_pelvis` (similarity ICP, run on the muscle meshes), then move `Glands` and `Ducts` by that fit.
- For the other side, mirror the source across x (flip the normals) and fit again onto the other pectoralis major.
- Join `Glands` and `Ducts` into one part per side, using `tissue_material` with `DEFAULT_PX`.
- `settle` both parts out of the pectoralis major and the ribs, pushing forward `(0, -1, 0)`.
- The description comes from `definition("Mammary gland")`, or a short text in the same style if Z-Anatomy has none.

- [ ] **Step 3: Run `export_female_reproductive.py` headless** (the Stanford source is at `system_model/female_reproductive_system.glb`).
Expected: `[layers] reproductive-female: 17 parts, …`

- [ ] **Step 4: Verify**: `node tests/layers-asset.mjs` → every entry OK. `git status --short system_model/layers` → only `reproductive-female.glb` and `manifest.json` changed in this task.

- [ ] **Step 5: Write the breast credit README, commit and push**: `Female reproductive layer: both mammary glands (2026-11-29)`

---

### Task 8: Check both bodies on localhost

- [ ] **Step 1: Confirm the male files are untouched**: `git diff --stat 8266a38 HEAD -- system_model/layers` lists only `manifest.json`, `reproductive-female.glb` and the new `*-female.glb` files.
- [ ] **Step 2: Run every check**: `node --test "tests/unit/*.test.mjs"`, `node tests/layers-asset.mjs`, `node tests/female-mode.mjs`, `node tests/check-syntax.mjs` → all pass.
- [ ] **Step 3: Check every system in both bodies**, signed in as in Task 4 Step 7:
  - Switch on all systems in Female and take front, side and back screenshots of the pelvis with urinary, reproductive, circulatory and skeletal on: no gaps, nothing poking through.
  - Clicking a female part shows its female description, and the hidden male parts can't be clicked.
  - The mammary glands sit on the chest muscles.
- [ ] **Step 4: Compare speed**: with every layer on, average the time of 120 renders (`renderer.render`, then `gl.finish()`) while the camera turns, in Male and then in Female. Pass when Female ≤ Male × 1.1. Note `renderer.info.render.triangles` for both.
- [ ] **Step 5: Teacher explorer**: the same button works; in student preview with Female Reproductive hidden, pressing Female while Reproductive is on turns it off without an error.
- [ ] **Step 6:** Fix anything found (commit and push each fix), delete any throwaway student, and tell the user to check `http://localhost/Anthropotomy` with Ctrl+F5.
