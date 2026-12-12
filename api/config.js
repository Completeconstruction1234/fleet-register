const { URL_, ANON } = require('./_auth');
module.exports = (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (!URL_ || !ANON) return res.status(503).json({ error: 'not configured' });
  res.json({ url: URL_, anonKey: ANON, ai: !!process.env.ANTHROPIC_API_KEY });
};
