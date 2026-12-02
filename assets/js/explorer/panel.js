// Info panel overlay: open/close with a remembered preference, the header, and the body sections.
// The body skeleton is built once; later renders only fill and show or hide its sections.
import {icon} from './icons.js';
import {panelDefault, splitLinks, safeUrl} from './format.js';

const STORAGE_KEY = 'anatomy.panelOpen';
let els = null, practiceEntries = [];
const byId = id => els.panel.querySelector('#' + id);

function readPreference() {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}
function writePreference(open) {
    try { localStorage.setItem(STORAGE_KEY, open ? '1' : '0'); } catch { /* storage blocked: keep the in-memory state */ }
}

function create(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
}
function section(id, heading) {
    const node = create('section', {id, className: 'info-section', hidden: true});
    if (heading) node.append(create('h3', {className: 'info-section__title', textContent: heading}));
    return node;
}

function buildSkeleton(body) {
    // The selected card shows only the part's name; details live in the hover and trivia bubbles.
    const selected = section('selectedPart');
    selected.classList.add('selected-card');
    selected.setAttribute('aria-live', 'polite');
    selected.append(create('h3', {id: 'selectedPartTitle', className: 'selected-card__title'}), create('ul', {id: 'selectedPartList', className: 'info-list', hidden: true}));
    const clusters = section('sysClusters', 'Study by section');
    clusters.append(
        create('p', {className: 'info-hint', textContent: 'Lay a group of parts out side by side, each with its name, and learn them as a set.'}),
        create('div', {id: 'clusterList', className: 'practice-choices'})
    );
    const description = section('sysDescription', 'Description');
    const does = section('sysDoes', 'What it does');
    does.append(create('p'));
    const functions = section('sysFunctions', 'Functions');
    functions.append(create('ul', {className: 'info-list'}));
    const practice = section('practice', 'Quick practice');
    practice.append(
        create('p', {className: 'info-hint', textContent: "Practice with your teacher's structure descriptions. This activity is ungraded."}),
        create('button', {type: 'button', id: 'practiceButton', className: 'panel-btn', textContent: 'Practice a structure'}),
        create('p', {id: 'practicePrompt'}),
        create('div', {id: 'practiceChoices', className: 'practice-choices'}),
        create('p', {id: 'practiceResult', className: 'practice-result', role: 'status'})
    );
    const related = section('relatedContent', 'Related lessons');
    related.append(
        create('p', {className: 'info-hint', textContent: 'Open a module to view and manage its lessons.'}),
        create('div', {id: 'relatedModules', className: 'related-list', role: 'status'})
    );
    const sources = section('sysSources', 'Sources');
    sources.append(create('ul', {className: 'info-list info-list--links'}), create('p', {className: 'source-note', hidden: true}));
    body.replaceChildren(section('teacherTools'), selected, description, does, functions, clusters, practice, related, sources);
    body.querySelector('#practiceButton').addEventListener('click', startPractice);
}

const externalLink = (href, text) => create('a', {href, target: '_blank', rel: 'noopener noreferrer', textContent: text});

// Quick practice (ungraded): show one structure's description and pick its name from up to four choices.
function startPractice() {
    if (practiceEntries.length < 2) return;
    const target = practiceEntries[Math.floor(Math.random() * practiceEntries.length)];
    const others = practiceEntries.filter(entry => entry !== target);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    const choices = [target, ...others.slice(0, 3)];
    for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    byId('practicePrompt').textContent = target.description;
    byId('practiceResult').textContent = '';
    byId('practiceChoices').replaceChildren(...choices.map(choice => {
        const button = create('button', {type: 'button', className: 'panel-btn', textContent: choice.name});
        button.addEventListener('click', () => {
            byId('practiceResult').textContent = choice === target ? 'Correct. ' + target.description : 'Try again. Read the description carefully.';
        });
        return button;
    }));
}

