// Entry point of the 3D Anatomy Explorer on the student and teacher pages.
// Loads anatomy content, builds the system chips, wires the in-viewer toolbar and keyboard shortcuts,
// shows the viewer's state overlay, records student exploration analytics, and connects the viewer
// (viewer.js) to the info panel (panel.js). Relies on the classic-script globals AnatomyData,
// AnatomyLayersCore, AnatomyViewer, API_BASE and Auth that the page loads before this module.
import * as viewer from './viewer.js?v=20261129-body1';
import {initPanel, setOpen, isOpen, togglePanel, renderHeader, renderPanel, renderAbout, renderSelection, renderClusters} from './panel.js?v=20261202-desc1';
import {icon} from './icons.js';
import {mergeSystem} from './data.js';
import {factsFor, aboutPart} from './part-facts.js?v=20261201-about4';
import {shortcutAction, stageState, panelDefault, inCluster} from './format.js?v=20261102-cluster1';

const $ = id => document.getElementById(id);
const teacherExplorer = document.body.dataset.anatomyRole === 'teacher';
const studentPreview = teacherExplorer && new URLSearchParams(location.search).get('preview') === 'student';
const explorer = $('explorer'), chipBox = $('systemChips'), stateBox = $('viewerState'), live = $('explorerLive');
const systemsMenu = $('systemsMenu'), systemsToggle = $('systemsToggle'), systemsCount = $('systemsCount');
const toolbar = explorer.querySelector('.toolbar');
const toolButtons = [...toolbar.querySelectorAll('.tool-btn')];
const tool = action => toolbar.querySelector(`[data-action="${action}"]`);
const VIEW_TOOLS = ['zoom-in', 'zoom-out', 'reset', 'rotate', 'save'];
const TOOL_ICONS = {'zoom-in': 'zoom-in', 'zoom-out': 'zoom-out', reset: 'reset', rotate: 'rotate', save: 'save', fullscreen: 'maximize', info: 'info'};
const LEGACY_NOTE = "This model isn't part of the layered body, so it's shown on its own.";

let merged = new Map(), contextSystem = null, viewerReady = false, clusters = {};
let stageMessage = 'Loading anatomy content…', failedId = null;
let activeSeconds = 0, lastTick = Date.now(), interactions = 0, contextVersion = 0, focusVersion = 0, rovingIndex = 0;
const viewed = new Set();
const enabledOrder = []; // ids of switched-on systems, oldest first
let teacherHooks = {onContext() {}};

function announce(message) {
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = message; });
}

// ── State overlay and tool availability ──
const stateSpinner = Object.assign(document.createElement('span'), {className: 'viewer__spinner'});
stateSpinner.setAttribute('aria-hidden', 'true');
const stateText = Object.assign(document.createElement('p'), {className: 'viewer__message'});
const retryButton = Object.assign(document.createElement('button'), {type: 'button', className: 'viewer__retry', textContent: 'Retry'});
retryButton.addEventListener('click', () => {
    const system = AnatomyData.getSystem(retryButton.dataset.system);
    failedId = null;
    if (system) toggleSystem(system);
});
stateBox.append(stateSpinner, stateText, retryButton);

function updateStage() {
    const loading = enabledOrder.map(id => viewer.layerState(id)).find(state => state && state.status === 'loading') || null;
    const state = stageMessage ? {kind: 'message', message: stageMessage}
        : stageState({viewerReady, hasVisible: viewer.hasVisibleLayer(), loading, contextHasModel: !contextSystem || Boolean(contextSystem.modelUrl), failedId});
    const retryHadFocus = document.activeElement === retryButton;
    stateBox.hidden = state.kind === 'ready';
    stateBox.dataset.kind = state.kind;
    stateSpinner.hidden = state.kind !== 'loading';
    retryButton.hidden = state.kind !== 'error';
    if (retryHadFocus && retryButton.hidden) $('anatomyCanvas').focus(); // Retry hides while the model reloads
    retryButton.dataset.system = state.retryId || '';
    if (stateText.textContent !== state.message) stateText.textContent = state.message;
    setViewToolsEnabled(state.kind === 'ready');
}

