// Barangay Doc model files against tools/blender/barangay_doc/contract.json and the case data: every node a case names
// exists, with its extras, the patient's morph targets, and the size and triangle budgets. Reads only each GLB's JSON chunk.
// Run: node tests/doc-assets.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const contract = JSON.parse(fs.readFileSync('tools/blender/barangay_doc/contract.json', 'utf8'));
const MODELS = 'assets/games/barangay-doc/models/';
let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks++; };

function readGlb(file) {
    const bytes = fs.readFileSync(file);
    check(bytes.readUInt32LE(0) === 0x46546c67, `${file} is a GLB`);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    const nodes = Object.fromEntries((json.nodes || []).map(n => [n.name, n]));
    const triangles = mesh => json.meshes[mesh].primitives.reduce((sum, p) => sum + (p.indices === undefined ? json.accessors[p.attributes.POSITION].count : json.accessors[p.indices].count) / 3, 0);
    const total = (json.nodes || []).reduce((sum, n) => sum + (n.mesh === undefined ? 0 : triangles(n.mesh)), 0);
    return {bytes: bytes.length, json, nodes, triangles, total};
}

function checkNodes(glb, wanted, file) {
    for (const [name, extras] of Object.entries(wanted)) {
        check(glb.nodes[name], `${file} has node ${name}`);
        for (const [key, value] of Object.entries(extras)) check((glb.nodes[name].extras || {})[key] === value, `${file}: ${name}.extras.${key} is ${value}`);
    }
}

const clinic = readGlb(MODELS + 'clinic.glb');
checkNodes(clinic, contract.clinic.nodes, 'clinic.glb');
check(clinic.bytes <= contract.budgets.clinic.bytes, `clinic.glb is ${clinic.bytes} bytes, within budget`);
check(clinic.total <= contract.budgets.clinic.triangles, `clinic.glb has ${clinic.total} triangles, within budget`);

for (const [key, spec] of Object.entries(contract.cases)) {
    const file = `${key}.glb`;
    const glb = readGlb(MODELS + file);
    checkNodes(glb, spec.nodes, file);
    for (const [node, names] of Object.entries(spec.morphs || {})) {
        const mesh = glb.json.meshes[glb.nodes[node].mesh];
        for (const name of names) check(((mesh.extras || {}).targetNames || []).includes(name), `${file}: ${node} has the morph ${name}`);
    }
    const sum = filter => Object.values(glb.nodes).filter(n => n.mesh !== undefined && filter(n.name)).reduce((s, n) => s + glb.triangles(n.mesh), 0);
    const budget = contract.budgets.case;
    check(glb.bytes <= budget.bytes, `${file} is ${glb.bytes} bytes, within budget`);
    check(glb.total <= budget.triangles, `${file} has ${glb.total} triangles, within budget`);
    check(sum(n => n === 'patient') <= budget.patient, `${file}: the patient is within budget`);
    check(sum(n => n.startsWith('inner_')) <= budget.inner, `${file}: the inner layer is within budget`);

    // Every name the case data uses must be in the file.
    const data = (await import(`../assets/js/games/doc/cases/${key}.js`)).default;
    for (const step of data.steps) {
        if (step.shot) check(glb.nodes[step.shot], `${file} has the shot ${step.shot}`);
        if (step.target) check(glb.nodes[step.target], `${file} has the target ${step.target}`);
        for (const tool of step.tools || []) check(glb.nodes[`tool_${tool.key}`] && glb.nodes[`anchor_${tool.key}`], `${file} has tool_${tool.key} and anchor_${tool.key}`);
    }
    check(glb.nodes.cam_intro && glb.nodes.cam_file, `${file} has the intro and case file shots`);
}
console.log(`Barangay Doc asset checks passed: ${checks}`);
