// Serves a private uploaded file to a signed-in, approved user by redirecting to a short-lived link.
const { check, URL_ } = require('./_auth');
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'private, no-store');
  const id = String(req.query.id || '');
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_.-]{7,79}$/.test(id) || id.includes('..')) return res.status(400).send('Bad file id');
  const who = await check(req);
  if (!who) return res.status(401).send('Sign in to the Fleet manager to see this file.');
  const r = await fetch(URL_ + '/storage/v1/object/sign/assets/' + id, { method: 'POST', headers: who.headers, body: JSON.stringify({ expiresIn: 300 }) });
  if (!r.ok) return res.status(404).send('File not found');
  const j = await r.json();
  const signed = j.signedURL || j.signedUrl;
  res.writeHead(302, { location: URL_ + '/storage/v1' + signed, 'cache-control': 'private, no-store' });
  res.end();
};