function setViewToolsEnabled(enabled) {
    VIEW_TOOLS.forEach(action => {
        const button = tool(action);
        button.disabled = !enabled;
        button.setAttribute('aria-disabled', String(!enabled));
    });
    syncRoving();
}

// ── Toolbar: one Tab stop, arrow keys move between enabled buttons ──
function syncRoving() {
    const enabled = toolButtons.filter(button => !button.disabled);
    if (!enabled.includes(toolButtons[rovingIndex])) rovingIndex = toolButtons.indexOf(enabled[0]);
    toolButtons.forEach((button, index) => { button.tabIndex = index === rovingIndex ? 0 : -1; });
}
toolbar.addEventListener('focusin', event => {
    const index = toolButtons.indexOf(event.target);
    if (index >= 0) { rovingIndex = index; syncRoving(); }
});
toolbar.addEventListener('keydown', event => {
    const steps = toolbar.getAttribute('aria-orientation') === 'vertical' ? {ArrowUp: -1, ArrowDown: 1} : {ArrowLeft: -1, ArrowRight: 1};
    const enabled = toolButtons.filter(button => !button.disabled);
    const index = enabled.indexOf(document.activeElement);
    if (index < 0) return;
    let next;
    if (event.key in steps) next = (index + steps[event.key] + enabled.length) % enabled.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    else return;
    event.preventDefault();
    enabled[next].focus();
});
const narrow = matchMedia('(max-width: 767.98px)'); // bottom sheet and horizontal toolbar
const syncOrientation = () => toolbar.setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical');
narrow.addEventListener('change', syncOrientation);

// Keep the model centred in the part of the canvas the open panel (or bottom sheet) leaves visible.
function updateViewInset() {
    const panel = $('infoPanel');
    if (!isOpen()) viewer.setViewInset(0, 0);
    else if (narrow.matches) viewer.setViewInset(0, panel.offsetHeight);
    else viewer.setViewInset(panel.offsetWidth + parseFloat(getComputedStyle(panel).right || '0'), 0);
}
new ResizeObserver(updateViewInset).observe(explorer);

const actions = {
    'zoom-in': () => viewer.zoomStep(1),
    'zoom-out': () => viewer.zoomStep(-1),
    reset: () => { if (viewer.focusedPart()) exitFocus(); viewer.reset(); },
    rotate: () => tool('rotate').setAttribute('aria-pressed', String(viewer.toggleRotate())),
    save: async () => {
        if (await viewer.saveImage(contextSystem?.id)) return;
        console.warn('Image could not be saved.');
        announce('Image could not be saved.');
    },
    fullscreen: () => viewer.toggleFullscreen(explorer),
    info: () => togglePanel()
};
toolbar.addEventListener('click', event => {
    const button = event.target.closest('.tool-btn');
    if (button && !button.disabled) actions[button.dataset.action]?.();
});
viewer.onFullscreenChange(explorer, on => {
    const button = tool('fullscreen');
    button.innerHTML = icon(on ? 'minimize' : 'maximize');
    button.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
    button.dataset.tip = on ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
});

// ── Keyboard: shortcuts, then Escape leaves part focus before pseudo-fullscreen ──
document.addEventListener('keydown', event => {
    const action = shortcutAction(event);
    const button = action && tool(action);
    if (!button || button.disabled) return;
    event.preventDefault();
    actions[action]();
});
window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && viewer.focusedPart()) { event.stopImmediatePropagation(); exitFocus(); }
}, true);
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && viewer.exitPseudoFullscreen(explorer)) tool('fullscreen').focus();
});

