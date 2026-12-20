var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var NativeURL = require('url').URL;

var legacyLink = { media: 'not all' };
var document = {
  documentElement: { className: '' },
  getElementById: function () { return legacyLink; },
  createElement: function (name) {
    if (name !== 'a') return {};
    var parsed = new NativeURL('http://tv.local/');
    var anchor = {};
    Object.defineProperty(anchor, 'href', {
      get: function () { return parsed.href; },
      set: function (value) { parsed = new NativeURL(value, 'http://tv.local/'); }
    });
    ['protocol', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'].forEach(function (key) {
      Object.defineProperty(anchor, key, { get: function () { return parsed[key]; } });
    });
    return anchor;
  }
};

function FakeXHR() {
  this.status = 200;
  this.readyState = 0;
  this.responseText = '{"ok":true}';
}
FakeXHR.prototype.open = function (method, url) {
  this.method = method;
  this.url = url;
};
FakeXHR.prototype.setRequestHeader = function () {};
FakeXHR.prototype.getResponseHeader = function (name) {
  return name.toLowerCase() === 'content-length' ? String(this.responseText.length) : null;
};
FakeXHR.prototype.send = function () {
  this.readyState = 4;
  this.onreadystatechange();
};
FakeXHR.prototype.abort = function () {
  if (this.onabort) this.onabort();
};

var context = vm.createContext({
  document: document,
  XMLHttpRequest: FakeXHR,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout
});
vm.runInContext(
  'this.window = this; this.tizen = {}; this.CSS = undefined; this.URL = undefined;' +
  'this.URLSearchParams = undefined; this.AbortController = undefined;' +
  'this.fetch = function () { throw new Error("native fetch must be replaced without native abort support"); };' +
  'this.Number.isFinite = undefined; this.Object.assign = undefined; this.Promise.prototype.finally = undefined;',
  context
);
vm.runInContext(fs.readFileSync('src/legacy-compat.js', 'utf8'), context);

assert.strictEqual(document.documentElement.className, ' legacy-tizen');
assert.strictEqual(legacyLink.media, 'all');
assert.strictEqual(vm.runInContext(
  'var params = new URLSearchParams("?ac=list&pg=1"); params.set("pg", "2"); params.toString()',
  context
), 'ac=list&pg=2');
assert.strictEqual(vm.runInContext(
  'var url = new URL("https://cms.example/api"); url.searchParams.set("wd", "hi there"); url.toString()',
  context
), 'https://cms.example/api?wd=hi%20there');
assert.strictEqual(vm.runInContext('Number.isFinite(1) && !Number.isFinite(Infinity)', context), true);
assert.strictEqual(vm.runInContext('Object.assign({a: 1}, {b: 2}).b', context), 2);
var finallyPromise = vm.runInContext(
  'var finalized = false; Promise.resolve(7).finally(function () { finalized = true; }).then(function (value) {' +
  'return finalized && value === 7;' +
  '})',
  context
);

vm.runInContext(
  'var controller = new AbortController(); var aborted = false;' +
  'controller.signal.addEventListener("abort", function () { aborted = true; });' +
  'controller.abort(); aborted',
  context
);
assert.strictEqual(vm.runInContext('aborted', context), true);

Promise.resolve(finallyPromise).then(function (passed) {
  assert.strictEqual(passed, true);
  return Promise.resolve(vm.runInContext('fetch("https://cms.example/api").then(function (response) {' +
    'return response.text().then(function (body) { return response.ok && body === "{\\"ok\\":true}"; });' +
    '})', context));
}).then(function (passed) {
  assert.strictEqual(passed, true);
  console.log('legacy compatibility smoke tests passed');
}).catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
