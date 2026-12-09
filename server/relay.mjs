// Order Tracker relay for your own computer.
// The app asks this relay for a tracking number. A hidden browser opens the courier's own
// tracking page, and Kimi reads the page and returns the status and the full history.
//
//   npm install        once
//   npm start          run the relay
//   npm run try -- USPS 9534614157916335455358     test one number and print what was read

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { trackingPage, EXPAND, COOKIES, BLOCKED } from './carriers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Read .env without needing an extra package.
try {
  for (const line of fs.readFileSync(path.join(HERE, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch {}

const env = process.env;
const PORT = Number(env.PORT || 8787);
const STATUSES = ['NotFound', 'InfoReceived', 'InTransit', 'OutForDelivery', 'AvailableForPickup', 'Delivered', 'DeliveryFailure', 'Exception', 'Expired'];
const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

class Problem extends Error {}

/* ---------- the hidden browser ---------- */
let context = null;
async function browser() {
  if (context) return context;
  const headless = env.HEADLESS === '1';
  const opts = {
    headless,
    viewport: { width: 1280, height: 900 },
    args: headless ? [] : ['--window-position=-2400,-2400', '--window-size=1280,900'],
  };
  if (env.BROWSER_PATH) opts.executablePath = env.BROWSER_PATH; else opts.channel = env.BROWSER || 'chrome';
  // A profile that persists, so cookies and "not a robot" checks carry over between runs.
  context = await chromium.launchPersistentContext(path.join(HERE, '.browser-profile'), opts);
  context.on('close', () => { context = null; });
  return context;
}

async function readPage(url) {
  const ctx = await browser();
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    for (const pattern of [COOKIES, EXPAND]) {
      const buttons = page.getByRole('button', { name: pattern }).or(page.getByRole('link', { name: pattern }));
      const n = Math.min(await buttons.count().catch(() => 0), 3);
      for (let i = 0; i < n; i++) await buttons.nth(i).click({ timeout: 2000 }).catch(() => {});
      if (n) await page.waitForTimeout(1200);
    }
    const text = (await page.innerText('body', { timeout: 10000 }).catch(() => '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { text, title: await page.title().catch(() => '') };
  } finally {
    await page.close().catch(() => {});
  }
}

/* ---------- Kimi reads the page ---------- */
const INSTRUCTIONS = `You read the text of a courier's parcel tracking web page and report what it says about one tracking number.
Reply with one JSON object and nothing else, in this shape:
{"found": true or false, "blocked": true or false, "status": "...", "carrier": "...", "eta": "... or null", "events": [{"time": "...", "text": "...", "place": "..."}]}

Rules:
- "found" is false when the page shows no tracking information for this number (not found, invalid number, empty result).
- "blocked" is true when the page is a robot check, a captcha, an access-denied page or a login wall instead of tracking results.
- "status" is exactly one of: ${STATUSES.join(', ')}.
  InfoReceived = label created, courier has not received the parcel yet. InTransit = moving between facilities, customs, arrived or departed anywhere.
  OutForDelivery = with the driver today. AvailableForPickup = waiting at a post office, locker or pickup point. Delivered = handed over.
  DeliveryFailure = a delivery attempt failed. Exception = held, damaged, returned to sender, address problem. NotFound = no information yet.
- "events" is the complete tracking history shown on the page, newest first. Include every scan, do not summarise or drop any.
  "text" is what happened, in the page's own words, translated to English if it is in another language.
  "place" is the city, facility or country written next to that event, or "" when none is shown.
  "time" is the date and time of that event as ISO 8601 (YYYY-MM-DDTHH:MM:SS). Use the time exactly as shown, do not convert time zones. If only a date is shown use T00:00:00. If the year is missing, pick the year that puts the event closest before today.
- "eta" is the expected or estimated delivery date as YYYY-MM-DD when the page states one, otherwise null.
- "carrier" is the courier's name as the page shows it.
- Use only what is written on the page. Never invent an event, a place or a time.`;

async function understand(pageText, courier, number) {
  if (!env.KIMI_API_KEY) throw new Problem('The relay has no Kimi key. Add KIMI_API_KEY to the .env file on your computer.');
  let res, body;
  try {
    res = await fetch((env.KIMI_BASE_URL || 'https://api.moonshot.ai/v1').replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + env.KIMI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.KIMI_MODEL || 'kimi-k2-0905-preview',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: INSTRUCTIONS },
          { role: 'user', content: `Today is ${new Date().toISOString().slice(0, 10)}.\nCourier chosen by the user: ${courier || 'unknown'}\nTracking number: ${number}\n\nPage text:\n"""\n${pageText.slice(0, 24000)}\n"""` },
        ],
      }),
      signal: AbortSignal.timeout(90000),
    });
    body = await res.json();
  } catch { throw new Problem('Could not reach Kimi. Check the internet connection on your computer.'); }
  if (res.status === 401 || res.status === 403) throw new Problem('Kimi refused the key. Check KIMI_API_KEY in the .env file.');
  if (!res.ok) throw new Problem('Kimi answered with an error: ' + (body?.error?.message || res.status) + '. Check KIMI_MODEL and your Kimi balance.');
  const raw = body?.choices?.[0]?.message?.content || '';
  try { return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); }
  catch { throw new Problem('Kimi did not return a readable answer. Try again.'); }
}

