// The sign-up form shows the name and LRN rules before anything is sent (spec 2026-11-29).
// Needs the PHP test server (tests/router.php) and headless Chrome with --remote-debugging-port=9225.
//   node tests/registration-form.mjs
import assert from 'node:assert/strict';
const base = process.env.ANTHROPOTOMY_TEST_URL || 'http://127.0.0.1:8091';
const target = await (await fetch('http://127.0.0.1:9225/json/new?about:blank', {method: 'PUT'})).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(open => socket.addEventListener('open', open, {once: true}));
let lastId = 0;
const waiting = new Map();
socket.addEventListener('message', event => { const reply = JSON.parse(event.data); waiting.get(reply.id)?.(reply); waiting.delete(reply.id); });
const send = (method, params = {}) => new Promise(done => { const id = ++lastId; waiting.set(id, done); socket.send(JSON.stringify({id, method, params})); });
const evaluate = async expression => (await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true})).result.result.value;
const until = async (expression, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 100))) if (await evaluate(expression)) return; throw new Error('Timed out waiting for ' + expression); };

await send('Page.navigate', {url: base + '/login.html#register'});
await until(`document.readyState === 'complete' && document.querySelectorAll('#section option').length > 1`);
// Fills step 1, presses Continue, and reports what the form shows.
const tryStep1 = (name, lrn) => evaluate(`(() => {
  document.getElementById('regBack').click();
  const set = (id, value) => { const input = document.getElementById(id); input.value = value; input.dispatchEvent(new Event('input', {bubbles: true})); };
  set('fullName', ${JSON.stringify(name)}); set('studentId', ${JSON.stringify(lrn)});
  const section = document.getElementById('section'); section.value = section.options[1].value;
  document.getElementById('regNext').click();
  const text = id => document.getElementById(id + 'Error')?.textContent || '';
  return {name: text('fullName'), lrn: text('studentId'), step2: !document.getElementById('regStep2').hidden};
})()`);

let shown = await tryStep1('=cmd', '12345');
assert.equal(shown.name, 'Enter your full name using letters, spaces, periods, apostrophes or hyphens (2 to 120 characters).', 'A formula name is refused on the form');
assert.equal(shown.lrn, 'Enter your 12-digit LRN (Learner Reference Number).', 'A short LRN is refused on the form');
assert.equal(shown.step2, false, 'The form stays on step 1 while a field is wrong');
shown = await tryStep1("Ma. Señorita O'Neil-Peña Jr.", '136512140009');
assert.ok(shown.step2 && !shown.name && !shown.lrn, 'A real name and a 12-digit LRN move on to step 2');
shown = await tryStep1('Maria D’Souza', '136512140010');
assert.ok(shown.step2 && !shown.name, 'The curly apostrophe phone keyboards type is accepted');
// Settings must still save an older name that the new rule would refuse: only a changed name is checked (on the server).
for (const page of ['student/settings.html', 'teacher/settings.html']) {
  const saves = await evaluate(`(async () => {
    const doc = new DOMParser().parseFromString(await (await fetch('/${page}')).text(), 'text/html');
    const input = document.adoptNode(doc.getElementById('settingFullName'));
    document.body.append(input); input.value = 'Cruz, Juan III';
    const ok = input.checkValidity(); input.remove(); return ok;
  })()`);
  assert.equal(saves, true, `${page} still saves an older name the new rule would refuse`);
}
await send('Target.closeTarget', {targetId: target.id}).catch(() => {});
socket.close();
console.log('Registration form checks passed: 7');
