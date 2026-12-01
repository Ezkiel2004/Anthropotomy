// Checks the viewer's Female mode against the real layer files: the urinary layer and its female add-on
// (system_model/layers/urinary-female.glb). Needs XAMPP's Apache serving the project at http://localhost/Anthropotomy
// and the installed Chrome. Apache keeps tests/ off the web, so the harness page itself is handed to the browser from
// disk; everything it loads comes from Apache. Usage: node tests/female-mode.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from '../landing-src/node_modules/playwright-core/index.mjs';

const base = 'http://localhost/Anthropotomy/';
const harness = fs.readFileSync(new URL('./layers-harness.html', import.meta.url), 'utf8');
const browser = await chromium.launch({executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };

async function open({missingAddon = false} = {}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    const requests = [];
    page.on('request', request => { if (request.url().includes('urinary-female.glb')) requests.push(request.url()); });
    page.on('pageerror', error => { throw error; });
    await page.route('**/tests/layers-harness.html', route => route.fulfill({contentType: 'text/html', body: harness}));
    if (missingAddon) await page.route('**/urinary-female.glb', route => route.fulfill({status: 404, body: ''}));
    await page.goto(base + 'tests/layers-harness.html');
    await page.waitForFunction(() => typeof AnatomyViewer !== 'undefined' && AnatomyViewer.renderer); // a top-level const, not a window property
    await page.evaluate(() => {
        window.U = {id: 'urinary', name: 'Urinary System', modelUrl: '../system_model/layers/urinary.glb', femaleModelUrl: '../system_model/layers/urinary-female.glb', structures: []};
        window.part = id => AnatomyViewer.layerState('urinary')?.parts.get(id);
        window.shown = id => Boolean(part(id)?.visible);
        // The part picked at the screen point of a part's centre (hidden parts keep their geometry).
        window.pickAtCentreOf = id => {
            const centre = new THREE.Box3().setFromObject(part(id)).getCenter(new THREE.Vector3());
            const box = AnatomyViewer.canvas.parentElement.getBoundingClientRect(), at = AnatomyViewer.screenPoint(centre);
            return AnatomyViewer.partAt(box.left + at.x, box.top + at.y)?.userData.part_id || null;
        };
        window.femaleCopies = () => { let n = 0; AnatomyViewer.layerState('urinary').root.traverse(o => { if (o.userData.part_id === 'fem_urethra') n++; }); return n; };
    });
    return {page, requests};
}

const {page, requests} = await open();
const run = script => page.evaluate(script);

// 1. Male: today's parts, no add-on.
await run(() => AnatomyViewer.setLayerVisible(U, true));
check(await run(() => shown('za_urethra') && !part('fem_urethra') && AnatomyViewer.layerState('urinary').addonStatus === null),
    '1. Male shows the male urethra and loads no add-on');
check(await run(() => pickAtCentreOf('za_urinary_bladder')) === 'za_urinary_bladder', '1. In Male the bladder can be picked at its centre');

// 2. Female: the add-on's parts replace the male ones.
await run(() => AnatomyViewer.setBodySex('female'));
check(await run(() => shown('fem_urethra') && shown('fem_urinary_bladder') && !shown('za_urethra') && !shown('za_urinary_bladder')
    && AnatomyViewer.layerState('urinary').addonStatus === 'ready'), '2. Female shows the female urethra and bladder instead of the male ones');

// 3. A hidden part is never picked.
check(await run(() => pickAtCentreOf('za_urinary_bladder')) !== 'za_urinary_bladder', '3. The hidden male bladder cannot be picked');

// 4. Back and forth: no second download.
await run(() => AnatomyViewer.setBodySex('male'));
check(await run(() => shown('za_urethra') && !shown('fem_urethra')), '4. Male again shows the male parts');
await run(() => AnatomyViewer.setBodySex('female'));
check(requests.length === 1, `4. The add-on downloads once (${requests.length} requests)`);

// 5. Switching body while the base layer downloads: one add-on, male parts hidden.
await run(async () => {
    await AnatomyViewer.setBodySex('male'); AnatomyViewer.disposeLayer('urinary');
    const loading = AnatomyViewer.setLayerVisible(U, true), switching = AnatomyViewer.setBodySex('female');
    await Promise.all([loading, switching]);
});
check(await run(() => femaleCopies() === 1 && !shown('za_urethra') && shown('fem_urethra')), '5. Switching mid-download adds the add-on once and hides the male parts');

// 6. Female then Male before the add-on arrives: ends male.
await run(async () => {
    await AnatomyViewer.setBodySex('male'); AnatomyViewer.disposeLayer('urinary');
    await AnatomyViewer.setLayerVisible(U, true);
    const there = AnatomyViewer.setBodySex('female'), back = AnatomyViewer.setBodySex('male');
    await Promise.all([there, back]);
});
check(await run(() => shown('za_urethra') && part('fem_urethra') && !shown('fem_urethra')), '6. A quick Female-Male switch ends with the male parts');

// 7. The study tray closes on a body switch and gives back no hidden part.
await run(async () => {
    AnatomyViewer.openTray([part('za_urinary_bladder')], ['Urinary bladder']);
    await AnatomyViewer.setBodySex('female');
});
check(await run(() => AnatomyViewer.tray === null && !shown('za_urinary_bladder') && shown('fem_urinary_bladder')), '7. The tray closes and the male bladder stays hidden');

// 9. Off and on again in Female: base and add-on arrive together, male parts already hidden.
await run(async () => { AnatomyViewer.disposeLayer('urinary'); await AnatomyViewer.setLayerVisible(U, true); });
check(await run(() => AnatomyViewer.layerState('urinary').status === 'ready' && !shown('za_urethra') && shown('fem_urethra')),
    '9. A layer switched on in Female mode is female as soon as it is ready');

// 10. Circulatory: the ovarian vessels replace the testicular ones.
await run(async () => {
    const C = {id: 'circulatory', name: 'Circulatory System', modelUrl: '../system_model/layers/circulatory.glb', femaleModelUrl: '../system_model/layers/circulatory-female.glb', structures: []};
    await AnatomyViewer.setLayerVisible(C, true);
});
check(await run(() => { const p = AnatomyViewer.layerState('circulatory').parts; return !p.get('za_left_testicular_artery').visible && p.get('fem_ovarian_artery_l')?.visible === true; }),
    '10. Female circulatory shows the ovarian artery instead of the testicular one');

// 11. Skeletal: the female pelvis (Z-Anatomy's, warped to the female shape) replaces the male one, and the femur moves
// with it; a bone far from the pelvis is not replaced.
await run(async () => {
    const S = {id: 'skeletal', name: 'Skeletal System', modelUrl: '../system_model/layers/skeletal.glb', femaleModelUrl: '../system_model/layers/skeletal-female.glb', structures: []};
    await AnatomyViewer.setLayerVisible(S, true);
});
check(await run(() => { const p = AnatomyViewer.layerState('skeletal').parts;
    return !p.get('za_hip_bone_l').visible && p.get('fem_hip_bone_l')?.visible === true && p.get('fem_femur_l')?.visible === true
        && p.get('za_humerus_l')?.visible === true && !p.get('fem_humerus_l'); }),
    '11. Female skeletal shows the female-shaped pelvis and femur; the arm bones stay as they are');

// 8. A missing add-on: the male parts stay and the status says why.
const missing = await open({missingAddon: true});
await missing.page.evaluate(async () => { await AnatomyViewer.setBodySex('female'); await AnatomyViewer.setLayerVisible(U, true); });
check(await missing.page.evaluate(() => AnatomyViewer.layerState('urinary').addonStatus === 'error' && shown('za_urethra')
    && AnatomyLayersCore.toggleStatus(U, AnatomyViewer.layerState('urinary')) === "Female parts couldn't load"),
    "8. A missing add-on leaves the male parts and reports Female parts couldn't load");

await browser.close();
console.log(`female mode: ${checks} checks OK`);
