import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../../assets/js/anatomy-layers-core.js');

const node = (userData = {}, parent = null, name = '') => ({userData, parent, name});

test('resolvePart walks up to the object carrying part_id', () => {
    const part = node({part_id: 'anatomy_00001'});
    const child = node({}, part);
    assert.equal(core.resolvePart(child), part);
    assert.equal(core.resolvePart(node({})), null);
});

test('pickPart prefers the focused part, otherwise the nearest part', () => {
    const near = node({part_id: 'a'}), far = node({part_id: 'b'});
    const hits = [{object: node({})}, {object: near}, {object: far}];
    assert.equal(core.pickPart(hits, null), near);
    assert.equal(core.pickPart(hits, 'b'), far);
    assert.equal(core.pickPart([], 'b'), null);
});

test('pickPart looks through a see-through part to the solid part behind it', () => {
    const pleura = node({part_id: 'pleura'}), lobe = node({part_id: 'lobe'});
    const clear = object => object === pleura;
    assert.equal(core.pickPart([{object: pleura}, {object: lobe}], null, clear), lobe);
    assert.equal(core.pickPart([{object: pleura}], null, clear), pleura, 'with nothing behind it, the see-through part is picked');
    assert.equal(core.pickPart([{object: pleura}, {object: lobe}], 'pleura', clear), pleura, 'a focused see-through part stays pickable');
});

test('the pleura is see-through and the lungs it wraps are solid', () => {
    const pleura = core.tissueLook('respiratory', 'Fascia', 'Pleura');
    assert.ok(pleura.opacity > 0 && pleura.opacity < 1);
    assert.equal(core.tissueLook('respiratory', 'Lung-base', 'Superior lobe of left lung').opacity, undefined);
});

test('the fasciae over the muscles are see-through, the muscles solid', () => {
    const fascia = core.tissueLook('muscular', 'Fascia', 'Brachial fascia (left)');
    assert.ok(fascia.opacity > 0 && fascia.opacity < 1);
    assert.equal(core.tissueLook('muscular', 'Muscle', 'Biceps brachii (left)').opacity, undefined);
    assert.equal(core.tissueLook('muscular', 'Ligament', 'Flexor retinaculum of wrist (left)').opacity, undefined, 'retinacula stay solid');
});

test('partInfo marks unidentified parts and never invents content', () => {
    const info = core.partInfo({name: 'Bone component 00123', system_id: 'skeletal', systems: ['skeletal'], identity_status: 'source_identity_required', description: '', function: ''}, {skeletal: 'Skeletal System'});
    assert.equal(info.title, 'Bone component 00123');
    assert.equal(info.systemName, 'Skeletal System');
    assert.equal(info.unidentified, true);
    assert.equal(info.description, core.UNIDENTIFIED_TEXT);
    assert.equal(info.func, '');
    assert.deepEqual(info.alsoPartOf, []);
});

test('partInfo shows identified content, shared systems and safe references only', () => {
    const data = {name: 'Bulbospongiosus', system_id: 'muscular', systems: ['muscular', 'reproductive'], identity_status: 'visual_identification_requires_review', description: 'Wraps the bulb.', function: 'Compresses the urethra.', reference: 'https://openstax.org/x'};
    const info = core.partInfo(data, {muscular: 'Muscular System', reproductive: 'Reproductive System'});
    assert.equal(info.unidentified, false);
    assert.equal(info.description, 'Wraps the bulb.');
    assert.equal(info.func, 'Compresses the urethra.');
    assert.deepEqual(info.alsoPartOf, ['Reproductive System']);
    assert.equal(info.reference, 'https://openstax.org/x');
    assert.equal(core.partInfo({...data, reference: 'javascript:alert(1)'}, {}).reference, '');
});

test('a teacher structure overrides the part name and description', () => {
    const info = core.partInfo({name: 'Bone component 7', system_id: 'skeletal', identity_status: 'source_identity_required'}, {}, {name: 'Femur', desc: 'Thigh bone.'});
    assert.equal(info.title, 'Femur');
    assert.equal(info.description, 'Thigh bone.');
    assert.equal(info.unidentified, false);
});

test('matchStructure matches part ID, node name or parent name', () => {
    const parent = node({}, null, 'Group_7');
    const part = node({part_id: 'anatomy_00848'}, parent, 'Urethra_|_anatomy_00848');
    const structures = [{name: 'A', mesh_name: ''}, {name: 'Urethra', mesh_name: 'anatomy_00848'}];
    assert.equal(core.matchStructure(structures, part).name, 'Urethra');
    assert.equal(core.matchStructure([{name: 'G', mesh_name: 'Group_7'}], part).name, 'G');
    assert.equal(core.matchStructure([{name: 'X', mesh_name: 'nope'}], part), null);
    assert.equal(core.matchStructure(undefined, part), null);
});

