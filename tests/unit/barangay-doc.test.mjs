import test from 'node:test';
import assert from 'node:assert/strict';
import {LEVELS, HOLD_SECONDS, STARS, RANKS, coinsFor, rankFor, hintWarmth, validateCase, createCase} from '../../assets/js/games/doc/engine.js';
import acl from '../../assets/js/games/doc/cases/acl.js';

const types = events => events.map(e => e.type);
const play = (level = 'easy') => createCase(acl, level);
// Scan, then chart, then reach the treat step with no mistakes.
function toTreat(session) {
    session.scan(0.6, 0, 10);
    session.next();
    for (const key of ['skeletal', 'muscular']) session.toggle(key);
    session.check();
    session.next();
    return session;
}

test('levels and constants match the spec', () => {
    assert.deepEqual(LEVELS, {easy: {lens: 0.17, penalty: 10, hint: 'gradual'}, medium: {lens: 0.14, penalty: 15, hint: 'near'}, hard: {lens: 0.12, penalty: 20, hint: 'none'}});
    assert.equal(HOLD_SECONDS, 0.6);
    assert.deepEqual(STARS, [40, 70, 90]);
    assert.deepEqual(RANKS, [{min: 0, title: 'Student nurse'}, {min: 100, title: 'Nurse'}, {min: 250, title: 'Resident'}, {min: 450, title: 'Doctor'}, {min: 650, title: 'Head of the health center'}]);
});

test('coins lose the level penalty per mistake, never below 40', () => {
    assert.equal(coinsFor(0, 'easy'), 100);
    assert.equal(coinsFor(2, 'easy'), 80);
    assert.equal(coinsFor(2, 'medium'), 70);
    assert.equal(coinsFor(3, 'hard'), 40);
    assert.equal(coinsFor(9, 'easy'), 40);
});

test('rank comes from the sum of best coins per case', () => {
    assert.equal(rankFor({}).title, 'Student nurse');
    assert.deepEqual(rankFor({}).next, {min: 100, title: 'Nurse'});
    assert.equal(rankFor({acl: 100}).title, 'Nurse');
    assert.equal(rankFor({a: 200, b: 250}).title, 'Doctor');
    assert.equal(rankFor({a: 200, b: 250}).total, 450);
    assert.equal(rankFor({a: 300, b: 350}).title, 'Head of the health center');
    assert.equal(rankFor({a: 650}).next, null);
});

test('hint warmth per level', () => {
    assert.equal(hintWarmth(10, 10, 'easy'), 1);
    assert.equal(hintWarmth(70, 10, 'easy'), 0);
    assert.ok(hintWarmth(40, 10, 'easy') > 0 && hintWarmth(40, 10, 'easy') < 1);
    assert.equal(hintWarmth(20, 10, 'medium'), 1);
    assert.equal(hintWarmth(20.1, 10, 'medium'), 0);
    assert.equal(hintWarmth(0, 10, 'hard'), 0);
});

test('scan finds the target after a 0.6 s hold, once', () => {
    const s = play();
    assert.deepEqual(s.scan(0.3, 5, 10), []);
    const found = s.scan(0.3, 5, 10);
    assert.deepEqual(types(found), ['found']);
    assert.equal(found[0].text, acl.steps[0].found);
    assert.deepEqual(s.scan(0.3, 5, 10), []);
});

test('leaving the target resets the hold', () => {
    const s = play();
    s.scan(0.3, 5, 10);
    s.scan(0.1, 50, 10);
    assert.deepEqual(s.scan(0.3, 5, 10), []);
});

test('no scan calls (paused) leave the hold where it was', () => {
    const s = play();
    s.scan(0.3, 5, 10);
    assert.equal(s.state.hold, 0.3);
    assert.deepEqual(types(s.scan(0.3, 5, 10)), ['found']);
});

test('next moves on only when the step is done', () => {
    const s = play();
    assert.deepEqual(s.next(), []);
    s.scan(0.6, 0, 10);
    assert.deepEqual(s.next(), [{type: 'step', index: 1}]);
    assert.equal(s.step.type, 'chart');
});