/* ---------- one lookup ---------- */
const iso = t => { const d = new Date(t); return isNaN(d) ? '' : String(t); };

async function lookup(courier, number, country) {
  const url = trackingPage(courier, number, country);
  let page;
  try { page = await readPage(url); }
  catch (e) {
    if (/Executable doesn't exist|Chromium distribution|is not found|Failed to launch/i.test(e.message)) throw new Problem('The relay could not start the browser on your computer. Check BROWSER in the .env file (chrome or msedge).');
    throw new Problem("The courier's site did not open in time. Try again in a minute.");
  }
  if (page.text.length < 400 && BLOCKED.test(page.text + ' ' + page.title)) throw new Problem("The courier's site blocked the hidden browser this time. Use More details to open it yourself, and try Refresh again later.");
  const r = await understand(page.text, courier, number);
  if (r.blocked) throw new Problem("The courier's site blocked the hidden browser this time. Use More details to open it yourself, and try Refresh again later.");
  const events = (Array.isArray(r.events) ? r.events : [])
    .map(e => ({ time: iso(e?.time), text: String(e?.text || '').trim(), place: String(e?.place || '').trim() }))
    .filter(e => e.text)
    .sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  const found = r.found !== false && (events.length > 0 || (STATUSES.includes(r.status) && r.status !== 'NotFound'));
  return {
    ok: true,
    status: found && STATUSES.includes(r.status) ? r.status : found ? 'InTransit' : 'NotFound',
    events: found ? events : [],
    eta: found && /^\d{4}-\d{2}-\d{2}/.test(r.eta || '') ? r.eta : null,
    carrier: String(r.carrier || courier || ''),
  };
}

// One page at a time, so the hidden browser never opens a pile of tabs.
let line = Promise.resolve();
function track(courier, number, country) {
  const key = [courier, number, country].join('|'), hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value);
  const job = line.then(() => lookup(courier, number, country)).then(value => { cache.set(key, { at: Date.now(), value }); return value; });
  line = job.catch(() => {});
  return job;
}

/* ---------- command line test ---------- */
if (process.argv.includes('--try')) {
  const [courier, ...rest] = process.argv.slice(process.argv.indexOf('--try') + 1);
  const number = rest.join('').replace(/\s+/g, '');
  if (!number) { console.log('Use: npm run try -- USPS 9534614157916335455358'); process.exit(1); }
  try { console.log(JSON.stringify(await lookup(courier, number, env.COUNTRY || ''), null, 2)); }
  catch (e) { console.log('Problem:', e.message); process.exitCode = 1; }
  await context?.close();
  process.exit();
}

/* ---------- the web address the app talks to ---------- */
const send = (res, body, status = 200) => {
  res.writeHead(status, {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'x-pass', 'Access-Control-Allow-Methods': 'GET, OPTIONS',
  });
  res.end(JSON.stringify(body));
};

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, {});
  if (!env.PASSCODE) return send(res, { ok: false, error: 'The relay has no passcode. Add PASSCODE to the .env file on your computer.' }, 500);
  if (req.headers['x-pass'] !== env.PASSCODE) return send(res, { ok: false, error: 'Wrong passcode.' }, 401);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/ping') return send(res, { ok: true });
  if (url.pathname !== '/track') return send(res, { ok: false, error: 'Not found.' }, 404);
  const number = (url.searchParams.get('number') || '').toUpperCase();
  if (!/^[A-Z0-9]{6,40}$/.test(number)) return send(res, { ok: false, error: 'That tracking number does not look right. Use letters and digits only.' });
  try { send(res, await track(url.searchParams.get('courier') || '', number, url.searchParams.get('country') || '')); }
  catch (e) {
    if (!(e instanceof Problem)) console.error(e);
    send(res, { ok: false, error: e instanceof Problem ? e.message : 'The relay hit an unexpected problem. Look at its window on your computer.' });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Order Tracker relay is running on port ${PORT}. Leave this window open.`));
