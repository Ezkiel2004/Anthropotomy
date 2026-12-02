// Checks the viewer's Female mode against the real layer files: in Female mode each system loads its female layer
// (system_model/layers/<system>-female.glb) in place of the male one. Needs XAMPP's Apache serving the project at
// http://localhost/Anthropotomy and the installed Chrome. Apache keeps tests/ off the web, so the harness page itself is
// handed to the browser from disk; everything it loads comes from Apache. Usage: node tests/female-mode.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from '../landing-src/node_modules/playwright-core/index.mjs';

const base = 'http://localhost/Anthropotomy/';
const harness = fs.readFileSync(new URL('./layers-harness.html', import.meta.url), 'utf8');
const browser = await chromium.launch({executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };

async function open({missingFemale = false} = {}) {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    const requests = [];
    page.on('request', request => { const m = request.url().match(/layers\/(urinary(-female)?)\.glb/); if (m) requests.push(m[1]); });
    page.on('pageerror', error => { throw error; });
    await page.route('**/tests/layers-harness.html', route => route.fulfill({contentType: 'text/html', body: harness}));
    if (missingFemale) await page.route('**/urinary-female.glb', route => route.fulfill({status: 404, body: ''}));
    await page.goto(base + 'tests/layers-harness.html');
    await page.waitForFunction(() => typeof AnatomyViewer !== 'undefined' && AnatomyViewer.renderer); // a top-level const, not a window property
    await page.evaluate(() => {
        const system = id => ({id, name: id, modelUrl: `../system_model/layers/${id}.glb`, femaleModelUrl: `../system_model/layers/${id}-female.glb`, structures: []});
        Object.assign(window, {U: system('urinary'), C: system('circulatory'), S: system('skeletal')});
        window.part = (id, layer = 'urinary') => AnatomyViewer.layerState(layer)?.parts.get(id);
        // The part picked at the screen point of a part's centre.
        window.pickAtCentreOf = id => {
            const centre = new THREE.Box3().setFromObject(part(id)).getCenter(new THREE.Vector3());
            const box = AnatomyViewer.canvas.parentElement.getBoundingClientRect(), at = AnatomyViewer.screenPoint(centre);
            return AnatomyViewer.partAt(box.left + at.x, box.top + at.y)?.userData.part_id || null;
        };
        window.inWorld = () => AnatomyViewer.world.children.length;
        window.centre = (id, layer) => new THREE.Box3().setFromObject(part(id, layer)).getCenter(new THREE.Vector3());
    });
    return {page, requests};
}

const {page, requests} = await open();
const run = (script, arg) => page.evaluate(script, arg);

// 1. Male: the male file only.
await run(() => AnatomyViewer.setLayerVisible(U, true));
check(await run(() => Boolean(part('za_urethra')) && !part('fem_urethra')) && requests.join() === 'urinary', '1. Male loads the male urinary layer only');
check(await run(() => pickAtCentreOf('za_urinary_bladder')) === 'za_urinary_bladder', '1. In Male the bladder can be picked at its centre');

// 2. Female: the male body stays on screen until the female one has arrived, then they swap, keeping the view.
const during = await run(() => {
    const view = AnatomyViewer.camera.position.toArray().join();
    window.swap = AnatomyViewer.setBodySex('female'); window.view = view;
    const layer = AnatomyViewer.layerState('urinary');
    return {status: layer.status, root: Boolean(layer.root), male: Boolean(part('za_urethra'))};
});
check(during.status === 'loading' && during.root && during.male, '2. While the female layer downloads, the male one stays on screen');
await run(() => window.swap);
check(await run(() => Boolean(part('fem_urethra')) && Boolean(part('fem_urinary_bladder')) && !part('za_urethra') && !part('za_urinary_bladder')
    && AnatomyViewer.layerState('urinary').status === 'ready' && inWorld() === 1), '2. Female shows the female urethra and bladder, and only the female layer');
check(await run(() => AnatomyViewer.camera.position.toArray().join() === window.view), '2. The swap keeps the view');
check(await run(() => pickAtCentreOf('fem_urinary_bladder')) === 'fem_urinary_bladder', '2. In Female the female bladder can be picked');

// 3. Back to Male, and a quick Female-Male switch, end male with one layer in the scene.
await run(() => AnatomyViewer.setBodySex('male'));
check(await run(() => Boolean(part('za_urethra')) && !part('fem_urethra') && inWorld() === 1), '3. Male again shows the male parts');
await run(() => Promise.all([AnatomyViewer.setBodySex('female'), AnatomyViewer.setBodySex('male')]));
check(await run(() => Boolean(part('za_urethra')) && !part('fem_urethra') && AnatomyViewer.layerState('urinary').status === 'ready' && inWorld() === 1),
    '3. A quick Female-Male switch ends with the male layer, ready');

// 4. Switching body while the layer downloads ends with the female layer only.
await run(async () => {
    AnatomyViewer.disposeLayer('urinary');
    await Promise.all([AnatomyViewer.setLayerVisible(U, true), AnatomyViewer.setBodySex('female')]);
});
check(await run(() => Boolean(part('fem_urethra')) && !part('za_urethra') && inWorld() === 1), '4. Switching mid-download ends with the female layer only');

// 5. Switched off while the other body downloads: nothing is left in the scene.
await run(async () => { const swap = AnatomyViewer.setBodySex('male'); AnatomyViewer.disposeLayer('urinary'); await swap; });
check(await run(() => AnatomyViewer.layerState('urinary') === null && inWorld() === 0), '5. A layer switched off mid-swap leaves nothing behind');

// 6. A layer switched on in Female mode loads the female file only.
const before = requests.length;
await run(async () => { await AnatomyViewer.setBodySex('female'); await AnatomyViewer.setLayerVisible(U, true); });
check(requests.slice(before).join() === 'urinary-female' && await run(() => Boolean(part('fem_urethra'))), '6. In Female a layer loads only its female file');

// 7. The study tray closes on a body switch.
await run(async () => { AnatomyViewer.openTray([[part('fem_urinary_bladder')]], ['Urinary bladder']); await AnatomyViewer.setBodySex('male'); });
check(await run(() => AnatomyViewer.tray === null && part('za_urinary_bladder')?.visible === true), '7. The tray closes on a body switch');

// 8. Circulatory: the ovarian vessels take the testicular ones' place.
await run(async () => { await AnatomyViewer.setBodySex('female'); await AnatomyViewer.setLayerVisible(C, true); });
check(await run(() => !part('za_left_testicular_artery', 'circulatory') && Boolean(part('fem_ovarian_artery_l', 'circulatory'))),
    '8. Female circulatory has the ovarian artery instead of the testicular one');

// 9. Skeletal: the whole body is bent to the female shape; parts keep their ids.
const female = await run(async () => { await AnatomyViewer.setLayerVisible(S, true); return ['za_hip_bone_l', 'za_humerus_l'].map(id => centre(id, 'skeletal').toArray()); });
const male = await run(async () => { await AnatomyViewer.setBodySex('male'); return ['za_hip_bone_l', 'za_humerus_l'].map(id => centre(id, 'skeletal').toArray()); });
const moved = female.map((f, i) => Math.hypot(...f.map((v, k) => v - male[i][k])));
check(moved.every(d => d > 0.003), `9. The female hip bone and humerus sit elsewhere than the male ones (${moved.map(d => (d * 1000).toFixed(0)).join(', ')} mm)`);

// 10. A missing female file: the layer reports it could not load.
const missing = await open({missingFemale: true});
await missing.page.evaluate(async () => { await AnatomyViewer.setBodySex('female'); await AnatomyViewer.setLayerVisible(U, true); });
check(await missing.page.evaluate(() => AnatomyViewer.layerState('urinary').status === 'error'
    && AnatomyLayersCore.toggleStatus(U, AnatomyViewer.layerState('urinary')) === "Couldn't load — select to retry"),
    "10. A missing female file reports Couldn't load");

await browser.close();
console.log(`female mode: ${checks} checks OK`);
