// Barangay Doc (spec docs/superpowers/specs/2026-12-03-barangay-doc-design.md): a 3D doctor game that teaches while
// students play. The pure case engine is doc/engine.js; the 3D stage doc/stage3d.js; the tray DOM doc/tray.js.
import {createCase, LEVELS, STARS, HOLD_SECONDS, hintWarmth, rankFor, coinsFor} from './doc/engine.js';
import acl from './doc/cases/acl.js';
import {createStage} from './doc/stage3d.js';
import {h, icon, stepTray, introTray, messageTray, loadingTray, caseFileNode} from './doc/tray.js';

const CASES = {acl};
const BASE = '../assets/games/barangay-doc/';
const VENDOR = '../assets/vendor/three/';
const STEP_LABELS = {scan: 'scan', chart: 'chart the case', treat: 'first aid'};
const TOUCH_LIFT = 60;   // the lens sits this far above a finger, so the finger doesn't cover it

function loadScript(file) {
    if (document.querySelector(`script[data-doc="${file}"]`)) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = Object.assign(document.createElement('script'), {src: VENDOR + file, onload: resolve, onerror: () => reject(new Error(file))});
        script.dataset.doc = file;
        document.head.append(script);
    });
}

async function progressData() {
    const response = await fetch('../api/games/cases.php?game=barangay-doc', {credentials: 'same-origin'});
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message);
    return result.data;
}
const bestByCase = progress => Object.fromEntries(((progress && progress.cases) || []).map(c => [c.case_key, c.best_score]));

export default {
    key: 'barangay-doc',
    title: 'Barangay Doc',
    tagline: 'Scan, treat and learn how body systems work together.',
    theme: {accent: '#3fb8f5'},
    howToPlay: [
        {icon: 'magnifying-glass', title: 'Scan.', text: 'Drag the scanner over the patient. Inside the lens you see the bones and ligaments. Hold it on the problem to find it.'},
        {icon: 'list-checks', title: 'Chart.', text: 'Pick every body system that is involved, then press Check.'},
        {icon: 'hand-grabbing', title: 'Treat.', text: 'Pick a tool, then tap the patient. Each tool says why it helps, or why it would not.'},
        {icon: 'file-text', title: 'Case file.', text: 'Read how the parts work together. Fewer mistakes earn more coins. Models based on "Female cartoon character" by Raj_Kumar_Jadhav (CC BY 4.0) and Z-Anatomy (CC BY-SA 4.0).'}
    ],
    assets: {images: {backdrop: 'backdrop.webp'}, sounds: {scan: 'scan.ogg', found: 'found.ogg', apply: 'apply.ogg', wrong: 'wrong.ogg', closed: 'closed.ogg'}},
    stars: STARS,
    roundSeconds: null,
    countdown: false,
    needsWebGL: true,
    scoreLabel: 'Coins',
    overText: 'Case closed',
    boardLabel: 'Case total this week',
    cases: Object.values(CASES).map(c => ({key: c.key, title: c.title, patient: `${c.patient.name}, ${c.patient.age}`, initials: c.patient.initials, portrait: c.patient.portrait})),

    async menuSummary() {
        const progress = await progressData();
        return progress.cases ? `Rank: ${rankFor(bestByCase(progress)).title}` : null;
    },

    caseListHeader(progress) {
        const best = bestByCase(progress), rank = rankFor(best);
        const kit = Object.values(CASES).filter(c => (best[c.key] || 0) >= STARS[0]).map(c => c.kit);
        return h('div', {class: 'doc-rank'},
            h('span', {class: 'sub'}, 'Your rank'), h('b', {}, rank.title),
            rank.next ? h('span', {class: 'sub'}, `${rank.total} of ${rank.next.min} coins to ${rank.next.title}`) : null,
            h('div', {class: 'doc-kit', 'aria-label': 'Your kit'}, kit.length ? kit.map(k => h('span', {}, k)) : h('span', {}, 'Finish a case to add its tool')));
    },

    caseFile(key) { return caseFileNode(CASES[key]); },

    async preload(api, progress) {
        const files = ['three.min.js', 'GLTFLoader.js', 'DRACOLoader.js'];
        for (const [i, file] of files.entries()) {
            await loadScript(file);
            progress((i + 1) / (files.length + 1));
        }
        await fetch(BASE + 'models/clinic.glb');   // warms the cache for the first case
        progress(1);
    },

    drawBackdrop(ctx, t, w, h, images) {
        ctx.fillStyle = '#121212';
        ctx.fillRect(0, 0, w, h);
        const image = images && images.backdrop;
        if (!image) return;
        const scale = Math.max(w / image.width, h / image.height) * 1.08;
        ctx.drawImage(image, (w - image.width * scale) / 2 + Math.sin(t * 0.05) * w * 0.03, (h - image.height * scale) / 2, image.width * scale, image.height * scale);
        ctx.fillStyle = 'rgba(18,18,18,.35)';
        ctx.fillRect(0, 0, w, h);
    },

    create(canvas, api) { return createInstance(api); }
};