test('chart: nothing picked is an error, not a mistake', () => {
    const s = play();
    s.scan(0.6, 0, 10);
    s.next();
    assert.deepEqual(s.check(), [{type: 'error', text: 'Pick at least one first.'}]);
    assert.equal(s.state.mistakes, 0);
});

test('chart: wrong and missing picks are mistakes with their reasons; Easy names the fix from the 2nd', () => {
    const s = play('easy');
    s.scan(0.6, 0, 10);
    s.next();
    s.toggle('respiratory');
    assert.deepEqual(s.check(), [{type: 'mistake', text: "Breathing and digestion aren't affected by a knee injury. Look again."}]);
    s.toggle('respiratory');
    s.toggle('skeletal');
    assert.deepEqual(s.check(), [{type: 'mistake', text: 'Look again: the thigh muscles have to work harder to steady a knee without its ACL. Look at Muscular.'}]);
    assert.equal(s.state.mistakes, 2);
});

test('chart: Medium never names the fix', () => {
    const s = play('medium');
    s.scan(0.6, 0, 10);
    s.next();
    s.toggle('digestive');
    s.check();
    s.toggle('digestive');
    s.toggle('respiratory');
    const second = s.check();
    assert.equal(s.state.mistakes, 2);
    assert.ok(!second[0].text.includes('Look at'));
});

test('chart: correct with an allowed pick adds its note; a second Check does nothing', () => {
    const s = play();
    s.scan(0.6, 0, 10);
    s.next();
    for (const key of ['skeletal', 'muscular', 'nervous']) s.toggle(key);
    const right = s.check();
    assert.equal(right[0].type, 'right');
    assert.equal(right[0].text, 'Right. Bones, ligaments and muscles work as one system. When one part tears, walking fails. Nerves carry the pain signal, but the damage is in the skeletal and muscular systems.');
    assert.deepEqual(s.check(), []);
    assert.equal(s.state.mistakes, 0);
});

test('treat: tool and target errors, wrong tools, the swelling and the end', () => {
    const s = toTreat(play());
    assert.deepEqual(s.apply(true), [{type: 'error', text: 'Pick a tool first'}]);
    s.pick('heat');
    assert.deepEqual(s.apply(false), [{type: 'error', text: 'Tap the knee'}]);
    const wrong = s.apply(true);
    assert.equal(wrong[0].right, false);
    assert.equal(wrong[0].text, 'Not yet. Heat widens blood vessels and makes fresh swelling worse. Try something cold.');
    assert.equal(s.state.mistakes, 1);
    s.pick('ice');
    assert.deepEqual(types(s.apply(true)), ['tool']);
    s.pick('wrap');
    const wrap = s.apply(true);
    assert.deepEqual(wrap.filter(e => e.type === 'shape'), [{type: 'shape', name: 'swelling', value: 0.6}]);
    s.pick('ice');
    assert.deepEqual(s.apply(true), [{type: 'error', text: 'Already done. Try another tool.'}]);
    assert.equal(s.state.mistakes, 1);
    s.pick('pillow');
    s.apply(true);
    s.pick('crutches');
    assert.deepEqual(types(s.apply(true)), ['tool', 'treated']);
    assert.deepEqual(s.next(), [{type: 'file'}]);
});

test('result: Easy with 2 mistakes is 80 coins, the stats add up, and it is the same object every time', () => {
    const s = play('easy');
    s.scan(0.6, 0, 10);
    s.next();
    s.toggle('respiratory');
    s.check();
    s.toggle('respiratory');
    s.toggle('skeletal');
    s.toggle('muscular');
    s.check();
    s.next();
    s.pick('heat');
    s.apply(true);
    for (const key of ['ice', 'wrap', 'pillow', 'crutches']) { s.pick(key); s.apply(true); }
    s.next();
    const result = s.result();
    assert.deepEqual(result, {score: 80, stats: {hits: 6, misses: 2, friendly_hits: 0, best_combo: 4}});
    assert.equal(s.result(), result);
    assert.equal(s.state.finished, true);
});

