// MIZANK Gemini proxy (Cloudflare Worker)
// Secret: GEMINI_API_KEY (wrangler secret put GEMINI_API_KEY) — never in code.
// Optional KV binding: RATE_LIMIT (daily free quota per device). Without KV an
// in-memory counter is used (best-effort, resets on isolate restart).
// Reliability order, proven live 2026-12-22: starting the chain at
// gemini-3.6-flash succeeded only 2/6 (Google 503 overload), while
// gemini-3.5-flash-lite succeeded 6/6 in 1.1-3.3s. The lite model leads;
// 3.6 stays in the chain as a later fallback. Free-tier quota is per model
// per project, so walking the chain also escapes a single model's quota.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.6-flash']; // 2.5 models return 404 for this key (live 2026-12-22)
const ALLOWED_MODELS = new Set([DEFAULT_MODEL, ...FALLBACK_MODELS]);
const UPSTREAM_DEADLINE_MS = 25000;  // whole chain, inside the app timeout
const ATTEMPT_TIMEOUT_MS = 12000;    // per model attempt
const MAX_BODY_BYTES = 6 * 1024 * 1024;      // whole request
const MAX_IMAGE_B64_CHARS = 5_500_000;       // ~4MB image
const MAX_TEXT_CHARS = 20000;
const memoryCounters = new Map();

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || 'https://turkik69.github.io,https://byyassmin.com,capacitor://localhost,http://localhost,https://localhost')
    .split(',').map(s => s.trim()).filter(Boolean);
}
function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const ok = allowedOrigins(env).includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowedOrigins(env)[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Mizank-Device',
    'Access-Control-Expose-Headers': 'X-Quota-Limit, X-Quota-Remaining, X-Mizank-Model',
    'Vary': 'Origin'
  };
}
function json(request, env, status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(request, env), ...extra }
  });
}
function arabicError(request, env, status, code, message, extra) {
  return json(request, env, status, { error: { code, message } }, extra);
}
function muscatDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Muscat' }).format(new Date());
}
async function quotaCheck(env, deviceId) {
  const limit = Math.max(1, parseInt(env.FREE_DAILY_LIMIT || '10', 10) || 10);
  const key = `quota:${muscatDate()}:${deviceId}`;
  let used = 0;
  if (env.RATE_LIMIT) used = parseInt((await env.RATE_LIMIT.get(key)) || '0', 10) || 0;
  else used = memoryCounters.get(key) || 0;
  return { limit, used, key };
}
async function quotaConsume(env, q) {
  const used = q.used + 1;
  if (env.RATE_LIMIT) await env.RATE_LIMIT.put(q.key, String(used), { expirationTtl: 172800 });
  else memoryCounters.set(q.key, used);
  return { limit: q.limit, used, remaining: Math.max(0, q.limit - used) };
}
// Abuse guards beyond the per-device quota: the device id is client-chosen, so
// rotating it must not mint unlimited free analyses on the server key. A
// per-IP daily cap (hashed IP, never stored raw) plus a global daily cap bound
// total spend/quota burn even if Origin/device headers are spoofed.
async function counterCheck(env, key, limit) {
  let used = 0;
  if (env.RATE_LIMIT) used = parseInt((await env.RATE_LIMIT.get(key)) || '0', 10) || 0;
  else used = memoryCounters.get(key) || 0;
  return { limit, used, key };
}
async function ipQuotaKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!ip) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `quota-ip:${muscatDate()}:${hex.slice(0, 32)}`;
}
function validatePayload(payload) {
  if (!payload || !Array.isArray(payload.contents) || !payload.contents.length || payload.contents.length > 40)
    return 'صيغة الطلب غير صالحة.';
  let textChars = 0;
  for (const turn of payload.contents) {
    if (!turn || !Array.isArray(turn.parts)) return 'صيغة الطلب غير صالحة.';
    for (const part of turn.parts) {
      if (typeof part?.text === 'string') textChars += part.text.length;
      const inline = part?.inlineData || part?.inline_data;
      if (inline) {
        if (!/^image\/(jpeg|png|webp)$/.test(inline.mimeType || inline.mime_type || ''))
          return 'نوع الصورة غير مدعوم. استخدم JPG أو PNG.';
        if (typeof inline.data !== 'string' || inline.data.length > MAX_IMAGE_B64_CHARS)
          return 'الصورة كبيرة جدًا. صغّرها وحاول مرة أخرى.';
      }
    }
  }
  if (textChars > MAX_TEXT_CHARS) return 'النص طويل جدًا. اختصره وحاول مرة أخرى.';
  // Purpose binding (2026-12-30 security test): the proxy key must serve
  // MIZANK only. A spoofed Origin could otherwise relay arbitrary prompts
  // (poems, general chat) and burn the free quota. Accept exactly the two
  // payload shapes the app sends: structured meal analysis (responseSchema
  // + meal template) and the in-app assistant chat (its system context).
  if (payload.tools || payload.toolConfig || payload.cachedContent || payload.safetySettings)
    return 'صيغة الطلب غير صالحة.';
  const sysText = (payload.systemInstruction?.parts || []).map(p => p?.text || '').join(' ');
  const firstText = (payload.contents[0]?.parts || []).find(p => typeof p?.text === 'string')?.text || '';
  const isMeal = !!payload.generationConfig?.responseSchema &&
    (firstText.startsWith('قدر قيم السعرات') || firstText.startsWith('أنت أداة تقدير وجبات'));
  const isChat = sysText.startsWith('أنت مساعد تسجيل داخل تطبيق ميزانك');
  if (!isMeal && !isChat) return 'هذا الخادم مخصص لتحليل وجبات ميزانك ومساعده فقط.';
  const maxOut = Number(payload.generationConfig?.maxOutputTokens || 0);
  if (maxOut > 4096) return 'صيغة الطلب غير صالحة.';
  return null;
}
// Pull the quota identity out of a Google 429 so the user-facing message can
// distinguish a daily free-tier exhaustion from a per-minute burst limit.
function quotaInfo(data) {
  const details = data?.error?.details || [];
  let quotaId = '', retryDelay = '';
  for (const d of details) {
    for (const v of d?.violations || []) if (v?.quotaId) quotaId = v.quotaId;
    if (d?.retryDelay) retryDelay = d.retryDelay;
  }
  const retrySeconds = retryDelay ? Math.ceil(parseFloat(retryDelay)) || null : null;
  return { quotaId, retrySeconds, daily: /PerDay/i.test(quotaId) };
}
// Structured meal payloads (responseSchema) need little reasoning; keeping
// thinking minimal cuts latency a lot. The knob differs by model family:
// Gemini 3.x takes thinkingLevel (thinkingBudget:0 is rejected with 400,
// verified live), 2.5 takes thinkingBudget.
function payloadForModel(payload, model, withThinking = true) {
  if (!payload?.generationConfig?.responseSchema) return payload;
  const generationConfig = { ...payload.generationConfig };
  delete generationConfig.thinkingConfig;
  if (withThinking) {
    generationConfig.thinkingConfig = model.startsWith('gemini-3')
      ? { thinkingLevel: 'minimal' }
      : { thinkingBudget: 0 };
  }
  return { ...payload, generationConfig };
}
async function callModel(env, model, payload, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    return { res, data: await res.json().catch(() => ({})) };
  } catch {
    return { res: null, data: {} }; // network failure or attempt timeout
  } finally { clearTimeout(timer); }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    if (url.pathname === '/health') return json(request, env, 200, { ok: true, service: 'mizank-gemini-proxy', model: DEFAULT_MODEL, chain: [DEFAULT_MODEL, ...FALLBACK_MODELS] });
    if (request.method !== 'POST' || url.pathname !== '/api/gemini')
      return arabicError(request, env, 404, 'NOT_FOUND', 'المسار غير موجود.');
    const origin = request.headers.get('Origin') || '';
    if (!allowedOrigins(env).includes(origin))
      return arabicError(request, env, 403, 'ORIGIN_FORBIDDEN', 'هذا النطاق غير مصرّح له باستخدام الخدمة.');
    if (!env.GEMINI_API_KEY)
      return arabicError(request, env, 503, 'PROXY_NOT_CONFIGURED', 'خدمة التحليل المجانية غير مهيأة بعد. يمكنك إدخال مفتاح Gemini الخاص بك من الإعدادات.');
    const deviceId = (request.headers.get('X-Mizank-Device') || '').trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceId))
      return arabicError(request, env, 400, 'DEVICE_REQUIRED', 'تعذر التعرف على الجهاز. حدّث التطبيق وحاول مرة أخرى.');
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES)
      return arabicError(request, env, 413, 'TOO_LARGE', 'الطلب كبير جدًا. صغّر الصورة وحاول مرة أخرى.');
    let body;
    try { body = JSON.parse(raw); } catch { return arabicError(request, env, 400, 'BAD_JSON', 'صيغة الطلب غير صالحة.'); }
    const invalid = validatePayload(body.payload);
    if (invalid) return arabicError(request, env, 400, 'BAD_PAYLOAD', invalid);
    const model = ALLOWED_MODELS.has(body.model) ? body.model : DEFAULT_MODEL;

    const q = await quotaCheck(env, deviceId);
    const ipKey = await ipQuotaKey(request);
    const ipLimit = Math.max(1, parseInt(env.IP_DAILY_LIMIT || '40', 10) || 40);
    const ipQ = ipKey ? await counterCheck(env, ipKey, ipLimit) : null;
    if (ipQ && ipQ.used >= ipQ.limit) {
      return arabicError(request, env, 429, 'IP_LIMIT_REACHED',
        'بلغت شبكتك حد التحليل المجاني اليوم. يتجدد الحد غدًا، أو أدخل مفتاح Gemini الخاص بك من الإعدادات.');
    }
    const globalLimit = Math.max(1, parseInt(env.GLOBAL_DAILY_LIMIT || '500', 10) || 500);
    const globalQ = await counterCheck(env, `quota-global:${muscatDate()}`, globalLimit);
    if (globalQ.used >= globalQ.limit) {
      return arabicError(request, env, 429, 'GLOBAL_LIMIT_REACHED',
        'بلغت خدمة التحليل المجانية حدّها اليومي العام. حاول غدًا، أو أدخل مفتاح Gemini الخاص بك من الإعدادات.');
    }
    if (q.used >= q.limit) {
      return arabicError(request, env, 429, 'FREE_LIMIT_REACHED',
        `وصلت إلى حد التحليل المجاني اليوم (${q.limit} تحليلات). يتجدد الحد غدًا، أو أدخل مفتاح Gemini الخاص بك من الإعدادات للتحليل دون حد.`,
        { 'X-Quota-Limit': String(q.limit), 'X-Quota-Remaining': '0' });
    }
    // Lite first even if an older app version asks for the overloaded model.
    // Overload (503) is transient, so cycle the short chain with backoff
    // inside the deadline; quota-daily and 404 mark a model dead for this
    // request instead of retrying it.
    const chain = [...new Set([DEFAULT_MODEL, model, ...FALLBACK_MODELS])];
    const deadline = Date.now() + UPSTREAM_DEADLINE_MS;
    let upstream = null, data = {}, usedModel = chain[0], lastQuota = null;
    let lastRetryableStatus = 0;
    const dead = new Set();
    outer:
    for (let round = 0; round < 3; round++) {
      if (round > 0) await new Promise(r => setTimeout(r, 1000 * round));
      for (const candidate of chain) {
        if (dead.has(candidate)) continue;
        const remaining = deadline - Date.now();
        if (remaining <= 1500) break outer;
        let attempt = await callModel(env, candidate,
          payloadForModel(body.payload, candidate), Math.min(ATTEMPT_TIMEOUT_MS, remaining));
        // A model that rejects the thinking knob gets one retry without it.
        if (attempt.res?.status === 400 && /thinking/i.test(attempt.data?.error?.message || '')
            && deadline - Date.now() > 1500) {
          attempt = await callModel(env, candidate,
            payloadForModel(body.payload, candidate, false),
            Math.min(ATTEMPT_TIMEOUT_MS, deadline - Date.now()));
        }
        upstream = attempt.res; data = attempt.data;
        if (!upstream) { lastRetryableStatus = 503; continue; } // network/timeout: next model/round
        if (upstream.ok) { usedModel = candidate; break outer; }
        if (upstream.status === 429) {
          lastQuota = quotaInfo(data); lastRetryableStatus = 429;
          if (lastQuota.daily) dead.add(candidate);
          continue;
        }
        if (upstream.status === 404) { dead.add(candidate); continue; }
        if (upstream.status >= 500) { lastRetryableStatus = upstream.status; continue; }
        break outer; // other errors (400/401/403) will not heal by switching models
      }
      if (dead.size >= chain.length) break;
    }
    // Prefer reporting the transient overload/quota over a dead model's 404.
    if (upstream && !upstream.ok && upstream.status === 404 && lastRetryableStatus) {
      upstream = { ok: false, status: lastRetryableStatus };
    }
    if (!upstream) {
      return arabicError(request, env, 502, 'UPSTREAM_NETWORK', 'تعذر الوصول إلى خدمة التحليل. حاول بعد قليل، أو استخدم الإدخال اليدوي.');
    }
    if (!upstream.ok) {
      const status = upstream.status;
      if (status === 429) {
        // Every model in the chain is quota-limited. This is Google's limit
        // on the server key, NOT the user's daily free quota, and the failed
        // attempt is not counted against it.
        const message = lastQuota?.daily
          ? 'بلغت خدمة التحليل حدّها اليومي المجاني عند Google مؤقتًا، ولم يُحتسب هذا الطلب من حدّك اليومي. حاول لاحقًا، أو أدخل مفتاح Gemini الخاص بك من الإعدادات، أو استخدم الإدخال اليدوي.'
          : 'خدمة التحليل عند Google بلغت حد الطلبات في الدقيقة مؤقتًا، ولم يُحتسب هذا الطلب من حدّك اليومي. انتظر دقيقة وحاول مرة أخرى، أو استخدم الإدخال اليدوي.';
        return json(request, env, 429, { error: { code: 'UPSTREAM_QUOTA', message, upstreamStatus: 429, quotaId: lastQuota?.quotaId || '', retryAfterSeconds: lastQuota?.retrySeconds || null } });
      }
      const message = status >= 500 ? 'خدمة التحليل غير متاحة مؤقتًا. حاول بعد قليل.'
        : 'تعذر تنفيذ التحليل. حاول مرة أخرى، أو أدخل مفتاحك الخاص من الإعدادات.';
      return json(request, env, 502, { error: { code: 'UPSTREAM_ERROR', message, upstreamStatus: status } });
    }
    const quota = await quotaConsume(env, q); // count only successful analyses
    if (ipQ) await quotaConsume(env, ipQ);
    await quotaConsume(env, globalQ);
    return json(request, env, 200, data, {
      'X-Quota-Limit': String(quota.limit), 'X-Quota-Remaining': String(quota.remaining),
      'X-Mizank-Model': usedModel
    });
  }
};