function createInstance(api) {
    const ui = api.ui;
    const ring = h('div', {class: 'doc-ring', hidden: true});
    const label = h('div', {class: 'doc-label', hidden: true});
    const overlay = h('div', {class: 'doc-overlay', 'aria-hidden': 'true'}, ring, label);
    const live = h('p', {class: 'sr-only', 'aria-live': 'polite'});
    const loaded = new Set();
    const state = {phase: 'idle', lens: {x: 0, y: 0}, warmth: 0, region: null};
    let stage = null, data = null, session = null, level = 'easy';

    const setTray = nodes => ui.replaceChildren(...nodes.filter(Boolean), live);
    const step = () => session && session.step;
    const lensRadius = () => LEVELS[level].lens * Math.min(stage.canvas.clientWidth, stage.canvas.clientHeight);

    function ensureStage() {
        if (stage) return;
        stage = createStage(api.stage, {reducedMotion: api.reducedMotion});
        api.stage.append(overlay);
        stage.onLost(() => { state.phase = 'lost'; setTray(messageTray('The 3D view stopped.', restore)); });
        const canvas = stage.canvas;
        canvas.addEventListener('pointermove', event => moveLens(event));
        canvas.addEventListener('pointerdown', event => {
            event.preventDefault();
            if (state.phase === 'step' && step().type === 'treat') tapStage(event); else moveLens(event);
        });
        stage.resize();
    }

    async function load(resume = false) {
        state.phase = 'loading';
        setTray(loadingTray());
        try {
            ensureStage();
            for (const url of ['models/clinic.glb', data.model]) {
                if (loaded.has(url)) continue;
                await stage.load(BASE + url);
                loaded.add(url);
            }
        } catch {
            state.phase = 'error';
            setTray(messageTray("Couldn't load the patient.", () => load(resume)));
            return;
        }
        if (resume) showStep(); else intro();
    }

    async function restore() {
        stage.dispose();
        overlay.remove();
        stage = null;
        loaded.clear();
        await load(true);
    }

    function intro() {
        state.phase = 'intro';
        stage.resize();
        stage.shot('cam_intro', {instant: true});
        stage.setLens(null);
        ring.hidden = label.hidden = true;
        setTray(introTray(data, level, () => { state.phase = 'step'; showStep(); }));
    }

    function showStep() {
        state.phase = 'step';
        const s = step();
        stage.shot(s.shot);
        const tray = {index: session.state.stepIndex, count: data.steps.length, label: STEP_LABELS[s.type], prompt: s.prompt};
        if (s.type === 'scan') {
            const box = stage.canvas;
            state.lens = {x: box.clientWidth * 0.78, y: box.clientHeight * 0.72};
            paintLens();
            setTray(stepTray({...tray, feedback: 'The scanner shows bones and ligaments under the skin.'}));
        } else {
            stage.setLens(null);
            ring.hidden = label.hidden = true;
            if (s.type === 'chart') renderChart(tray);
            else renderTreat(tray);
        }
    }

    const feedback = (text, tone = '') => {
        const line = ui.querySelector('#docFeedback');
        if (line) { line.textContent = text; line.className = `doc-feedback ${tone}`.trim(); }
    };
    const coins = () => api.hud({score: coinsFor(session.state.mistakes, level)});
    const nextButton = text => h('button', {class: 'btn primary', type: 'button', id: 'docNext', onclick: () => { session.next(); showStep(); }}, text);

    // ── Chart: toggle the systems, then Check ──
    function renderChart(tray) {
        const toggles = step().options.map(o => h('button', {class: 'doc-toggle', type: 'button', 'aria-pressed': 'false',
            onclick: event => { session.toggle(o.key); event.currentTarget.setAttribute('aria-pressed', String(session.state.picked.has(o.key))); }}, o.label));
        setTray(stepTray({...tray, controls: [h('div', {class: 'doc-grid', role: 'group', 'aria-label': 'Body systems'}, toggles)],
            actions: [h('button', {class: 'btn primary', type: 'button', onclick: check}, 'Check')]}));
    }

    function check() {
        for (const event of session.check()) {
            if (event.type === 'error') feedback(event.text);
            if (event.type === 'mistake') { api.sound('wrong'); api.vibrate(60); feedback(event.text, 'bad'); coins(); }
            if (event.type === 'right') {
                api.sound('apply');
                feedback(event.text, 'ok');
                stage.glow(Object.keys(stage.nodes).filter(name => name.startsWith('inner_')));
                ui.querySelector('.doc-actions').replaceChildren(nextButton('Next: first aid'));
            }
        }
    }

    // ── Treat: pick a tool, then tap the target (or Use on <target>) ──
    function renderTreat(tray) {
        const s = step();
        const tools = s.tools.map(t => h('button', {class: 'doc-toggle', type: 'button', 'aria-pressed': 'false', 'data-tool': t.key, onclick: () => pickTool(t.key)}, t.label));
        const use = h('button', {class: 'btn doc-use', type: 'button', id: 'docUse', hidden: true, onclick: () => applyTool(true)}, `Use on ${s.targetLabel}`);
        setTray(stepTray({...tray, controls: [h('div', {class: 'doc-grid', role: 'group', 'aria-label': 'Tools'}, tools), use]}));
    }

    function pickTool(key) {
        session.pick(key);
        for (const b of ui.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === key));
        ui.querySelector('#docUse').hidden = false;
    }

    function applyTool(onTarget) {
        const events = session.apply(onTarget);
        for (const b of ui.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', 'false');
        const use = ui.querySelector('#docUse');
        if (use) use.hidden = true;
        for (const event of events) {
            if (event.type === 'error') feedback(event.text);
            if (event.type === 'tool' && event.right) {
                api.sound('apply');
                stage.flyTool(event.key);
                const done = ui.querySelector(`[data-tool="${event.key}"]`);
                done.classList.add('done');
                done.prepend(icon('check'));
                feedback(event.text, 'ok');
            }
            if (event.type === 'tool' && !event.right) { api.sound('wrong'); api.vibrate(60); stage.rejectTool(event.key); feedback(event.text, 'bad'); coins(); }
            if (event.type === 'shape') stage.setShape(event.name, event.value);
            if (event.type === 'treated') setTimeout(() => { if (session.next().some(e => e.type === 'file')) showFile(); }, api.reducedMotion ? 0 : 900);
        }
    }

    function tapStage(event) {
        const box = stage.canvas.getBoundingClientRect();
        const region = stage.regionAt(event.clientX - box.left, event.clientY - box.top);
        applyTool(!!region && region.name === step().target);
    }

    // ── The case file: the inner layer on its own behind the tray's case file, then Finish case ──
    function showFile() {
        state.phase = 'file';
        stage.shot('cam_file');
        const c = stage.canvas;
        stage.setLens({x: c.clientWidth / 2, y: c.clientHeight / 2, r: Math.hypot(c.clientWidth, c.clientHeight)});
        ring.hidden = label.hidden = true;
        setTray([caseFileNode(data, finish)]);
    }

    function finish() {
        if (state.finished) return;
        state.finished = true;
        const {score, stats} = session.result();
        api.sound('closed');
        api.gameOver({score, stats, caseKey: data.key});
    }

    function paintLens() {
        const r = lensRadius();
        const {x, y} = state.lens;
        stage.setLens({x, y, r});
        ring.hidden = false;
        Object.assign(ring.style, {left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px`});
        const w = state.warmth;
        ring.style.borderColor = `rgb(${Math.round(63 + (247 - 63) * w)},${Math.round(184 + (201 - 184) * w)},${Math.round(245 + (72 - 245) * w)})`;
        const region = stage.regionAt(x, y);
        const name = region ? region.label : null;
        if (name !== state.region) {
            state.region = name;
            if (name) live.textContent = `Lens over the ${name}`;
        }
    }

    function scanning() {
        return state.phase === 'step' && step() && step().type === 'scan' && !session.state.found;
    }

    function placeLens(x, y) {
        const box = stage.canvas;
        state.lens = {x: Math.max(0, Math.min(box.clientWidth, x)), y: Math.max(0, Math.min(box.clientHeight, y))};
        paintLens();
    }

    function moveLens(event) {
        if (!scanning()) return;
        if (event.pointerType === 'mouse' && event.type === 'pointermove' && event.buttons === 0 && !matchMedia('(hover: hover)').matches) return;
        const box = stage.canvas.getBoundingClientRect();
        placeLens(event.clientX - box.left, event.clientY - box.top - (event.pointerType === 'touch' ? TOUCH_LIFT : 0));
    }

    function scanTick(dt) {
        const target = stage.targetScreen(step().target);
        if (!target) return;
        const dist = Math.hypot(state.lens.x - target.x, state.lens.y - target.y);
        const warmth = hintWarmth(dist, target.r, level);
        if (warmth !== state.warmth) { state.warmth = warmth; paintLens(); }
        for (const event of session.scan(dt, dist, target.r)) if (event.type === 'found') found(target, event.text);
    }

    function found(target, text) {
        api.sound('found');
        api.vibrate(30);
        state.lens = {x: target.x, y: target.y};
        paintLens();
        const s = step();
        label.replaceChildren(s.label, h('small', {}, s.sublabel));
        Object.assign(label.style, {left: `${target.x + lensRadius() + 8}px`, top: `${Math.max(8, target.y - lensRadius())}px`});
        label.hidden = false;
        api.hud({score: coinsFor(session.state.mistakes, level)});
        setTray(stepTray({index: session.state.stepIndex, count: data.steps.length, label: STEP_LABELS[s.type], prompt: s.prompt, feedback: text, tone: 'ok',
            actions: [h('button', {class: 'btn primary', type: 'button', id: 'docNext', onclick: () => { label.hidden = true; session.next(); showStep(); }}, 'Next: chart the case')]}));
    }

    if (new URLSearchParams(location.search).has('seed')) {
        window.__doc = {
            get phase() { return state.phase; },
            get step() { return step() ? step().type : null; },
            get idle() { return !!stage && stage.idle && state.phase !== 'loading'; },
            get region() { return state.region; },
            get lens() { return {...state.lens}; },
            target() {
                const box = stage.canvas.getBoundingClientRect(), t = stage.targetScreen(step() ? step().target || 'target_acl' : 'target_acl');
                return t && {x: box.left + t.x, y: box.top + t.y, r: t.r};
            },
            scanAt(x, y) { const box = stage.canvas.getBoundingClientRect(); placeLens(x - box.left, y - box.top); },
            shape: name => stage.shape(name),
            get stage() { return stage; },
            loseContext: () => stage.forceContextLoss()
        };
    }

    return {
        get state() { return state; },
        start(nextLevel, caseKey) {
            level = nextLevel;
            data = CASES[caseKey];
            session = createCase(data, level);
            state.warmth = 0;
            state.region = null;
            state.finished = false;
            api.hud({score: 100});
            load();
        },
        holdClock() { return state.phase === 'loading' || state.phase === 'error' || state.phase === 'lost'; },
        update(dt) {
            if (!stage) return;
            stage.resize();
            stage.update(dt);
            if (scanning()) scanTick(dt);
        },
        draw() { if (stage) stage.render(); },
        pointer() {},
        key(code) {
            if (!scanning()) return false;
            const box = stage.canvas, stepPx = 0.04 * Math.min(box.clientWidth, box.clientHeight);
            const move = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[code];
            if (move) { placeLens(state.lens.x + move[0] * stepPx, state.lens.y + move[1] * stepPx); return true; }
            if (code === 'Enter' || code === 'NumpadEnter') {
                const target = stage.targetScreen(step().target);
                const dist = Math.hypot(state.lens.x - target.x, state.lens.y - target.y);
                for (const event of session.scan(HOLD_SECONDS, dist, target.r)) if (event.type === 'found') found(target, event.text);
                return true;
            }
            return false;
        },
        destroy() { if (stage) stage.dispose(); overlay.remove(); }
    };
}
