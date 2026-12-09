// Order Tracker relay. Runs on Cloudflare Workers (free plan).
// A web page is not allowed to read a courier's website directly, so the app asks this relay,
// and the relay asks 17TRACK, which follows USPS, Aramex, DPD, Royal Mail and most other couriers.
//
// Secrets to set on the Worker (Settings > Variables and Secrets):
//   TRACK17_KEY  your 17TRACK API key
//   PASSCODE     any passcode you choose; type the same one into the app

const API = 'https://api.17track.net/track/v2.2/';
// 17TRACK courier codes. Others are detected from the number.
const CARRIER = { 'USPS': 21051, 'Royal Mail': 11031 };

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'x-pass',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
  },
});

async function api(env, path, body) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { '17token': env.TRACK17_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

// Turn 17TRACK's answer into the small shape the app shows.
export function normalize(item) {
  const ti = item.track_info || {};
  const providers = (ti.tracking && ti.tracking.providers) || [];
  const events = providers
    .flatMap(p => (p.events || []).map(ev => ({
      time: ev.time_utc || ev.time_iso || '',
      text: ev.description || '',
      place: ev.location || [ev.address && ev.address.city, ev.address && ev.address.country].filter(Boolean).join(', '),
    })))
    .filter(ev => ev.text)
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  const est = (ti.time_metrics && ti.time_metrics.estimated_delivery_date) || {};
  return {
    ok: true,
    status: (ti.latest_status && ti.latest_status.status) || 'NotFound',
    events,
    eta: est.to || est.from || null,
    carrier: (providers[0] && providers[0].provider && providers[0].provider.name) || '',
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return json({});
    if (!env.TRACK17_KEY || !env.PASSCODE) return json({ ok: false, error: 'The relay is missing its TRACK17_KEY or PASSCODE secret.' }, 500);
    if (request.headers.get('x-pass') !== env.PASSCODE) return json({ ok: false, error: 'Wrong passcode.' }, 401);

    const url = new URL(request.url);
    if (url.pathname === '/ping') return json({ ok: true });
    if (url.pathname !== '/track') return json({ ok: false, error: 'Not found.' }, 404);

    const number = (url.searchParams.get('number') || '').toUpperCase();
    if (!/^[A-Z0-9]{6,40}$/.test(number)) return json({ ok: false, error: 'That tracking number does not look right. Use letters and digits only.' });
    const carrier = CARRIER[url.searchParams.get('courier')];

    try {
      const info = await api(env, 'gettrackinfo', [{ number }]);
      const item = info && info.data && info.data.accepted && info.data.accepted[0];
      if (item) return json(normalize(item));

      // First time this number is asked for: register it, then the app asks again a few seconds later.
      let reg = await api(env, 'register', [carrier ? { number, carrier } : { number }]);
      if (carrier && !(reg && reg.data && reg.data.accepted && reg.data.accepted.length)) reg = await api(env, 'register', [{ number }]);
      if (reg && reg.code !== 0) return json({ ok: false, error: '17TRACK refused the request. Check the API key and the remaining quota.' });
      return json({ pending: true });
    } catch (e) {
      return json({ ok: false, error: 'Could not reach 17TRACK. Try again in a minute.' });
    }
  },
};
