# Fleet register website

The Complete Fleet register as a normal website that staff open in any desktop or phone browser, no Claude account needed.
The same app also runs inside Claude; `tools/build.py` copies the Claude version in, so both stay the same.

## How it works
- `public/index.html` – the app (built from the Claude version, do not edit by hand).
- `public/shim.js` – sign-in by emailed code, database, live updates, private file storage (Supabase).
- `api/` – Vercel functions: `config` (public settings), `blob` (private files, signed-in users only), `sample` (document reading with Claude; the API key stays on the server).
- `supabase/schema.sql` – tables and security rules.

## Security
- Only emails at completeconstruction.co.nz, or listed in `allowed_emails`, can sign in. Sign-in is by a one-time code sent to that email; no passwords to leak.
- Every database row is checked by Supabase row-level security. Users, access, invites and settings can only be changed by admins.
- Photos, signatures and documents are in a private bucket and only served to signed-in staff through short-lived links.
- Strict browser security headers (HTTPS only, no framing, content security policy) in `vercel.json`. Search engines are asked not to index it.

## Setup (once)
1. In Vercel, import this GitHub repository as a new project (no build settings needed).
2. In the project's Storage (or Integrations) tab add **Supabase** and create a database. Vercel adds `SUPABASE_URL` and `SUPABASE_ANON_KEY` for you.
3. In Supabase, open SQL editor, paste `supabase/schema.sql` and run it. Then make yourself an admin:
   `insert into allowed_emails(email,is_admin) values ('you@completeconstruction.co.nz', true);`
4. In Supabase › Authentication › Email templates › Magic link, add `Your code is {{ .Token }}` so the email shows the 6-digit code. Under URL configuration set the Site URL to the Vercel address.
5. Optional, for reading delivery sheets and receipts: add `ANTHROPIC_API_KEY` in Vercel › Settings › Environment variables.
6. Redeploy.
