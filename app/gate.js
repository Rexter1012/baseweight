// Baseweight sign-in gate. Runs before the app: signs people in, loads their saved data from
// Supabase, checks their trial or purchase, then starts the app. While the app runs it saves
// every change to the cloud in the background.
(function () {
  'use strict';
  var C = window.BW_CONFIG || {}, KEY = 'bwb', UIDKEY = 'bwb_uid', ANON = 'bwb_anon';
  var origSet = Storage.prototype.setItem;
  var gate = document.getElementById('gate'), T0 = Date.now(), SPLASH = gate.innerHTML;
  var sb = null, user = null, acct = null, uid = null, started = false;
  var lastSynced = null, pending = null, timer = null, status = 'Saved on this device', mode = 'in';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(html) { document.body.classList.remove('on'); gate.className = ''; gate.hidden = false; gate.innerHTML = '<div class="gc">' + html + '</div>'; }
  function splash() { if (gate.classList.contains('bs')) return; document.body.classList.remove('on'); gate.className = 'bs'; gate.hidden = false; gate.innerHTML = SPLASH; }
  function hold() { var r = 2000 - (Date.now() - T0); return r > 0 ? new Promise(function (res) { setTimeout(res, r); }) : Promise.resolve(); }
  function head(title, sub) { return '<div class="gl" role="img" aria-label="Baseweight"></div><h2 class="gt">' + esc(title) + '</h2>' + (sub ? '<div class="mut gs">' + sub + '</div>' : ''); }
  function msg(t, bad) { var m = gate.querySelector('.gm'); if (m) { m.textContent = t || ''; m.style.color = bad ? 'var(--bad)' : 'var(--mut)'; } }
  function busy(on) { var b = gate.querySelector('[data-go]'); if (b) { b.disabled = on; b.style.opacity = on ? .6 : 1; } }

  // ---------- screens ----------
  function authScreen(m) {
    mode = m || mode;
    var up = mode === 'up';
    show(head(up ? 'Start your free trial' : 'Welcome back', up ? '14 days free. No card needed.' : 'Log in to open your gear.') +
      '<div class="card" style="margin-top:14px"><div class="acs"><button class="chip ' + (up ? 'on' : '') + '" data-m="up">Sign Up</button><button class="chip ' + (up ? '' : 'on') + '" data-m="in">Log In</button></div>' +
      '<form id="af" novalidate><div class="g" style="grid-template-columns:1fr"><label>Email<input id="ge" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com"></label>' +
      '<label>Password<input id="gp" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '" placeholder="' + (up ? 'At least 8 characters' : 'Your password') + '"></label></div>' +
      '<button class="add sv" style="margin-top:14px" type="submit" data-go="1">' + (up ? 'Create Account' : 'Log In') + '</button></form>' +
      '<div class="gm mut" style="margin-top:10px;min-height:18px"></div>' +
      (up ? '' : '<button class="gk" data-forgot="1">Forgot password?</button>') + '</div>' +
      '<div class="mut" style="margin-top:12px;text-align:center"><a href="/" style="color:inherit">Back to baseweight home</a></div>');
    gate.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { authScreen(b.dataset.m); }; });
    gate.querySelector('#af').onsubmit = function (e) { e.preventDefault(); doAuth(up); };
    var f = gate.querySelector('[data-forgot]'); if (f) f.onclick = doForgot;
  }
  function creds() { return { email: (gate.querySelector('#ge').value || '').trim(), password: gate.querySelector('#gp').value || '' }; }
  async function doAuth(up) {
    var c = creds();
    if (!/^\S+@\S+\.\S+$/.test(c.email)) return msg('Enter a valid email address.', 1);
    if (up && c.password.length < 8) return msg('Use at least 8 characters for your password.', 1);
    if (!c.password) return msg('Enter your password.', 1);
    busy(1); msg('One moment...');
    try {
      if (up) {
        var r = await sb.auth.signUp({ email: c.email, password: c.password, options: { emailRedirectTo: location.origin + '/app/' } });
        if (r.error) throw r.error;
        if (!r.data.session) { busy(0); return msg('Check your email and tap the confirmation link. Then come back and log in.'); }
        return proceed(r.data.session);
      }
      var s = await sb.auth.signInWithPassword({ email: c.email, password: c.password });
      if (s.error) throw s.error;
      proceed(s.data.session);
    } catch (e) { busy(0); msg(friendly(e), 1); }
  }
  function friendly(e) {
    var t = (e && e.message) || 'Something went wrong. Try again.';
    if (/invalid login/i.test(t)) return 'That email and password do not match.';
    if (/already registered|already been registered/i.test(t)) return 'That email already has an account. Tap Log in.';
    if (/email not confirmed/i.test(t)) return 'Please confirm your email first. Check your inbox for the link.';
    if (/rate limit|too many/i.test(t)) return 'Too many tries. Wait a few minutes and try again.';
    if (/fetch|network/i.test(t)) return 'No connection. Check your internet and try again.';
    return t;
  }
  async function doForgot() {
    var e = (gate.querySelector('#ge').value || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(e)) return msg('Type your email above first, then tap Forgot password.', 1);
    var r = await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + '/app/' });
    msg(r.error ? friendly(r.error) : 'If that email has an account, a reset link is on its way.', !!r.error);
  }
  function resetScreen() {
    show(head('Choose a new password') + '<div class="card" style="margin-top:14px"><form id="rf" novalidate><div class="g" style="grid-template-columns:1fr"><label>New password<input id="gp" type="password" autocomplete="new-password" placeholder="At least 8 characters"></label></div><button class="add sv" style="margin-top:14px" type="submit" data-go="1">Save password</button></form><div class="gm mut" style="margin-top:10px;min-height:18px"></div></div>');
    gate.querySelector('#rf').onsubmit = async function (e) {
      e.preventDefault(); var p = gate.querySelector('#gp').value;
      if (p.length < 8) return msg('Use at least 8 characters.', 1);
      busy(1); var r = await sb.auth.updateUser({ password: p });
      if (r.error) { busy(0); return msg(friendly(r.error), 1); }
      location.href = '/app/';
    };
  }
  function errScreen(t) {
    show(head('Could not load your account', esc(t)) + '<button class="add sv" style="margin-top:14px" data-retry="1">Try Again</button><button class="gk" data-out="1">Log Out</button>');
    gate.querySelector('[data-retry]').onclick = function () { location.reload(); };
    gate.querySelector('[data-out]').onclick = logout;
  }
  function checkoutUrl() {
    if (!C.checkoutUrl) return '';
    return C.checkoutUrl + (C.checkoutUrl.indexOf('?') < 0 ? '?' : '&') + 'client_reference_id=' + encodeURIComponent(uid) + '&prefilled_email=' + encodeURIComponent(user.email || '');
  }
  function paywall(cloud) {
    var url = checkoutUrl();
    show(head('Your free trial has ended', 'Your gear is safe. Unlock Baseweight once, for $27, to keep using it.') +
      '<div class="card" style="margin-top:14px">' +
      (url ? '<a class="add sv unl" style="display:block;text-align:center;text-decoration:none" href="' + esc(url) + '">Unlock for $27</a>' : '<div class="mut">Payments are not open yet. Check back soon.</div>') +
      '<button class="gk" data-exp="1">Download My Data</button><button class="gk" data-out="1">Log Out</button></div>' +
      '<div class="mut" style="margin-top:12px;text-align:center">We keep your gear until you delete your account.<br><button class="gk" data-del="1" style="margin-top:4px">Delete My Account</button></div><div class="gm mut" style="text-align:center;min-height:18px;margin-top:6px"></div>');
    gate.querySelector('[data-exp]').onclick = function () { download(cloud || {}); };
    var dl = gate.querySelector('[data-del]');
    dl.onclick = async function () {
      if (!dl.dataset.arm) { dl.dataset.arm = '1'; dl.innerHTML = 'You sure?<br><small>This cannot be undone.</small>'; dl.style.color = 'var(--bad)'; setTimeout(function () { dl.dataset.arm = ''; dl.textContent = 'Delete My Account'; dl.style.color = ''; }, 4000); return; }
      dl.disabled = true; var m = await deleteAccount(); dl.disabled = false; dl.dataset.arm = ''; dl.textContent = 'Delete My Account'; dl.style.color = ''; if (m) msg(m, 1);
    };
    gate.querySelector('[data-out]').onclick = logout;
  }
  function download(obj) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    a.download = 'baseweight-data.json'; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- sign in flow ----------
  async function proceed(session) {
    user = session.user; uid = user.id;
    splash();
    var a, d;
    try {
      a = await sb.from('accounts').select('trial_ends_at,paid').eq('user_id', uid).maybeSingle();
      d = await sb.from('user_data').select('data,updated_at').eq('user_id', uid).maybeSingle();
    } catch (e) { return errScreen(friendly(e)); }
    if (a.error || d.error) return errScreen(friendly(a.error || d.error));
    if (!a.data) return errScreen('Your account is still being set up. Wait a few seconds and try again.');
    acct = a.data;
    var cloud = d.data ? d.data.data : null;
    var access = acct.paid || new Date(acct.trial_ends_at) > new Date();

    var prev = localStorage.getItem(UIDKEY), local = localStorage.getItem(KEY), adopt = false;
    if (prev && prev !== uid) { localStorage.removeItem(KEY); localStorage.removeItem(ANON); local = null; }
    if (cloud) {
      if (!prev && local && local !== JSON.stringify(cloud)) origSet.call(localStorage, ANON, local);
      origSet.call(localStorage, KEY, JSON.stringify(cloud));
      lastSynced = d.data.updated_at;
    } else if (local) { adopt = true; }
    origSet.call(localStorage, UIDKEY, uid);

    if (!access) return paywall(cloud);
    start();
    if (adopt) schedule(local, 300);
  }

  function start() {
    if (started) return; started = true;
    gate.hidden = true; gate.className = ''; gate.innerHTML = '';
    document.body.classList.add('on');
    trialBar();
    var s = document.createElement('script'); s.textContent = document.getElementById('appjs').textContent; document.body.appendChild(s);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flush(); else refresh();
    });
    window.addEventListener('pagehide', flush);
  }
  function daysLeft() { return Math.max(0, Math.ceil((new Date(acct.trial_ends_at) - new Date()) / 864e5)); }
  function trialBar() {
    var bar = document.getElementById('trialbar'); if (!bar || acct.paid) return;
    var n = daysLeft(), url = checkoutUrl();
    bar.hidden = false;
    bar.innerHTML = '<button type="button" class="tb" data-tbacct="1" aria-label="Open your account">Free trial: ' + n + (n === 1 ? ' day' : ' days') + ' left<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' + (url ? '<a href="' + esc(url) + '">Unlock for $27</a>' : '');
  }

  // ---------- cloud saving ----------
  Storage.prototype.setItem = function (k, v) {
    origSet.apply(this, arguments);
    if (this === localStorage && k === KEY && started) schedule(v);
  };
  function setStatus(t) { status = t; }
  function schedule(v, ms) { pending = v; setStatus('Saving...'); clearTimeout(timer); timer = setTimeout(flush, ms || 1500); }
  async function flush() {
    if (pending == null) return;
    var v = pending; pending = null; clearTimeout(timer);
    if (v.length > 4500000) { setStatus('Too large to sync. Remove some photos.'); return; }
    try {
      var r = await sb.from('user_data').upsert({ user_id: uid, data: JSON.parse(v) }, { onConflict: 'user_id' }).select('updated_at').single();
      if (r.error) throw r.error;
      lastSynced = r.data.updated_at; setStatus('Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    } catch (e) {
      if (pending == null) pending = v;
      setStatus('Offline. Will retry.'); clearTimeout(timer); timer = setTimeout(flush, 15000);
    }
  }
  async function refresh() {
    if (pending != null || !started) return;
    try {
      var r = await sb.from('user_data').select('data,updated_at').eq('user_id', uid).maybeSingle();
      if (r.data && lastSynced && new Date(r.data.updated_at) > new Date(lastSynced) && pending == null) {
        origSet.call(localStorage, KEY, JSON.stringify(r.data.data)); lastSynced = r.data.updated_at; location.reload();
      }
    } catch (e) {}
  }
  async function logout() {
    await flush();
    try { await sb.auth.signOut(); } catch (e) {}
    localStorage.removeItem(KEY); localStorage.removeItem(UIDKEY); localStorage.removeItem(ANON);
    location.href = '/app/';
  }
  async function deleteAccount() {
    var r = await sb.rpc('delete_my_account');
    if (r.error) return /could not find|schema cache|does not exist/i.test(r.error.message || '') ? 'Account deletion is not switched on yet. Email us and we will delete it for you.' : friendly(r.error);
    pending = null; clearTimeout(timer); started = false;
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
    localStorage.removeItem(KEY); localStorage.removeItem(UIDKEY); localStorage.removeItem(ANON);
    location.href = '/';
    return '';
  }
  async function exportData() {
    var r = await sb.from('user_data').select('data').eq('user_id', uid).maybeSingle();
    download(r.data ? r.data.data : JSON.parse(localStorage.getItem(KEY) || '{}'));
  }

  window.BW = {
    get email() { return user && user.email; }, get paid() { return acct && acct.paid; }, get daysLeft() { return acct ? daysLeft() : 0; },
    get status() { return status; }, checkoutUrl: function () { return checkoutUrl(); }, logout: logout, exportData: exportData, deleteAccount: deleteAccount, flush: flush
  };

  // ---------- boot ----------
  async function boot() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
    if (!C.supabaseUrl || !C.supabaseAnonKey || /PASTE/.test(C.supabaseAnonKey)) {
      return show(head('Almost ready', 'Accounts are not connected yet. Add the Supabase key to config.js.'));
    }
    sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    var q = new URLSearchParams(location.search);
    sb.auth.onAuthStateChange(function (ev) {
      if (ev === 'PASSWORD_RECOVERY') resetScreen();
      if (ev === 'SIGNED_OUT' && started) { location.href = '/app/'; }
    });
    if (/type=recovery/.test(location.hash)) return resetScreen();
    var s = await sb.auth.getSession();
    await hold();
    if (s.data && s.data.session) return proceed(s.data.session);
    authScreen(q.get('mode') === 'signup' ? 'up' : 'in');
    var em = q.get('email');
    if (em) { var ei = gate.querySelector('#ge'), pi = gate.querySelector('#gp'); if (ei) { ei.value = em; if (pi) pi.focus(); } }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