// ── Part focus ──
// A structure is mapped in the system whose model holds the part (its layer), which can differ from the part's own system.
function structureFor(part) {
    const {structure, layerId, system_id: own} = part.userData;
    return structure || [layerId, own].map(id => AnatomyLayersCore.matchStructure(AnatomyData.getSystem(id)?.structures, part)).find(Boolean) || null;
}
const systemNames = () => Object.fromEntries(AnatomyData.systems.map(system => [system.id, system.name]));
function recordView(name) { if (name) { viewed.add(name); interactions++; } }
async function afterFocus(part) {
    const version = ++focusVersion;
    const system = AnatomyData.getSystem(part.userData.system_id);
    if (system && system.id !== contextSystem?.id) await setContext(system);
    if (version !== focusVersion) return;
    const structure = structureFor(part);
    renderSelection(AnatomyLayersCore.partInfo(part.userData, systemNames(), structure));
    renderAbout(aboutPart(part.userData.name || '', part.userData.system_id, structure?.desc || part.userData.description || ''));
    recordView(structure?.name || part.userData.name);
}
function exitFocus() {
    focusVersion++;
    hideTrivia();
    viewer.clearHighlight();
    renderSelection(null);
    if (contextSystem) renderAbout(contextSystem); // back to the whole system's description
    // Leaving a section tray brings back the menus it moved out of the way.
    if (trayRestore) { setOpen(trayRestore.panel, {persist: false}); setSystemsOpen(trayRestore.systems, {persist: false}); trayRestore = null; }
}
let trayRestore = null;
// Everyday name, scientific name and trivia; the part's own name keeps its "(left)"/"(right)".
function partFacts(part) {
    const facts = factsFor(part.userData.name);
    return facts?.trivia ? facts : factsFor(structureFor(part)?.name || part.userData.name);
}
// The comic trivia bubble pinned to the clicked point; it follows the point while the camera moves.
const triviaBubble = document.createElement('div');
triviaBubble.className = 'part-trivia'; triviaBubble.hidden = true; triviaBubble.setAttribute('role', 'status');
triviaBubble.innerHTML = '<button type="button" class="part-trivia__close" aria-label="Close trivia">✕</button><strong>Did you know?!</strong><p></p>';
let stopTrivia = () => {};
function hideTrivia() { stopTrivia(); triviaBubble.hidden = true; }
triviaBubble.querySelector('button').addEventListener('click', hideTrivia);
// The part of the viewer the info panel does not cover: a side panel on wide screens, a bottom sheet on narrow ones.
function freeArea(box) {
    const area = {right: box.clientWidth, bottom: box.clientHeight};
    const panel = $('infoPanel');
    if (!panel || (!isOpen() && !narrow.matches)) return area; // hidden on a phone, its header still bars the bottom
    const p = panel.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (p.left - b.left > b.width / 2) area.right = p.left - b.left;
    else if (p.top - b.top > b.height / 3) area.bottom = p.top - b.top;
    return area;
}
function showTrivia(part) {
    hideTrivia();
    const trivia = part && partFacts(part)?.trivia;
    if (!trivia) return;
    if (!triviaBubble.isConnected) $('anatomyCanvas').parentElement.append(triviaBubble);
    triviaBubble.querySelector('p').textContent = trivia;
    triviaBubble.hidden = false;
    stopTrivia = viewer.followPart(part, ({x, y, behind}) => {
        const area = freeArea(triviaBubble.parentElement), w = triviaBubble.offsetWidth, h = triviaBubble.offsetHeight;
        // Sit right of the part, flip left when that runs past the free area, and keep the whole bubble inside it.
        const flip = x + 28 + w > area.right && x - 28 - w >= 0;
        triviaBubble.classList.toggle('is-flipped', flip);
        triviaBubble.style.left = Math.max(8, Math.min(flip ? x - 28 - w : x + 28, area.right - w - 8)) + 'px';
        triviaBubble.style.top = Math.max(8, Math.min(y - h + 40, area.bottom - h - 8)) + 'px';
        triviaBubble.style.visibility = behind ? 'hidden' : '';
    });
}
// A study section: switch its system on if needed, then lay its pieces out in the tray beside the body, named.
// A piece is a part ("Femur") or a named group of parts ({name: "Carpals", parts: [...]}) shown as one.
async function pickCluster(cluster) {
    const system = AnatomyData.getSystem(contextSystem.id);
    if (!enabledOrder.includes(system.id)) await toggleSystem(system);
    const layer = viewer.layerState(system.id);
    if (layer?.status !== 'ready') { announce(`Wait for the ${system.name} to finish loading.`); return; }
    // A name without a side takes one copy, the left one, so a pair shows once; a name with a side takes that part.
    const all = [...layer.parts.values()], groups = [], names = [];
    const find = entry => { const found = all.filter(p => inCluster(entry, p.userData.name)); return found.find(p => !p.userData.name.endsWith(' (right)')) || found[0]; };
    for (const piece of cluster.parts) {
        const group = (piece.parts || [piece]).map(find).filter(Boolean);
        if (group.length) { groups.push(group); names.push(piece.name || piece); }
    }
    if (!groups.length) { announce(`${cluster.name} is not in this model.`); return; }
    focusVersion++;
    hideTrivia();
    // The tray needs the whole viewer: fold the systems menu and the info panel away until the tray closes
    // (the info button brings the panel back to pick another section).
    trayRestore ??= {panel: isOpen(), systems: !systemsMenu.classList.contains('is-collapsed')};
    setOpen(false, {persist: false});
    setSystemsOpen(false, {persist: false});
    viewer.openTray(groups, names);
    renderSelection({title: cluster.name, items: names});
    renderAbout(contextSystem);
    groups.flat().forEach(part => viewed.add(part.userData.name.replace(/ \((left|right)\)$/, ''))); interactions++;
    announce(`${cluster.name}: ${names.length} structures laid out beside the body.`);
}
function handlePartClick(part) {
    showTrivia(part);
    if (part) {
        viewer.focusPart(part);
        if (!isOpen()) setOpen(true, {persist: false});
        afterFocus(part);
    } else if (viewer.focusedPart()) exitFocus();
}

