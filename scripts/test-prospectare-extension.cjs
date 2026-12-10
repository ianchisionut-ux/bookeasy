const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = path.join(__dirname, '..', 'extensions', 'bookeasy-prospectare');
const bridge = require(path.join(source, 'bookeasy-bridge.js'));
const url = 'https://bookeasy.ro/superadmin/prospectare';
const bytesMax = 1024 * 1024;

assert(bridge.isProspectingPage(url));
assert(bridge.isProspectingPage(url + '?page=2#lista'));
for (const other of [
  'https://bookeasy.ro/superadmin/prospectare/import',
  'http://bookeasy.ro/superadmin/prospectare',
  'https://bookeasy.ro.evil.example/superadmin/prospectare',
  'https://www.bookeasy.ro/superadmin/prospectare',
  'https://user@bookeasy.ro/superadmin/prospectare',
  'https://bookeasy.ro:8443/superadmin/prospectare',
]) assert.equal(bridge.isProspectingPage(other), false, other);

const leads = Array.from({length: 251}, (_, index) => ({id: String(index), name: 'Firmă ' + index}));
const batches = bridge.buildImportBatches(leads);
assert.deepEqual(batches.map(batch => batch.count), [250, 1]);
assert.deepEqual(JSON.parse(batches[0].body).leads[0], {name: 'Firmă 0'});
assert.deepEqual(bridge.buildImportBatches([]), []);
assert.throws(() => bridge.buildImportBatches(Array(5001)), /5.000/);

const envelope = Buffer.byteLength('{"leads":[{"name":""}]}', 'utf8');
const maxEntry = {name: 'a'.repeat(bytesMax - envelope)};
assert.deepEqual(bridge.buildImportBatches([maxEntry]).map(batch => [batch.count, Buffer.byteLength(batch.body)]), [[1, bytesMax]]);
assert.throws(() => bridge.buildImportBatches([{name: maxEntry.name + 'a'}]), /1 MiB/);
const utf8Batches = bridge.buildImportBatches([{name: 'ă'.repeat(300000)}, {name: 'ș'.repeat(300000)}]);
assert.equal(utf8Batches.length, 2);
assert(utf8Batches.every(batch => Buffer.byteLength(batch.body) <= bytesMax));

async function injected(tabUrl, response) {
  const events = [];
  const requests = [];
  const result = await vm.runInNewContext('(' + bridge.importBatchInTab.toString() + ')(body)', {
    body: batches[1].body,
    location: new URL(tabUrl),
    fetch: async (target, options) => {
      requests.push({target, options});
      if (response instanceof Error) throw response;
      return response;
    },
    window: {dispatchEvent(event) {events.push(event.type);}},
    Event: class {constructor(type) {this.type = type;}},
  });
  return {events, requests, result};
}

async function popup(activeUrl, outcomes) {
  const injections = [];
  const controls = Object.fromEntries(
    [...fs.readFileSync(path.join(source, 'popup.html'), 'utf8').matchAll(/id="([^"]+)"/g)]
      .map(([,id]) => [id, {handlers: {}, classList: {toggle() {}}, addEventListener(type, handler) {this.handlers[type] = handler;}}])
  );
  const sandbox = vm.createContext({
    LocalFinderCore: {classifyPageUrl() {return null;}},
    LocalFinderStore: {async getLeads() {return leads;}},
    LocalFinderBookEasy: bridge,
    document: {getElementById(id) {return controls[id];}},
    chrome: {
      tabs: {async query() {return [{url: activeUrl, id: 1}];}},
      scripting: {async executeScript(options) {
        injections.push(options);
        return [{result: outcomes.shift()}];
      }},
    },
  });
  vm.runInContext(fs.readFileSync(path.join(source, 'popup.js'), 'utf8'), sandbox);
  await new Promise(resolve => setImmediate(resolve));
  return {controls, injections, navigate(other) {activeUrl = other;}};
}

(async () => {
  const wrongTab = await injected('https://example.com/superadmin/prospectare', {ok:true});
  assert.equal(wrongTab.result.ok, false);
  assert.equal(wrongTab.requests.length, 0);
  const successful = await injected(url, {ok:true});
  assert(successful.result.ok);
  assert.deepEqual(successful.events, ['bookeasy:prospectare-imported']);
  const [{target, options}] = successful.requests;
  assert.equal(target, '/api/superadmin/prospectare/import');
  assert.equal(options.method, 'POST');
  assert.equal(options.mode, 'same-origin');
  assert.equal(options.credentials, 'same-origin');
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.equal(options.body, batches[1].body);

  const unauthorized = await injected(url, {ok: false, json: async () => ({error: 'Acces Super Admin necesar.'})});
  assert.equal(unauthorized.result.ok, false);
  assert.match(unauthorized.result.error, /Acces Super Admin/);
  assert.deepEqual(unauthorized.events, []);
  const networkError = await injected(url, new TypeError('fetch failed'));
  assert.equal(networkError.result.ok, false);
  assert.deepEqual(networkError.events, []);

  const changedTab = await popup(url, []);
  changedTab.navigate('https://example.com/superadmin/prospectare');
  await changedTab.controls['bookeasy-import'].handlers.click();
  assert.equal(changedTab.injections.length, 0);
  assert.match(changedTab.controls['capture-result'].textContent, /Loturi confirmate: 0 din 2/);

  const partial = await popup(url, [{ok: true}, {ok: false, error: 'Import întrerupt.'}, {ok: true}]);
  assert.equal(partial.controls['bookeasy-import'].hidden, false);
  assert.equal(partial.controls.capture.hidden, true);
  assert.equal(partial.injections.length, 0);
  await partial.controls['bookeasy-import'].handlers.click();
  assert.match(partial.controls['capture-result'].textContent, /Loturi confirmate: 1 din 2/);
  assert.equal(partial.injections.length, 2);
  assert.equal(partial.controls['bookeasy-import'].textContent, 'Reia importul în BookEasy');
  await partial.controls['bookeasy-import'].handlers.click();
  assert.equal(partial.injections.length, 3);
  assert.equal(partial.injections[2].func, bridge.importBatchInTab);
  assert.equal(partial.injections[2].args[0], batches[1].body);
  assert.match(partial.controls['capture-result'].textContent, /251 firme procesate în BookEasy/);

  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage']);
  assert(!manifest.host_permissions && !manifest.content_scripts && !manifest.background);

  console.log('PASS prospectare extension: user-initiated same-origin import, exact URLs, UTF-8 limits, partial resume and minimal permissions');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
