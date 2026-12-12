// Fleet manager website: gives the app the same window.claude features it has inside Claude,
// backed by Supabase (sign-in, database, live updates, private file storage) and the site's own API.
(function () {
  'use strict';
  const SB_VER = '2.45.4';
  let sbP = null, session = null, allowed = false, isAdmin = false, profile = null;

  const css = `#fw-login{position:fixed;inset:0;z-index:9999;background:var(--bg,#fff);color:var(--ink,#111);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Figtree,system-ui,sans-serif}
#fw-login .box{width:100%;max-width:400px}#fw-login h1{font-size:28px;margin:0 0 6px}#fw-login .brand{font-weight:800;font-size:26px}#fw-login .brand span{color:#e6261f}
#fw-login label{display:block;font-weight:600;margin:14px 0 6px}#fw-login input{width:100%;box-sizing:border-box;font-size:18px;min-height:52px;padding:10px 12px;border:1px solid #c9ced6;border-radius:10px}
#fw-login button{width:100%;min-height:54px;font-size:18px;font-weight:700;border:0;border-radius:12px;background:#e6261f;color:#fff;margin-top:16px}#fw-login button.sec{background:transparent;color:inherit;border:1px solid #c9ced6}
#fw-login p{line-height:1.45}#fw-login .err{color:#e6261f}#fw-login .sm{color:#5b6470;font-size:14px}`;

  function cfg() { return fetch('/api/config').then(r => { if (!r.ok) throw new Error('The site is not set up yet.'); return r.json(); }); }
  function sb() {
    if (!sbP && window.__fleetTestClient) sbP = Promise.resolve(window.__fleetTestClient);
    if (!sbP) sbP = Promise.all([cfg(), import('https://esm.sh/@supabase/supabase-js@' + SB_VER)]).then(([c, m]) =>
      m.createClient(c.url, c.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } }));
    return sbP;
  }
  function setCookie(tok) {
    document.cookie = 'fleet_at=' + (tok ? encodeURIComponent(tok) : '') + '; Path=/; SameSite=Strict; Secure' + (tok ? '; Max-Age=3600' : '; Max-Age=0');
  }

  // ---------- Sign in ----------
  function loginUI(c, msg) {
    return new Promise(resolve => {
      if (!document.getElementById('fw-css')) { const s = document.createElement('style'); s.id = 'fw-css'; s.textContent = css; document.head.appendChild(s); }
      const el = document.createElement('div'); el.id = 'fw-login';
      const step1 = () => {
        el.innerHTML = '<div class="box"><div class="brand">complete<span>.</span></div><h1>Fleet manager</h1><p>Sign in with your work email. We\'ll email you a sign-in link.</p>' +
          (msg ? '<p class="err">' + msg + '</p>' : '') +
          '<form id="fw1"><label for="fwE">Work email</label><input id="fwE" type="email" autocomplete="email" inputmode="email" required>' +
          '<button type="submit">Email me a sign-in link</button><p class="err" id="fwErr"></p></form></div>';
        el.querySelector('#fw1').onsubmit = async e => {
          e.preventDefault(); const em = el.querySelector('#fwE').value.trim().toLowerCase(); const b = el.querySelector('button'); b.disabled = true; b.textContent = 'Sending…';
          const { error } = await c.auth.signInWithOtp({ email: em, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
          if (error) { b.disabled = false; b.textContent = 'Email me a sign-in link'; el.querySelector('#fwErr').textContent = error.message; return; }
          step2(em);
        };
      };
      const step2 = em => {
        el.innerHTML = '<div class="box"><h1>Check your email</h1><p>We sent a sign-in email to <b></b>. Tap the link in it on this device. If the email shows a code, type it below.</p>' +
          '<form id="fw2"><label for="fwC">Sign-in code</label><input id="fwC" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="10" required>' +
          '<button type="submit">Sign in</button><button type="button" class="sec" id="fwBack">Use a different email</button><p class="err" id="fwErr"></p></form></div>';
        el.querySelector('b').textContent = em;
        el.querySelector('#fwBack').onclick = () => { msg = ''; step1(); };
        el.querySelector('#fw2').onsubmit = async e => {
          e.preventDefault(); const b = el.querySelector('button'); b.disabled = true; b.textContent = 'Signing in…';
          const { data, error } = await c.auth.verifyOtp({ email: em, token: el.querySelector('#fwC').value.trim(), type: 'email' });
          if (error) { b.disabled = false; b.textContent = 'Sign in'; el.querySelector('#fwErr').textContent = 'That code didn\'t work. Check it, or ask for a new one.'; return; }
          el.remove(); resolve(data.session);
        };
      };
      step1(); document.body.appendChild(el);
    });
  }

  let readyP = null;
  function ready() {
    if (readyP) return readyP;
    readyP = (async () => {
      const c = await sb();
      let msg = '';
      for (;;) {
        const { data } = await c.auth.getSession();
        session = data.session || await loginUI(c, msg);
        const [a, ad] = await Promise.all([c.rpc('fleet_allowed'), c.rpc('fleet_admin')]);
        allowed = !!a.data; isAdmin = !!ad.data;
        if (allowed) break;
        await c.auth.signOut(); session = null; msg = 'That email isn\'t approved for the Fleet manager yet. Ask Brent to add you.';
      }
      setCookie(session.access_token);
      c.auth.onAuthStateChange((ev, s) => { session = s; setCookie(s && s.access_token); if (ev === 'SIGNED_OUT') location.reload(); });
      const u = session.user, em = (u.email || '').toLowerCase();
      const { data: p } = await c.from('profiles').select('*').eq('id', u.id).maybeSingle();
      const guess = em.split('@')[0].split(/[._-]/).map(w => w ? w[0].toUpperCase() + w.slice(1) : '').join(' ').trim();
      profile = { id: u.id, email: em, name: (p && p.name) || guess };
      await c.from('profiles').upsert({ id: u.id, email: em, name: profile.name, last_seen: new Date().toISOString() });
      addSignOut(c);
      return c;
    })();
    return readyP;
  }

  function addSignOut(c) {
    const b = document.createElement('button'); b.textContent = 'Sign out'; b.className = 'btn';
    b.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:50;font-size:13px;min-height:36px;padding:6px 12px;opacity:.85';
    b.onclick = async () => { setCookie(''); await c.auth.signOut(); location.reload(); };
    document.body.appendChild(b);
  }

  // ---------- Database ----------
  const collOf = p => p.replace(/\/[^/]+$/, '');
  const idOf = p => p.split('/').pop();
  const clone = o => JSON.parse(JSON.stringify(o == null ? {} : o));
  const snap = (path, row) => ({ id: idOf(path), exists: !!row, data: () => (row ? clone(row.data) : undefined) });
  let chanN = 0;

  function makeDb(c) {
    const doc = path => ({
      id: idOf(path), path,
      async get() { const { data, error } = await c.from('docs').select('path,data').eq('path', path).maybeSingle(); if (error) throw error; return snap(path, data); },
      async set(o) { const { error } = await c.from('docs').upsert({ path, coll: collOf(path), data: clone(o) }); if (error) throw error; },
      async update(o) { const cur = await this.get(); if (!cur.exists) throw new Error('Not found'); return this.set({ ...cur.data(), ...o }); },
      async delete() { const { error } = await c.from('docs').delete().eq('path', path); if (error) throw error; },
      onSnapshot(cb, err) {
        let live = true; const ch = c.channel('d' + (++chanN));
        const load = () => this.get().then(s => live && cb(s), e => err && err(e));
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'path=eq.' + path }, load).subscribe(st => { if (st === 'SUBSCRIBED') load(); });
        return () => { live = false; c.removeChannel(ch); };
      }
    });
    const collection = coll => ({
      doc: id => doc(coll + '/' + id),
      async get() { const rows = await loadColl(coll); return { docs: rows.map(r => snap(r.path, r)), size: rows.length, empty: !rows.length }; },
      onSnapshot(cb, err) {
        let live = true; const ch = c.channel('c' + (++chanN)); const map = new Map(); let t = null;
        const emit = () => { if (!live) return; const docs = [...map.values()].map(r => snap(r.path, r)); cb({ docs, size: docs.length, empty: !docs.length }); };
        const later = () => { clearTimeout(t); t = setTimeout(emit, 60); };
        const full = () => loadColl(coll).then(rows => { map.clear(); rows.forEach(r => map.set(r.path, r)); emit(); }, e => err && err(e));
        ch.on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'coll=eq.' + coll }, p => {
          if (p.eventType === 'DELETE') map.delete(p.old.path); else map.set(p.new.path, p.new); later();
        }).subscribe(st => { if (st === 'SUBSCRIBED') full(); else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') full(); });
        // Catch anything missed while the phone was asleep.
        const vis = () => { if (document.visibilityState === 'visible') full(); };
        document.addEventListener('visibilitychange', vis);
        return () => { live = false; document.removeEventListener('visibilitychange', vis); c.removeChannel(ch); };
      }
    });
    async function loadColl(coll) {
      const out = []; for (let from = 0; ; from += 1000) {
        const { data, error } = await c.from('docs').select('path,data').eq('coll', coll).range(from, from + 999); if (error) throw error;
        out.push(...data); if (data.length < 1000) return out;
      }
    }
    return { doc, collection };
  }

  // ---------- Files ----------
  function makeAssets(c) {
    return {
      async upload(file, opt) {
        const type = (opt && opt.type) || file.type || 'application/octet-stream';
        if (file.size > 25 * 1024 * 1024) throw new Error('That file is over 25 MB.');
        const id = crypto.randomUUID().replace(/-/g, '');
        const { error } = await c.storage.from('assets').upload(id, file, { contentType: type, upsert: false });
        if (error) throw error;
        await c.from('assets').insert({ id, content_type: type, name: file.name || null, created_by: session.user.id });
        return { id, contentType: type };
      }
    };
  }

  // ---------- AI reading ----------
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  function makeSample() {
    return {
      limits: async () => ({ images: { maxCount: 3 } }),
      async json(prompt, opt) {
        const imgs = [];
        for (const im of ((opt && opt.images) || []).slice(0, 3)) imgs.push({ type: im.type || 'image/jpeg', data: await b64(im) });
        const r = await fetch('/api/sample', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ prompt, images: imgs }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Claude could not read it.');
        return j.result;
      }
    };
  }

  // ---------- Downloads ----------
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.html?$/i.test(filename) ? 'text/html' : /\.csv$/i.test(filename) ? 'text/csv' : 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename || 'download'; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      return { status: 'saved' };
    }
  };

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let sampleOk = null;

  window.claude = {
    async use(name) {
      if (name === 'downloads') return downloads;
      const c = await ready();
      if (name === 'db') return makeDb(c);
      if (name === 'assets') return makeAssets(c);
      if (name === 'user') return {
        me: async () => ({ id: profile.id, name: profile.name, email: profile.email, canEdit: isAdmin }),
        profiles: async ids => {
          const want = [...new Set(ids || [])].filter(x => UUID.test(x)); const out = {};
          for (let i = 0; i < want.length; i += 100) {
            const { data } = await c.from('profiles').select('id,name,email').in('id', want.slice(i, i + 100));
            (data || []).forEach(p => { out[p.id] = { name: p.name, email: p.email }; });
          }
          return out;
        }
      };
      if (name === 'sample') {
        if (sampleOk === null) sampleOk = await fetch('/api/config').then(r => r.json()).then(j => !!j.ai).catch(() => false);
        return sampleOk ? makeSample() : null;
      }
      return null; // Outlook sending is only available inside Claude.
    }
  };
  ready();
})();