// ── Context system: the panel shows the last clicked part's system, otherwise the last one switched on ──
async function flushExploration() {
    if (teacherExplorer || !contextSystem || activeSeconds < 1) return;
    const payload = {system_id: contextSystem.system_id, duration_secs: Math.floor(activeSeconds), interactions, structures_viewed: [...viewed]};
    activeSeconds = 0; interactions = 0; viewed.clear();
    try {
        const response = await fetch(API_BASE + '/analytics/exploration.php', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload), credentials: 'same-origin', keepalive: true});
        if (!response.ok) console.warn('Exploration progress could not be saved.');
    } catch { console.warn('Exploration progress could not be saved.'); }
}
async function setContext(raw) {
    const version = ++contextVersion;
    await flushExploration();
    if (version !== contextVersion) return;
    contextSystem = merged.get(raw.id);
    renderPanel(contextSystem);
    renderClusters(clusters[contextSystem.id] || [], pickCluster);
    if (!viewer.focusedPart()) renderSelection(null);
    teacherHooks.onContext(contextSystem);
    updateStage();
}

// ── Body systems panel: its header collapses or expands the list in place; the choice is remembered ──
const SYSTEMS_KEY = 'anatomy.systemsOpen';
function setSystemsOpen(open, {persist = true} = {}) {
    systemsMenu.classList.toggle('is-collapsed', !open);
    chipBox.inert = !open; // out of the tab order and accessibility tree at once, not after the slide
    systemsToggle.setAttribute('aria-expanded', String(open));
    if (persist) { try { localStorage.setItem(SYSTEMS_KEY, open ? '1' : '0'); } catch { /* storage blocked: keep the in-memory state */ } }
}
systemsToggle.addEventListener('click', () => setSystemsOpen(systemsMenu.classList.contains('is-collapsed')));
let storedSystemsOpen = null;
try { storedSystemsOpen = localStorage.getItem(SYSTEMS_KEY); } catch { /* storage blocked */ }
setSystemsOpen(panelDefault(storedSystemsOpen, !narrow.matches), {persist: false});

