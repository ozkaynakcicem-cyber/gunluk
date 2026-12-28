const { timingSafeEqual, createHash } = require('crypto');

// Vercel may add a custom prefix to these names (e.g. STORAGE_KV_REST_API_URL)
const env = (...ends) => {
  for (const end of ends) {
    const name = Object.keys(process.env).find(k => k.endsWith(end));
    if (name && process.env[name]) return process.env[name];
  }
};
const URL_ = env('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL');
const TOKEN = env('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN');
const KEY = 'yemek-menu';

async function redis(command) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error('redis');
  return j.result;
}

const hash = s => createHash('sha256').update(String(s)).digest();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN || !process.env.ADMIN_SIFRE) {
    return res.status(503).json({
      veritabani: URL_ && TOKEN ? 'tamam' : 'eksik',
      sifre: process.env.ADMIN_SIFRE ? 'tamam' : 'eksik',
    });
  }
  try {
    if (req.method === 'GET') {
      // one hash field per day, so saving one week never overwrites another
      const flat = await redis(['HGETALL', KEY]);
      const menu = {};
      for (let i = 0; i < flat.length; i += 2) menu[flat[i]] = JSON.parse(flat[i + 1]);
      return res.status(200).json({ menu });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'yontem' });

    const { sifre, menu } = req.body || {};
    if (!timingSafeEqual(hash(sifre), hash(process.env.ADMIN_SIFRE))) {
      await new Promise(done => setTimeout(done, 1500));
      return res.status(401).json({ error: 'sifre' });
    }
    const days = Object.entries(menu || {});
    const valid = days.length > 0 && days.length <= 500 && days.every(([k, v]) =>
      /^\d\d\.\d\d\.\d{4}$/.test(k) && Array.isArray(v) && v.length === 4 &&
      v.every(x => typeof x === 'string' && x.length <= 100));
    if (!valid) return res.status(400).json({ error: 'veri' });
    await redis(['HSET', KEY, ...days.flatMap(([k, v]) => [k, JSON.stringify(v)])]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: 'sunucu' });
  }
};
