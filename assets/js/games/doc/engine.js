// Barangay Doc case engine (spec 2026-12-03-barangay-doc-design.md, section 1): the scan, chart and treat
// steps, coins, stars, stats and rank. Pure: no DOM and no three.js, so Node tests it.

export const LEVELS = {easy: {lens: 0.17, penalty: 10, hint: 'gradual'}, medium: {lens: 0.14, penalty: 15, hint: 'near'}, hard: {lens: 0.12, penalty: 20, hint: 'none'}};
export const HOLD_SECONDS = 0.6;
export const STARS = [40, 70, 90];
export const RANKS = [{min: 0, title: 'Student nurse'}, {min: 100, title: 'Nurse'}, {min: 250, title: 'Resident'}, {min: 450, title: 'Doctor'}, {min: 650, title: 'Head of the health center'}];

export const coinsFor = (mistakes, level) => Math.max(40, 100 - mistakes * LEVELS[level].penalty);

export function rankFor(bestByCase) {
    const total = Object.values(bestByCase).reduce((sum, coins) => sum + coins, 0);
    const at = RANKS.filter(r => total >= r.min).length - 1;
    return {title: RANKS[at].title, total, next: RANKS[at + 1] || null};
}

// How warm the lens ring is (0 blue, 1 amber), from the lens centre's distance to the target.
export function hintWarmth(dist, r, level) {
    const hint = LEVELS[level].hint;
    if (hint === 'gradual') return Math.max(0, Math.min(1, 1 - (dist - r) / (6 * r)));
    if (hint === 'near') return dist <= 2 * r ? 1 : 0;
    return 0;
}

export function validateCase(data) {
    const problems = [];
    if (!data.steps || !data.steps.length) problems.push('no steps');
    for (const [i, step] of (data.steps || []).entries()) {
        const items = step.type === 'chart' ? step.options : step.type === 'treat' ? step.tools : [];
        const keys = items.map(item => item.key);
        if (new Set(keys).size !== keys.length) problems.push(`step ${i}: repeated keys`);
        for (const item of items) if (!item.text) problems.push(`step ${i}: ${item.key} has no text`);
        if (step.type === 'scan' && !(step.target && step.found)) problems.push(`step ${i}: scan needs a target and found text`);
        if (step.type === 'chart') {
            for (const o of step.options) if (!['required', 'allowed', 'wrong'].includes(o.group)) problems.push(`step ${i}: ${o.key} has no group`);
            if (!step.options.some(o => o.group === 'required')) problems.push(`step ${i}: nothing required`);
        }
        if (step.type === 'treat' && !step.tools.some(t => t.right)) problems.push(`step ${i}: no right tool`);
    }
    if (!data.caseFile || !data.caseFile.parts.length || !data.caseFile.chain.length) problems.push('the case file is empty');
    return problems;
}

export function createCase(data, level) {
    const state = {stepIndex: 0, mistakes: 0, hits: 0, combo: 0, bestCombo: 0, hold: 0, found: false, picked: new Set(), used: new Set(), tool: null,
        checked: false, stepMistakes: 0, lastWrong: null, shaped: false, file: false, finished: false};
    let result = null;
    const step = () => data.steps[state.stepIndex];
    const hit = () => { state.hits++; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo); };
    const miss = () => { state.mistakes++; state.stepMistakes++; state.combo = 0; };
    const done = () => {
        const s = step();
        if (!s) return false;
        if (s.type === 'scan') return state.found;
        if (s.type === 'chart') return state.checked;
        return s.tools.filter(t => t.right).every(t => state.used.has(t.key));
    };

    return {
        state,
        get step() { return step(); },

        scan(dt, dist, r) {
            if (step()?.type !== 'scan' || state.found) return [];
            if (dist > r) { state.hold = 0; return []; }
            state.hold += dt;
            if (state.hold < HOLD_SECONDS) return [];
            state.found = true;
            hit();
            return [{type: 'found', text: step().found}];
        },

        next() {
            if (!done()) return [];
            state.stepIndex++;
            Object.assign(state, {hold: 0, found: false, picked: new Set(), used: new Set(), tool: null, checked: false, stepMistakes: 0, lastWrong: null});
            if (state.stepIndex < data.steps.length) return [{type: 'step', index: state.stepIndex}];
            state.file = true;
            return [{type: 'file'}];
        },

        toggle(key) {
            if (step()?.type !== 'chart' || state.checked) return;
            if (state.picked.has(key)) state.picked.delete(key); else state.picked.add(key);
        },

        check() {
            const s = step();
            if (s?.type !== 'chart' || state.checked) return [];
            if (!state.picked.size) return [{type: 'error', text: 'Pick at least one first.'}];
            const picks = [...state.picked].sort().join(',');
            if (picks === state.lastWrong) return [];   // the same picks again (a double press) is not a second mistake
            const bad = s.options.find(o => o.group === 'wrong' && state.picked.has(o.key))
                || s.options.find(o => o.group === 'required' && !state.picked.has(o.key));
            if (bad) {
                state.lastWrong = picks;
                miss();
                const fix = level === 'easy' && state.stepMistakes >= 2 ? ` Look at ${bad.label}.` : '';
                return [{type: 'mistake', text: bad.text + fix}];
            }
            state.checked = true;
            hit();
            const notes = s.options.filter(o => o.group === 'allowed' && state.picked.has(o.key)).map(o => o.text);
            return [{type: 'right', text: [s.correct, ...notes].join(' ')}];
        },

        pick(key) {
            if (step()?.type === 'treat') state.tool = key;
        },

        apply(onTarget) {
            const s = step();
            if (s?.type !== 'treat') return [];
            if (!state.tool) return [{type: 'error', text: 'Pick a tool first'}];
            if (!onTarget) return [{type: 'error', text: `Tap the ${s.targetLabel}`}];
            const tool = s.tools.find(t => t.key === state.tool);
            state.tool = null;
            if (state.used.has(tool.key)) return [{type: 'error', text: 'Already done. Try another tool.'}];
            if (!tool.right) { miss(); return [{type: 'tool', key: tool.key, right: false, text: tool.text}]; }
            state.used.add(tool.key);
            hit();
            const events = [{type: 'tool', key: tool.key, right: true, text: tool.text}];
            if (s.shape && !state.shaped && s.shape.after.every(k => state.used.has(k))) {
                state.shaped = true;
                events.push({type: 'shape', name: s.shape.name, value: s.shape.value});
            }
            if (done()) events.push({type: 'treated'});
            return events;
        },

        result() {
            state.finished = true;
            result ||= {score: coinsFor(state.mistakes, level), stats: {hits: state.hits, misses: state.mistakes, friendly_hits: 0, best_combo: state.bestCombo}};
            return result;
        }
    };
}