function createChip(system) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'system-chip'; button.dataset.system = system.id;
    if (!system.modelUrl) button.dataset.model = 'none';
    button.setAttribute('role', 'switch'); button.setAttribute('aria-checked', 'false');
    const dot = document.createElement('span'); dot.className = 'system-chip__dot'; dot.style.setProperty('--system-color', system.color || '#64748b');
    const text = document.createElement('span'); text.className = 'system-chip__text';
    const name = document.createElement('span'); name.className = 'system-chip__name';
    // The Male | Female buttons already say whose body it is, so the toggle reads just "Reproductive System".
    name.textContent = system.name.replace(/^(Male|Female) (?=Reproductive)/, '') + (teacherExplorer && !studentPreview && !system.isActive ? ' (hidden)' : '');
    const status = document.createElement('span'); status.className = 'system-chip__status';
    text.append(name, status);
    const toggle = document.createElement('span'); toggle.className = 'system-chip__switch'; toggle.setAttribute('aria-hidden', 'true');
    button.append(dot, text, toggle);
    // A system's switch shows the whole system, so it lets go of a clicked part first.
    button.addEventListener('click', () => { if (viewer.focusedPart()) exitFocus(); toggleSystem(system); });
    return button;
}
function renderChip(system) {
    const button = chipBox.querySelector(`[data-system="${CSS.escape(system.id)}"]`);
    if (!button) return;
    button.setAttribute('aria-checked', String(enabledOrder.includes(system.id)));
    button.querySelector('.system-chip__status').textContent = AnatomyLayersCore.toggleStatus(system, viewer.layerState(system.id));
}
function renderAll() {
    AnatomyData.systems.forEach(renderChip);
    systemsCount.textContent = enabledOrder.length ? ` · ${enabledOrder.length} on` : ' · none on';
    updateStage();
}

function disableSystem(id) {
    const index = enabledOrder.indexOf(id);
    if (index < 0) return;
    const next = AnatomyLayersCore.contextAfterDisable(enabledOrder, id, contextSystem?.id);
    const focusedHere = viewer.focusedPart()?.userData.layerId === id;
    enabledOrder.splice(index, 1);
    viewer.setLayer(AnatomyData.getSystem(id), false);
    if (focusedHere) exitFocus();
    if (next && next !== contextSystem?.id) setContext(AnatomyData.getSystem(next));
}
async function toggleSystem(system) {
    if (!viewerReady || !system.modelUrl) { await setContext(system); return; }
    if (enabledOrder.includes(system.id)) { disableSystem(system.id); renderAll(); return; }
    enabledOrder.push(system.id);
    setContext(system);
    renderAll();
    const layer = await viewer.setLayer(system, true, () => { renderChip(system); updateStage(); });
    // Switched off while loading, or off and on again: a newer load now owns this system.
    if (!enabledOrder.includes(system.id) || viewer.layerState(system.id) !== layer) { renderAll(); return; }
    if (layer.status === 'error') {
        enabledOrder.splice(enabledOrder.indexOf(system.id), 1);
        failedId = system.id;
    } else if (layer.status === 'ready') {
        failedId = null;
        // A model made outside the layered export has its own frame, so it is never mixed with other layers.
        let replacedLegacy = false;
        for (const other of [...enabledOrder]) {
            if (other === system.id) continue;
            const state = viewer.layerState(other);
            if (state && state.status === 'ready' && !state.layered) replacedLegacy = true;
            if (!layer.layered || (state && state.status === 'ready' && !state.layered)) disableSystem(other);
        }
        if (!layer.layered) { viewer.fit(); announce(LEGACY_NOTE); }
        else if (replacedLegacy) viewer.fit(); // the view was framed for the other model's own coordinates
    }
    renderAll();
}

