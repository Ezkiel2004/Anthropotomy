// Barangay Doc tray (spec section 1): the DOM the game owns in #gameUi, and the case file panel.

const ICONS = '../assets/icons/interface.svg?v=20261112-icons5';
const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (key === 'class') node.className = value;
        else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
        else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
    return node;
}

export function icon(id) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ui-icon');
    svg.setAttribute('viewBox', '0 0 256 256');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', `${ICONS}#${id}`);
    svg.append(use);
    return svg;
}

export const face = patient => patient.portrait
    ? h('img', {class: 'doc-face', src: `../assets/games/barangay-doc/${patient.portrait}`, alt: ''})
    : h('span', {class: 'doc-face', 'aria-hidden': 'true'}, patient.initials);

// One step's tray: header, prompt, the step's controls, the feedback line and an action button row.
export function stepTray({index, count, label, prompt, controls = [], feedback = '', tone = '', actions = []}) {
    return [
        h('p', {class: 'doc-step'}, `Step ${index + 1} of ${count}: ${label}`),
        h('p', {class: 'doc-prompt'}, prompt),
        ...controls,
        h('p', {class: `doc-feedback ${tone}`.trim(), 'aria-live': 'polite', id: 'docFeedback'}, feedback),
        actions.length ? h('div', {class: 'doc-actions'}, actions) : null
    ];
}

export function introTray(data, level, onStart) {
    return [
        h('p', {class: 'doc-step'}, `Case ${data.number} · ${level[0].toUpperCase()}${level.slice(1)}`),
        h('div', {class: 'doc-patient'}, face(data.patient),
            h('div', {}, h('b', {}, `${data.patient.name}, ${data.patient.age}`), h('span', {}, data.patient.complaint))),
        h('div', {class: 'doc-actions'}, h('button', {class: 'btn primary', type: 'button', id: 'docStart', onclick: onStart}, icon('play'), 'Start'))
    ];
}

export function messageTray(text, retry) {
    return [
        h('p', {class: 'doc-feedback', role: 'status'}, text),
        retry ? h('div', {class: 'doc-actions'}, h('button', {class: 'btn', type: 'button', id: 'docRetry', onclick: retry}, icon('arrows-clockwise'), 'Retry')) : null
    ];
}

export function loadingTray() {
    return [h('p', {class: 'doc-feedback', role: 'status'}, 'Getting the patient ready…'), h('div', {class: 'progress doc-progress'}, h('span', {}))];
}

// The case file: a heading, a real table of parts, the chain of effects and the closing line.
export function caseFileNode(data, finish) {
    return h('div', {class: 'doc-file'},
        h('h3', {}, `Case file: ${data.title}`),
        h('table', {},
            h('thead', {}, h('tr', {}, h('th', {scope: 'col'}, 'Part'), h('th', {scope: 'col'}, 'Structure'), h('th', {scope: 'col'}, 'Function'))),
            h('tbody', {}, data.caseFile.parts.map(p => h('tr', {}, h('th', {scope: 'row'}, p.part), h('td', {}, p.structure), h('td', {}, p.function))))),
        h('ol', {class: 'doc-chain', 'aria-label': 'What happened'}, data.caseFile.chain.map((c, i, all) => h('li', {class: `doc-chip t${Math.min(2, Math.floor(i * 3 / all.length))}${i === all.length - 1 ? ' last' : ''}`}, c))),
        h('p', {class: 'doc-closing'}, data.caseFile.closing),
        finish ? h('button', {class: 'btn primary', type: 'button', id: 'docFinish', onclick: finish}, 'Finish case') : null);
}