test('toggleStatus reports model, loading and error states', () => {
    assert.equal(core.toggleStatus({modelUrl: ''}, null), 'No 3D model yet');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'loading', progress: 45}), 'Loading 45%');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'loading', progress: null}), 'Loading…');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'error'}), "Couldn't load — select to retry");
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'ready'}), '');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, null), '');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, null, 'Male Reproductive System'), 'Turn off Male Reproductive System first');
    assert.equal(core.toggleStatus({modelUrl: ''}, null, 'Male Reproductive System'), 'No 3D model yet');
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'ready', addonStatus: 'error'}), "Female parts couldn't load");
    assert.equal(core.toggleStatus({modelUrl: 'a.glb'}, {status: 'error', addonStatus: 'error'}), "Couldn't load — select to retry");
});

test('blockingSystem keeps the male and female reproductive systems apart, both ways', () => {
    assert.equal(core.blockingSystem('reproductive-female', ['skeletal', 'reproductive']), 'reproductive');
    assert.equal(core.blockingSystem('reproductive', ['reproductive-female']), 'reproductive-female');
    assert.equal(core.blockingSystem('reproductive-female', ['skeletal', 'urinary']), null);
    assert.equal(core.blockingSystem('skeletal', ['reproductive', 'reproductive-female']), null, 'other systems are never blocked');
});

test('fitDistance frames a sphere inside the narrower field of view', () => {
    const d = core.fitDistance(1, 40, 1, 1);
    assert.ok(Math.abs(d - 1 / Math.sin(20 * Math.PI / 180)) < 1e-9);
    assert.ok(core.fitDistance(1, 40, 0.5, 1) > d, 'a narrow viewport needs more distance');
});

test('contextAfterDisable falls back to the most recently enabled system', () => {
    assert.equal(core.contextAfterDisable(['skeletal', 'muscular'], 'muscular', 'muscular'), 'skeletal');
    assert.equal(core.contextAfterDisable(['skeletal', 'muscular'], 'muscular', 'skeletal'), 'skeletal');
    assert.equal(core.contextAfterDisable(['skeletal'], 'skeletal', 'skeletal'), 'skeletal');
});

test('easeInOutCubic starts at 0, ends at 1 and is symmetric', () => {
    assert.equal(core.easeInOutCubic(0), 0);
    assert.equal(core.easeInOutCubic(1), 1);
    assert.ok(Math.abs(core.easeInOutCubic(0.5) - 0.5) < 1e-12);
});

test('distanceLimits scales with the model diagonal', () => {
    assert.deepEqual(core.distanceLimits(2), {min: 0.04, max: 8});
    assert.deepEqual(core.distanceLimits(0), {min: 0.02, max: 4});
    assert.deepEqual(core.distanceLimits(NaN), {min: 0.02, max: 4});
});

test('only hovering adds a glow; a selected part keeps its own colour', () => {
    assert.deepEqual(core.glowFor('hover'), {color: 0x1d6f6a, intensity: 1});
    assert.equal(core.glowFor('focus'), null);
    assert.equal(core.glowFor('ghost'), null);
    assert.equal(core.glowFor(null), null);
});

test('materialLook gives each layered system its surface finish', () => {
    assert.deepEqual(core.materialLook('skeletal'), {roughness: 0.8, metalness: 0, colorScale: 1});
    assert.deepEqual(core.materialLook('muscular'), {roughness: 0.5, metalness: 0, colorScale: 0.65});
    assert.equal(core.materialLook('circulatory').roughness, 0.35);
    for (const id of ['digestive', 'respiratory', 'urinary', 'reproductive', 'reproductive-female', 'endocrine', 'lymphatic']) assert.equal(core.materialLook(id).roughness, 0.4, id);
    assert.deepEqual(core.materialLook('unknown-system'), {roughness: 0.6, metalness: 0, colorScale: 1});
});

