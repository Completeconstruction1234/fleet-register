// Checks the caller's Supabase sign-in and that their email is approved.
const URL_ = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
function tokenFrom(req) {
  const h = req.headers.authorization || '';
  if (/^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, '').trim();
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)fleet_at=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
async function check(req) {
  const tok = tokenFrom(req);
  if (!tok || !URL_ || !ANON) return null;
  const h = { apikey: ANON, authorization: 'Bearer ' + tok, 'content-type': 'application/json' };
  const u = await fetch(URL_ + '/auth/v1/user', { headers: h });
  if (!u.ok) return null;
  const ok = await fetch(URL_ + '/rest/v1/rpc/fleet_allowed', { method: 'POST', headers: h, body: '{}' });
  if (!ok.ok || (await ok.json()) !== true) return null;
  return { token: tok, headers: h, user: await u.json() };
}
module.exports = { check, URL_, ANON };
