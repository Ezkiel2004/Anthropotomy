'use strict';
// Pure helpers for the layered anatomy viewer. No DOM or WebGL access, so Node can unit test them.
const AnatomyLayersCore = (() => {
    const UNIDENTIFIED_TEXT = "This part hasn't been identified yet. Its description and function will be added after review.";

    // Three.js copies glTF node extras into userData. A multi-material part is a Group of meshes,
    // so walk up from the hit mesh to the object that carries the part ID.
    function resolvePart(object) {
        for (let node = object; node; node = node.parent) {
            if (node.userData && node.userData.part_id) return node;
        }
        return null;
    }

    // A see-through part (seeThrough(mesh) is true, like the pleura over the lungs) is picked only
    // when no solid part lies behind it, so clicks reach what the viewer actually sees.
    function pickPart(hits, focusedPartId, seeThrough = () => false) {
        let first = null, clear = null;
        for (const hit of hits) {
            const part = resolvePart(hit.object);
            if (!part || part.visible === false) continue; // hidden for the other body (or out in the study tray)
            if (focusedPartId && part.userData.part_id === focusedPartId) return part;
            if (seeThrough(hit.object)) { if (!clear) clear = part; }
            else if (!first) first = part;
        }
        return first || clear;
    }

    function matchStructure(structures, part) {
        if (!part) return null;
        const keys = [part.userData.part_id, part.name, part.parent && part.parent.name].filter(Boolean);
        return (structures || []).find(s => s.mesh_name && keys.includes(s.mesh_name)) || null;
    }

    function partInfo(data, systemNames, structure) {
        const names = systemNames || {};
        const systems = Array.isArray(data.systems) ? data.systems : [];
        const unidentified = !structure && data.identity_status === 'source_identity_required';
        return {
            title: (structure && structure.name) || data.name || 'Unnamed part',
            systemName: names[data.system_id] || data.system_id || '',
            alsoPartOf: systems.filter(id => id !== data.system_id).map(id => names[id] || id),
            description: (structure && structure.desc) || data.description || (unidentified ? UNIDENTIFIED_TEXT : 'No description provided.'),
            func: data.function || '',
            reference: /^https?:\/\//i.test(data.reference || '') ? data.reference : '',
            unidentified
        };
    }

    // blockerName: the switched-on system that keeps this one off (see blockingSystem), if any.
    function toggleStatus(system, state, blockerName) {
        if (!system.modelUrl) return 'No 3D model yet';
        if (blockerName) return `Turn off ${blockerName} first`;
        if (!state) return '';
        if (state.status === 'loading') return state.progress == null ? 'Loading…' : `Loading ${state.progress}%`;
        if (state.status === 'error') return "Couldn't load — select to retry";
        if (state.addonStatus === 'error') return "Female parts couldn't load";
        return '';
    }

    // Distance at which a sphere of this radius fits the narrower of the two fields of view.
    function fitDistance(radius, fovDeg, aspect, margin = 1.3) {
        const vfov = fovDeg * Math.PI / 180;
        const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
        return Math.max(radius, 1e-6) / Math.sin(Math.min(vfov, hfov) / 2) * margin;
    }

    // Orbit distance limits for a model: close enough for small parts, never lost in space.
    function distanceLimits(diagonal) {
        const size = Number.isFinite(diagonal) && diagonal > 0 ? diagonal : 1;
        return {min: size * 0.02, max: size * 4};
    }

    // Emissive glow per material state. Only hovering glows; a selected (focused) part keeps its own
    // colour and stands out because everything else fades.
    function glowFor(kind) {
        return kind === 'hover' ? {color: 0x1d6f6a, intensity: 1} : null;
    }

    // Surface finish per body system for the layered models: matte bone, slightly glossy and deeper
    // red muscle, wet-looking vessels and organs. colorScale darkens the base colour.
    const ORGAN_LOOK = {roughness: 0.4, metalness: 0, colorScale: 1};
    const LOOKS = {
        skeletal: {roughness: 0.8, metalness: 0, colorScale: 1},
        muscular: {roughness: 0.5, metalness: 0, colorScale: 0.65},
        circulatory: {roughness: 0.35, metalness: 0, colorScale: 1},
        digestive: ORGAN_LOOK, respiratory: ORGAN_LOOK, urinary: ORGAN_LOOK,
        reproductive: ORGAN_LOOK, 'reproductive-female': ORGAN_LOOK, endocrine: ORGAN_LOOK, lymphatic: ORGAN_LOOK
    };
    function materialLook(systemId) {
        return {...(LOOKS[systemId] || {roughness: 0.6, metalness: 0, colorScale: 1})};
    }

    // Natural tissue colours (sRGB) and surface roughness. Z-Anatomy colour-codes many structures
    // (muscles by action, blue veins, cyan bursae, purple capsules); the explorer shows how they look instead.
    // An opacity below 1 makes a thin membrane see-through, as Z-Anatomy draws its pleura (85% transparent),
    // so the organ it wraps stays visible; the broad ligament of the uterus is a fold of the same kind, and the fasciae
    // that sheathe the limb, chest and back muscles are drawn the same way so the muscles show through.
    const tissue = (color, roughness, opacity) => (opacity === undefined ? {color, roughness, metalness: 0} : {color, roughness, metalness: 0, opacity});
    const TISSUE = {
        bone: tissue('#ddd0b3', 0.75), cartilage: tissue('#d9ddd6', 0.35), ligament: tissue('#e2dccb', 0.4),
        tendon: tissue('#e8e1d2', 0.35), capsule: tissue('#ddd5c6', 0.45), bursa: tissue('#e4e0d8', 0.3),
        fat: tissue('#e3c477', 0.5), teeth: tissue('#efe7d2', 0.3), toothRoot: tissue('#e2d6bb', 0.5),
        muscle: tissue('#7c2d26', 0.55), heart: tissue('#702823', 0.5),
        artery: tissue('#a6342d', 0.4), vein: tissue('#4e2538', 0.4),
        nerve: tissue('#e5d7ad', 0.45), greyMatter: tissue('#c4a49b', 0.6), whiteMatter: tissue('#e8e0d4', 0.6),
        nucleus: tissue('#b38b7e', 0.6), cerebellum: tissue('#b89087', 0.6), csf: tissue('#d8e2e2', 0.3),
        dura: tissue('#dcd3c4', 0.45), choroid: tissue('#9e4d4a', 0.5),
        sclera: tissue('#ece8df', 0.35), cornea: tissue('#d3dbdc', 0.15), iris: tissue('#5c3c2a', 0.5), retina: tissue('#b5634f', 0.5),
        tympanic: tissue('#e6ddce', 0.35), mucosa: tissue('#c47c7e', 0.4), intestine: tissue('#cf8f86', 0.45),
        liver: tissue('#7a3026', 0.4), gallbladder: tissue('#506b3a', 0.35), pancreas: tissue('#dcb28a', 0.5),
        gland: tissue('#c98b70', 0.5), thyroid: tissue('#9c4a3b', 0.45), adrenal: tissue('#d0a04c', 0.5),
        spleen: tissue('#6c2a37', 0.45), lymph: tissue('#c99e88', 0.5), thymus: tissue('#d6b49c', 0.5),
        lung: tissue('#c4655f', 0.6), bronchi: tissue('#ded5c8', 0.4), pleura: tissue('#d8958d', 0.3, 0.12),
        kidney: tissue('#73291f', 0.72), bladder: tissue('#d2a090', 0.45), duct: tissue('#d8c5a6', 0.45),
        peritoneum: tissue('#e0c07e', 0.45), testis: tissue('#e0cdc1', 0.45), erectile: tissue('#b06a6c', 0.45),
        uterus: tissue('#c58a7d', 0.45), cervix: tissue('#d3a197', 0.4), ovary: tissue('#e2c8ba', 0.5), tube: tissue('#d39589', 0.4),
        vagina: tissue('#c8827d', 0.45), broadLigament: tissue('#dcb4a8', 0.4, 0.45),
        fascia: tissue('#e0d9cd', 0.45, 0.12)
    };
    const FIBROUS_MATERIALS = {bone: 'bone', suture: 'bone', cartilage: 'cartilage', ligament: 'ligament', tendon: 'tendon',
        'articular capsule': 'capsule', bursa: 'bursa', fat: 'fat', teeth: 'teeth', 'teeth-roots': 'toothRoot', dentine: 'toothRoot'};
    const NAME_RULES = [
        [/falx|tentorium|\bdura\b/, 'dura'], [/choroid plexus/, 'choroid'], [/zonular/, 'ligament'],
        [/liver/, 'liver'], [/gallbladder|bile duct|cystic duct|hepatic duct/, 'gallbladder'], [/spleen/, 'spleen'],
        [/pancrea/, 'pancreas'], [/kidney/, 'kidney'], [/urinary bladder/, 'bladder'], [/thyroid/, 'thyroid'],
        [/suprarenal|adrenal/, 'adrenal'], [/thymus/, 'thymus'], [/hypophysis|pineal/, 'gland'],
        [/uterine tubes?|fallopian/, 'tube'], [/broad ligament/, 'broadLigament'], [/cervix|cervical os/, 'cervix'],
        [/uter|cornua/, 'uterus'], [/\bovary\b/, 'ovary'], [/vagina/, 'vagina'],
        [/testis|epididymis/, 'testis'], [/corpus cavernosum|corpus spongiosum|glans|clitoris|bulb of vestibule/, 'erectile'],
        [/lobe of (left|right) lung/, 'lung'], [/retina/, 'retina'], [/\biris\b/, 'iris'],
        [/cornea|\blens\b|anterior chamber|vitreous/, 'cornea'], [/segment of eyeball|sclera/, 'sclera'],
        [/tympanic membrane/, 'tympanic'], [/pleura/, 'pleura']
    ];
    const SYSTEM_NAME_RULES = {
        circulatory: [[/papillary|atrium|ventricle|myocard|heart/, 'heart']],
        nervous: [[/corpus callosum|commissure|tract|fasciculus|peduncle|internal capsule|fornix|white matter/, 'whiteMatter']]
    };
    const MATERIAL_RULES = [
        [/^pulmonary artery/, 'vein'], [/^pulmonary vein/, 'artery'], [/^artery/, 'artery'], [/^vein/, 'vein'],
        [/^nerve/, 'nerve'], [/^white matter/, 'whiteMatter'], [/^nucleus/, 'nucleus'], [/^cerebellum/, 'cerebellum'],
        [/^brain|lobe$|insula|sulci/, 'greyMatter'], [/^lcr/, 'csf'], [/^cornea/, 'cornea'], [/^iris/, 'iris'], [/^eye/, 'sclera'],
        [/^mucosa/, 'mucosa'], [/^intestine/, 'intestine'], [/^gallbladder/, 'gallbladder'], [/^gland/, 'gland'],
        [/^peritoneum/, 'peritoneum'], [/^ductus/, 'duct'], [/^lung/, 'lung'], [/^bronchi/, 'bronchi'],
        [/^fascia/, 'fascia'], [/^lymph/, 'lymph']
    ];
    const SYSTEM_FALLBACK = {muscular: 'muscle', circulatory: 'heart', skeletal: 'bone', nervous: 'greyMatter',
        lymphatic: 'lymph', respiratory: 'lung', digestive: 'intestine', urinary: 'kidney', reproductive: 'mucosa', 'reproductive-female': 'uterus', endocrine: 'gland'};

    // The tissue look for one material on one part, or null for systems the palette does not cover.
    function tissueLook(systemId, materialName, partName) {
        const material = String(materialName || '').toLowerCase().replace(/[-.]\d+$/, '').trim(); // 'Lung-6', 'Ligament.001'
        const name = String(partName || '').toLowerCase();
        const pick = key => ({...TISSUE[key]});
        if (/\bnerves?\b/.test(name) && !/nucle|artery|vein/.test(name)) return pick('nerve');
        if (/falx|tentorium|\bdura\b/.test(name)) return pick('dura');
        // Z-Anatomy paints the liver's bare area, where its ligaments attach, with its ligament material; it is
        // still liver, so the whole organ keeps the liver's colour (its own ligaments are separate parts).
        if (name === 'liver') return pick('liver');
        if (FIBROUS_MATERIALS[material]) return pick(FIBROUS_MATERIALS[material]);
        for (const [pattern, key] of [...NAME_RULES, ...(SYSTEM_NAME_RULES[systemId] || [])]) if (pattern.test(name)) return pick(key);
        for (const [pattern, key] of MATERIAL_RULES) if (pattern.test(material)) return pick(key);
        return SYSTEM_FALLBACK[systemId] ? pick(SYSTEM_FALLBACK[systemId]) : null;
    }

    const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    function contextAfterDisable(enabledOrder, disabledId, current) {
        if (current !== disabledId) return current;
        const remaining = enabledOrder.filter(id => id !== disabledId);
        return remaining.length ? remaining[remaining.length - 1] : current;
    }

    // Systems that are never shown together: the male and female reproductive layers fill the same pelvis.
    const EXCLUSIVE = [['reproductive', 'reproductive-female']];
    // The switched-on system that keeps systemId from being switched on, or null.
    function blockingSystem(systemId, enabledIds) {
        for (const group of EXCLUSIVE) {
            if (!group.includes(systemId)) continue;
            const other = group.find(id => id !== systemId && enabledIds.includes(id));
            if (other) return other;
        }
        return null;
    }

    // ── Body sex. Female parts live in add-on files (<system>-female.glb) beside a system's layer; each carries
    //    userData.sex 'female' and lists the male parts it replaces, which the viewer then tags 'male'. ──
    const REPRODUCTIVE = {male: 'reproductive', female: 'reproductive-female'};
    const FEMALE_ADDONS = ['urinary'];
    // The add-on file for a layered system, or null (no add-on, or a lesson's or teacher's own model).
    function femaleAddonUrl(system) {
        const url = system && system.modelUrl, tail = `layers/${system && system.id}.glb`;
        return FEMALE_ADDONS.includes(system && system.id) && typeof url === 'string' && url.endsWith(tail)
            ? url.slice(0, -tail.length) + `layers/${system.id}-female.glb` : null;
    }
    const shownFor = (userData, sex) => !userData.sex || userData.sex === sex;
    // The system list for one body: the other body's reproductive system is left out.
    const bodySystems = (systems, sex) => systems.filter(s => s.id !== REPRODUCTIVE[sex === 'female' ? 'male' : 'female']);

    return {REPRODUCTIVE, FEMALE_ADDONS, femaleAddonUrl, shownFor, bodySystems, UNIDENTIFIED_TEXT, resolvePart, pickPart, matchStructure, partInfo, toggleStatus, fitDistance, distanceLimits, glowFor, materialLook, TISSUE, tissueLook, easeInOutCubic, contextAfterDisable, blockingSystem};
})();
if (typeof module === 'object' && module.exports) module.exports = AnatomyLayersCore;