test('the ACL case data is valid and matches the spec', () => {
    assert.deepEqual(validateCase(acl), []);
    assert.equal(acl.key, 'acl');
    assert.deepEqual(acl.steps.map(st => st.type), ['scan', 'chart', 'treat']);
    const chart = acl.steps[1];
    assert.deepEqual(Object.fromEntries(chart.options.map(o => [o.key, o.group])), {skeletal: 'required', muscular: 'required', nervous: 'allowed', respiratory: 'wrong', digestive: 'wrong'});
    const treat = acl.steps[2];
    assert.deepEqual(treat.tools.map(t => [t.key, t.right]), [['ice', true], ['wrap', true], ['pillow', true], ['crutches', true], ['heat', false], ['ball', false]]);
    assert.ok(treat.tools.every(t => t.text));
    assert.equal(acl.caseFile.parts.length, 4);
    assert.equal(acl.caseFile.chain.length, 4);
});

test('validateCase reports broken data', () => {
    const broken = {...acl, steps: [{type: 'chart', options: [{key: 'a', group: 'maybe', text: 'x'}, {key: 'a', group: 'required', text: ''}]}], caseFile: {parts: [], chain: []}};
    const problems = validateCase(broken);
    assert.ok(problems.length >= 3, problems.join('; '));
});

// The game module's contract with the shell (Task 6 of the slice 1 plan).
import fs from 'node:fs';
import game from '../../assets/js/games/barangay-doc.js';
import {GAMES} from '../../assets/js/games/shell.js';

test('Barangay Doc follows the shell contract', () => {
    assert.equal(game.key, 'barangay-doc');
    assert.equal(game.title, 'Barangay Doc');
    assert.equal(game.tagline, 'Scan, treat and learn how body systems work together.');
    assert.equal(game.stars, STARS);
    assert.equal(game.countdown, false);
    assert.equal(game.needsWebGL, true);
    assert.equal(game.roundSeconds, null);
    assert.deepEqual([game.scoreLabel, game.overText, game.boardLabel], ['Coins', 'Case closed', 'Case total this week']);
    assert.deepEqual(game.cases, [{key: 'acl', title: 'Game-day ACL', patient: 'Migo, 16', initials: 'M', portrait: null}]);
    for (const hook of ['create', 'drawBackdrop', 'preload', 'menuSummary', 'caseListHeader', 'caseFile']) assert.equal(typeof game[hook], 'function', hook);
});

test('How to Play has 4 steps with sprite icons, and credits the models', () => {
    const sprite = fs.readFileSync('assets/icons/interface.svg', 'utf8');
    assert.equal(game.howToPlay.length, 4);
    for (const step of game.howToPlay) assert.ok(sprite.includes(`id="${step.icon}"`), step.icon);
    assert.ok(game.howToPlay.some(s => s.text.includes('Raj_Kumar_Jadhav') && s.text.includes('Z-Anatomy')));
});

test('Barangay Doc is in the shell game list and its files exist', () => {
    assert.equal(GAMES['barangay-doc'].title, 'Barangay Doc');
    assert.equal(GAMES['barangay-doc'].card, '../assets/games/barangay-doc/card.webp');
    const dir = 'assets/games/barangay-doc/';
    for (const file of [...Object.values(game.assets.images), 'card.webp', 'models/clinic.glb', 'models/acl.glb']) assert.ok(fs.existsSync(dir + file), file);
    assert.deepEqual(Object.keys(game.assets.sounds).sort(), ['apply', 'closed', 'found', 'scan', 'wrong']);
    for (const file of Object.values(game.assets.sounds)) {
        assert.ok(fs.existsSync(dir + file), file);
        assert.ok(fs.existsSync(dir + file.replace('.ogg', '.m4a')), file + ' has an .m4a copy');
    }
});

test('chart: Check again with the same wrong picks is not a second mistake (a double press)', () => {
    const s = play();
    s.scan(0.6, 0, 10);
    s.next();
    s.toggle('respiratory');
    assert.equal(s.check()[0].type, 'mistake');
    assert.deepEqual(s.check(), []);
    assert.equal(s.state.mistakes, 1);
    s.toggle('digestive');
    assert.equal(s.check()[0].type, 'mistake');
    assert.equal(s.state.mistakes, 2);
});