test('tissueLook colours parts like real tissue instead of Z-Anatomy colour codes', () => {
    const color = (system, material, name) => core.tissueLook(system, material, name)?.color;
    const T = core.TISSUE;
    assert.equal(color('muscular', 'Abductor', 'Abductor hallucis (left)'), T.muscle.color);
    assert.equal(color('muscular', 'Flexion fingers', 'Flexor digiti minimi of foot (left)'), T.muscle.color);
    assert.equal(color('muscular', 'Tendon', 'Abductor hallucis (left)'), T.tendon.color);
    assert.equal(color('muscular', 'Bursa', 'Anserine bursa (left)'), T.bursa.color);
    assert.equal(color('skeletal', 'Bone', 'Femur (left)'), T.bone.color);
    assert.equal(color('skeletal', 'Articular capsule', 'Articular capsule of elbow joint (left)'), T.capsule.color);
    assert.equal(color('circulatory', 'Vein', 'Angular vein (left)'), T.vein.color);
    assert.equal(color('circulatory', 'Artery', 'Abdominal aorta'), T.artery.color);
    assert.equal(color('circulatory', 'Trapezius', 'Anterior papillary muscle of right ventricle'), T.heart.color);
    assert.equal(color('digestive', 'Organ', 'Anterior lateral segment of liver (VI)'), T.liver.color);
    assert.equal(color('urinary', 'Organ', 'Kidney (left)'), T.kidney.color);
    assert.equal(color('lymphatic', 'Organ', 'Spleen'), T.spleen.color);
    assert.equal(color('endocrine', 'Gland', 'Thyroid gland'), T.thyroid.color);
    assert.equal(color('endocrine', 'Gland', 'Suprarenal gland (left)'), T.adrenal.color);
    assert.equal(color('nervous', 'Bone', 'Hypoglossal nerve (XII) (left)'), T.nerve.color);
    assert.equal(color('nervous', 'Nucleus (efferent fibers)', 'Accessory nucleus of oculomotor nerve (left)'), T.nucleus.color);
    assert.equal(color('nervous', 'Frontal lobe', 'Corpus callosum'), T.whiteMatter.color);
    assert.equal(color('nervous', 'Temporal lobe', 'Inferior temporal gyrus (left)'), T.greyMatter.color);
    assert.equal(color('respiratory', 'Lung-base', 'Inferior lobe of left lung'), T.lung.color);
    assert.equal(color('respiratory', 'Fascia', 'Pleura'), T.pleura.color);
    assert.equal(core.tissueLook('test-system', 'Whatever', 'Thing'), null);
});

test('the tissue palette has no saturated blue, cyan or purple', () => {
    for (const [tissue, {color}] of Object.entries(core.TISSUE)) {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
        const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
        let h = 0;
        if (max !== min) h = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4);
        h = (h + 360) % 360;
        if (h > 160 && h < 300) assert.ok(s < 0.35, `${tissue} ${color} is a saturated blue/cyan/purple`);
    }
});

test('tissueLook colours the female reproductive organs like real tissue', () => {
    const color = (material, name) => core.tissueLook('reproductive-female', material, name)?.color;
    const T = core.TISSUE;
    assert.equal(color('Uterus', 'Uterus'), T.uterus.color);
    assert.equal(color('Vagina', 'Vagina'), T.vagina.color);
    assert.equal(color('Tube', 'Uterine tube (left)'), T.tube.color);
    assert.equal(color('Ovary', 'Ovary (right)'), T.ovary.color);
    assert.equal(color('Ligament.001', 'Round ligament of uterus (left)'), T.ligament.color, 'a renamed material keeps its tissue');
    assert.equal(color('Broad ligament', 'Broad ligament of uterus (right)'), T.broadLigament.color, 'not coloured as the uterus');
    assert.equal(color('Erectile', 'Clitoris'), T.erectile.color);
    assert.equal(color('Erectile', 'Bulb of vestibule'), T.erectile.color);
    assert.equal(color('Gland.001', 'Greater vestibular gland (left)'), T.gland.color);
    assert.equal(color('Mucosa.001', 'Labia minora'), T.mucosa.color);
    assert.equal(color('Uterus', 'Cervix of uterus'), T.cervix.color);
});

test('the liver keeps its colour where Z-Anatomy marks its bare area with the ligament material', () => {
    const T = core.TISSUE;
    assert.equal(core.tissueLook('digestive', 'Ligament', 'Liver').color, T.liver.color);
    assert.equal(core.tissueLook('digestive', 'Organ', 'Liver').color, T.liver.color);
    assert.equal(core.tissueLook('digestive', 'Ligament', 'Round ligament of liver').color, T.ligament.color, 'its ligaments stay ligament');
    assert.equal(core.tissueLook('digestive', 'Ligament', 'Free taenia').color, T.ligament.color);
});

test('the broad ligament is see-through, like the pleura', () => {
    const broad = core.tissueLook('reproductive-female', 'Broad ligament', 'Broad ligament of uterus (left)');
    assert.ok(broad.opacity > 0 && broad.opacity < 1);
    assert.equal(core.tissueLook('reproductive-female', 'Uterus', 'Uterus').opacity, undefined);
});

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

test("bodySystems lists only the chosen body's reproductive system", () => {
    const systems = ['skeletal', 'reproductive', 'reproductive-female', 'urinary'].map(id => ({id}));
    assert.deepEqual(core.bodySystems(systems, 'male').map(s => s.id), ['skeletal', 'reproductive', 'urinary']);
    assert.deepEqual(core.bodySystems(systems, 'female').map(s => s.id), ['skeletal', 'reproductive-female', 'urinary']);
});

test('pickPart never picks a hidden part', () => {
    const hidden = Object.assign(node({part_id: 'za_urethra'}), {visible: false}), shown = node({part_id: 'fem_urethra'});
    assert.equal(core.pickPart([{object: hidden}, {object: shown}], null), shown);
    assert.equal(core.pickPart([{object: hidden}], 'za_urethra'), null, 'not even when it is the focused part');
});
