const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { environment } = require('./helpers/meal-env.cjs');

function mockRes(status, body = {}, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? null },
    json: async () => body,
  };
}
const okBody = { candidates: [{ content: { parts: [{ text: '{"name":"وجبة","cal":500}' }] } }] };
const mealPayload = { contents: [{ role: 'user', parts: [{ text: 'أرز ودجاج' }] }],
  generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'object' } } };

test('own key walks lite-first chain on 503 then falls back to proxy', async () => {
  const e = environment();
  e.ctx.AbortController = AbortController;
  e.ctx.Intl = Intl;
  const calls = [];
  e.ctx.fetch = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    if (String(url).includes('workers.dev')) {
      return mockRes(200, okBody, { 'X-Quota-Limit': '10', 'X-Quota-Remaining': '9' });
    }
    return mockRes(503, { error: { message: 'overloaded' } });
  };
  e.run(`safeStorage.setItem('mizankV2GeminiKey','test-key');
         safeStorage.setItem('mizankV2GeminiModel','gemini-3.6-flash');`);
  const data = await e.run(`fetchGeminiWithRetry(${JSON.stringify(mealPayload)})`);
  assert.equal(data.candidates[0].content.parts[0].text.includes('وجبة'), true);
  const googleCalls = calls.filter(c => c.url.includes('generativelanguage'));
  assert.match(googleCalls[0].url, /gemini-3\.5-flash-lite/); // lite first despite saved 3.6
  assert.equal(googleCalls[0].body.generationConfig.thinkingConfig.thinkingLevel, 'minimal');
  assert.equal(calls.filter(c => c.url.includes('workers.dev')).length, 1); // one proxy attempt
  assert.equal(calls.length, 5); // 4 models once each + proxy, no blind retries
});

test('proxy route is a single app attempt and surfaces free-limit code', async () => {
  const e = environment();
  e.ctx.AbortController = AbortController;
  e.ctx.Intl = Intl;
  let calls = 0;
  e.ctx.fetch = async () => {
    calls++;
    return mockRes(429, { error: { code: 'FREE_LIMIT_REACHED', message: 'انتهى الحد' } },
      { 'X-Quota-Limit': '10', 'X-Quota-Remaining': '0' });
  };
  await assert.rejects(
    e.run(`fetchGeminiWithRetry(${JSON.stringify(mealPayload)})`),
    /انتهى الحد/);
  assert.equal(calls, 1);
});

test('proxy source falls through on 5xx and leads with flash-lite', () => {
  const src = fs.readFileSync('proxy/src/index.js', 'utf8');
  assert.match(src, /DEFAULT_MODEL = 'gemini-3\.5-flash-lite'/);
  assert.match(src, /upstream\.status === 404 \|\| upstream\.status >= 500\) continue/);
  assert.doesNotMatch(src, /attempt < 2/);
  assert.match(src, /thinkingLevel: 'minimal'/);
});