// ── Body: Male shows today's model. Female loads each system's female body (viewer.setBodySex) and lists the
//    Female Reproductive System in place of the male one; a reproductive system that was on stays on, swapped. ──
let bodySex = 'male';
const bodyButtons = [...document.querySelectorAll('.body-sex__btn')];
function renderBodyButtons() { bodyButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.sex === bodySex))); }
function renderChipList() { chipBox.replaceChildren(...AnatomyLayersCore.bodySystems(AnatomyData.systems, bodySex).map(createChip)); }
async function setBody(sex) {
    if (sex === bodySex || !merged.size) return;
    bodySex = sex;
    renderBodyButtons();
    if (viewer.focusedPart()) exitFocus(); // a focused part or section may belong to the other body
    const {REPRODUCTIVE} = AnatomyLayersCore, other = REPRODUCTIVE[sex === 'female' ? 'male' : 'female'];
    const target = AnatomyData.getSystem(REPRODUCTIVE[sex]); // null when the student preview hides it
    const wasOn = enabledOrder.includes(other);
    if (wasOn) disableSystem(other);
    renderChipList();
    const swapping = viewer.setBodySex(sex);
    if (wasOn && target) await toggleSystem(target);
    else if (contextSystem?.id === other && target) await setContext(target);
    announce(`Showing the ${sex} body.`);
    renderAll();
    await swapping;
    renderAll();
}
bodyButtons.forEach(button => button.addEventListener('click', () => setBody(button.dataset.sex)));

// ── Analytics timers (students only) ──
if (!teacherExplorer) {
    setInterval(() => { const now = Date.now(); if (!document.hidden && contextSystem) activeSeconds += Math.min((now - lastTick) / 1000, 2); lastTick = now; }, 1000);
    setInterval(flushExploration, 45000);
    window.addEventListener('pagehide', flushExploration);
    document.addEventListener('visibilitychange', () => { lastTick = Date.now(); if (document.hidden) flushExploration(); });
}

// Test and debugging hook.
window.AnatomyExplorer = {
    get contextSystem() { return contextSystem; },
    set activeSeconds(value) { activeSeconds = value; },
    selectPart: handlePartClick, // what clicking a part on the model does (null clicks empty space)
    flushExploration
};

// ── Start ──
Object.entries(TOOL_ICONS).forEach(([action, name]) => { tool(action).innerHTML = icon(name); });
initPanel({panel: $('infoPanel'), toggle: tool('info'), explorer, onChange: updateViewInset});
syncOrientation();
updateStage();
(async () => {
    if (!await Auth.requireAuth(teacherExplorer ? 'teacher' : 'student')) return;
    try {
        // Study clusters are optional: a missing or broken file only hides "Study by section".
        [clusters] = await Promise.all([
            fetch('../system_model/layers/clusters.json').then(response => (response.ok ? response.json() : {})).catch(() => ({})),
            AnatomyData.load()
        ]);
        if (studentPreview) AnatomyData.systems = AnatomyData.systems.filter(s => s.isActive);
        if (teacherExplorer) teacherHooks = (await import('./teacher.js')).initTeacher({preview: studentPreview});
        const systems = AnatomyData.systems;
        if (!systems.length) {
            chipBox.textContent = 'No body systems yet.';
            stageMessage = 'No anatomy content has been published yet.';
            renderHeader('Anatomy content is coming soon', '');
            updateStage();
            return;
        }
        viewerReady = viewer.init($('anatomyCanvas'), {onPartClick: handlePartClick, labelFor: partFacts});
        updateViewInset();
        const params = new URLSearchParams(location.search);
        const lessonId = studentPreview ? null : params.get('lesson_id');
        if (lessonId) {
            const response = await fetch(API_BASE + '/lessons.php?id=' + encodeURIComponent(lessonId));
            const result = await response.json();
            if (result.success && /\.glb$/i.test(result.data.media_url || '')) {
                const system = AnatomyData.getSystem(result.data.system_code);
                if (system) { system.modelUrl = result.data.media_url; system.femaleModelUrl = null; system.name = result.data.title; }
            }
        }
        merged = new Map(systems.map(s => [s.id, mergeSystem(s)]));
        // A link to the female reproductive system opens the female body.
        bodySex = params.get('system') === AnatomyLayersCore.REPRODUCTIVE.female ? 'female' : 'male';
        await viewer.setBodySex(bodySex);
        renderBodyButtons();
        renderChipList();
        stageMessage = '';
        const first = AnatomyData.getSystem(params.get('system')) || systems.find(s => s.modelUrl) || systems[0];
        await toggleSystem(first);
        renderAll();
    } catch (error) {
        console.warn('Unable to load anatomy content.', error);
        stageMessage = 'Unable to load anatomy content. Reload the page to try again.';
        updateStage();
    }
})();