// Fills every section for a system (ExplorerSystem from data.js). Empty sections hide.
export function renderPanel(system) {
    renderHeader(system.name, system.summary);
    renderAbout(system);

    practiceEntries = system.structures.filter(structure => structure.description);
    byId('practice').hidden = practiceEntries.length < 2;
    byId('practicePrompt').textContent = '';
    byId('practiceResult').textContent = '';
    byId('practiceChoices').replaceChildren();

    const sources = byId('sysSources');
    const links = sources.querySelector('ul');
    links.replaceChildren(...system.sources.filter(source => safeUrl(source.url)).map(source => create('li', {}, externalLink(source.url, source.title || source.url))));
    links.hidden = !links.children.length;
    const note = sources.querySelector('.source-note');
    note.replaceChildren(...splitLinks(system.sourceNote).map(part => (part.href && safeUrl(part.href) ? externalLink(part.href, part.text) : document.createTextNode(part.text))));
    note.hidden = !system.sourceNote;
    sources.hidden = links.hidden && note.hidden;
}

// Description, What it does and Functions: the whole system's (a system has no "does"; its summary is in the header)
// or a clicked part's ({description, does, functions} from part-facts.js aboutPart). Empty sections hide.
export function renderAbout({description = '', does = '', functions = []}) {
    const box = byId('sysDescription');
    box.querySelectorAll('p').forEach(p => p.remove());
    box.append(...description.split(/\n\s*\n/).filter(Boolean).map(text => create('p', {textContent: text.trim()})));
    box.hidden = !description;
    byId('sysDoes').querySelector('p').textContent = does;
    byId('sysDoes').hidden = !does;
    byId('sysFunctions').querySelector('ul').replaceChildren(...functions.map(text => create('li', {textContent: text})));
    byId('sysFunctions').hidden = !functions.length;
}

// The system's study clusters as buttons; onPick(cluster) highlights one. Hidden when the system has none.
export function renderClusters(list, onPick) {
    byId('clusterList').replaceChildren(...list.map(cluster => {
        const button = create('button', {type: 'button', className: 'panel-btn', textContent: cluster.name});
        button.addEventListener('click', () => onPick(cluster));
        return button;
    }));
    byId('sysClusters').hidden = !list.length;
}

// Shows the selected part's name (or a cluster's name and its parts in info.items), or hides the card with null.
export function renderSelection(info) {
    const card = byId('selectedPart');
    if (!info) {
        const hadFocus = card.contains(document.activeElement);
        card.hidden = true;
        if (hadFocus) byId('sysName').focus(); // keep keyboard users in the panel, not back at the page start
        return;
    }
    byId('selectedPartTitle').textContent = info.title;
    const list = byId('selectedPartList');
    list.replaceChildren(...(info.items || []).map(text => create('li', {textContent: text})));
    list.hidden = !info.items?.length;
    card.hidden = false;
    // Scroll only the panel (never its overflow-hidden ancestors) so the card is visible below the sticky header.
    const header = els.panel.querySelector('.info-panel__header');
    if (card.getBoundingClientRect().top < header.getBoundingClientRect().bottom) {
        els.panel.scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    }
}

export function initPanel({panel, toggle, explorer, onChange}) {
    // The panel's own "Description" header hides it, like the toolbar's info button: it shrinks into the "Description"
    // corner button (#infoPill), which brings it back.
    els = {panel, toggle, explorer, onChange, header: panel.querySelector('#infoToggle'), pill: explorer.querySelector('#infoPill')};
    buildSkeleton(panel.querySelector('#infoBody'));
    panel.querySelector('#sysName').tabIndex = -1; // focus target when the selected card closes
    els.pill.querySelector('.info-pill__icon').innerHTML = icon('info');
    for (const button of [els.header, els.pill]) button.addEventListener('click', togglePanel);
    setOpen(panelDefault(readPreference(), matchMedia('(min-width: 768px)').matches), {persist: false});
}

export function setOpen(open, {persist = true} = {}) {
    const hadFocus = els.panel.contains(document.activeElement), pillFocus = document.activeElement === els.pill;
    els.panel.classList.toggle('is-open', open);
    els.explorer.classList.toggle('is-panel-open', open);
    for (const button of [els.toggle, els.header, els.pill]) button.setAttribute('aria-expanded', String(open));
    if (persist) writePreference(open);
    // Keyboard focus follows the panel into its corner button and back out to its header.
    if (!open && hadFocus) els.pill.focus();
    if (open && pillFocus) els.header.focus();
    els.onChange?.(open);
}

export const isOpen = () => els.panel.classList.contains('is-open');
export const togglePanel = () => setOpen(!isOpen());

export function renderHeader(name, summary) {
    els.panel.querySelector('#sysName').textContent = name;
    const line = els.panel.querySelector('#sysSummary');
    line.textContent = summary || '';
    line.hidden = !summary;
}
