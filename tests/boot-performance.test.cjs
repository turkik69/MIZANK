const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const head = index.slice(0, index.indexOf('</head>'));

test('no render-blocking CDN scripts in head', () => {
  assert.ok(!/<script[^>]+src="https?:\/\//.test(head), 'external script tag in head blocks first paint');
});

test('fonts load without blocking first paint', () => {
  assert.match(head, /fonts\.googleapis\.com[^>]*media="print"[^>]*onload=/);
});

test('boot splash is painted immediately and removed on boot', () => {
  assert.match(index, /id="boot-splash"/);
  assert.match(index, /function finishBoot\(\)/);
  assert.match(index, /__mizankBooted/);
});

test('app boots on DOMContentLoaded, not window load', () => {
  assert.match(index, /addEventListener\('DOMContentLoaded', bootApp\)/);
  assert.ok(!/addEventListener\('load', async/.test(index));
});

test('heavy libraries load lazily on demand', () => {
  assert.match(index, /function loadLibOnce\(/);
  assert.match(index, /loadLibOnce\('chart', CHART_JS_URL, CHART_JS_SRI\)/);
  assert.match(index, /loadLibOnce\('qr', QR_LIB_URL, QR_LIB_SRI\)/);
});

test('service worker serves shell cache-first with background update', () => {
  assert.match(sw, /mizank-shell-v6/);
  assert.match(sw, /if \(cached\) \{[\s\S]*?event\.waitUntil\(network/);
  assert.match(sw, /MIZANK_UPDATE_READY/);
});
