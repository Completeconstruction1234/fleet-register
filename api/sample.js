// Reads delivery sheets, receipts and notices with Claude. The API key stays on the server.
const { check } = require('./_auth');
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const hits = new Map();
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'Document reading is not set up on this site.' });
  const who = await check(req);
  if (!who) return res.status(401).json({ error: 'Sign in first.' });
  const now = Date.now(), k = who.user.id, list = (hits.get(k) || []).filter(t => now - t < 60000);
  if (list.length >= 15) return res.status(429).json({ error: 'Too many documents at once. Wait a minute and try again.' });
  list.push(now); hits.set(k, list);
  const { prompt, images } = req.body || {};
  if (typeof prompt !== 'string' || prompt.length > 8000) return res.status(400).json({ error: 'Bad request' });
  const imgs = (Array.isArray(images) ? images : []).slice(0, 3).filter(i => i && /^image\/(jpeg|png|gif|webp)$/.test(i.type) && typeof i.data === 'string' && i.data.length < 7e6);
  const content = [...imgs.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.type, data: i.data } })),
    { type: 'text', text: prompt + '\n\nReply with only the JSON object, no other text.' }];
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 2000, messages: [{ role: 'user', content }] })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return res.status(502).json({ error: 'Claude could not read it just now.' });
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const m = text.match(/\{[\s\S]*\}/);
  try { return res.json({ result: m ? JSON.parse(m[0]) : null }); } catch { return res.json({ result: null }); }
};
