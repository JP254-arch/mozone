/* MediCore HMS — sign in / create account.
   Talks to:  GET /auth/options · POST /auth/login · POST /auth/register · GET /auth/me · GET /ping  */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const REMEMBER_KEY = 'mc-remember-email';
  const FALLBACK_ROLES = ['Doctor', 'Nurse', 'Receptionist', 'Billing Staff', 'Lab Technician'];

  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.9 10.9 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.7C3.9 8.4 2 12 2 12s3.6 6 10 6c1.7 0 3.2-.4 4.5-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

  let registrationEnabled = true;

  /* ---------- helpers ---------- */
  // only ever redirect to a page of this app (prevents ?next=https://evil.example open-redirects)
  function safeNext(v) { return v && /^[a-z0-9_-]+\.html(\?[\w=&%.-]*)?$/i.test(v) && !/^login\.html/i.test(v) ? v : 'dashboard.html'; }
  const NEXT = safeNext(new URLSearchParams(location.search).get('next'));

  function setBusy(btn, busy, label) {
    btn.classList.toggle('is-busy', busy);
    btn.disabled = busy;
    if (label) btn.querySelector('.lbl').textContent = label;
  }
  function alertBox(el, type, msg) {
    if (!msg) { el.className = 'auth-alert'; el.textContent = ''; return; }
    const icon = { err: 'alert-circle', info: 'info-circle', ok: 'circle-check' }[type];
    el.className = 'auth-alert on ' + type;
    el.innerHTML = '<i class="ti ti-' + icon + '"></i><span></span>';
    el.lastChild.textContent = msg;
  }
  const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  /* ---------- tabs ---------- */
  function showTab(which) {
    if (which === 'signup' && !registrationEnabled) which = 'signin';
    const up = which === 'signup';
    $('tab-signin').classList.toggle('on', !up);
    $('tab-signup').classList.toggle('on', up);
    $('tab-signin').setAttribute('aria-selected', String(!up));
    $('tab-signup').setAttribute('aria-selected', String(up));
    $('panel-signin').hidden = up;
    $('panel-signup').hidden = !up;
    document.title = (up ? 'Create account' : 'Sign in') + ' — MediCore HMS';
    if (history.replaceState) history.replaceState(null, '', up ? '#signup' : location.pathname + location.search);
    const first = (up ? $('su-name') : $('si-email'));
    if (first && window.innerWidth > 700) setTimeout(() => first.focus(), 30);
  }
  $('tab-signin').addEventListener('click', () => showTab('signin'));
  $('tab-signup').addEventListener('click', () => showTab('signup'));
  $('backToSignin').addEventListener('click', () => {
    $('signupDone').hidden = true; $('signupFormWrap').hidden = false; showTab('signin');
  });

  /* ---------- password fields ---------- */
  document.querySelectorAll('[data-eye]').forEach(function (btn) {
    btn.innerHTML = EYE;
    btn.addEventListener('click', function () {
      const input = $(btn.dataset.eye), show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? EYE_OFF : EYE;
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      input.focus();
    });
  });
  $('si-pass').addEventListener('keyup', (e) => $('capsWarn').classList.toggle('on', !!(e.getModifierState && e.getModifierState('CapsLock'))));
  $('si-pass').addEventListener('blur', () => $('capsWarn').classList.remove('on'));

  function strength(v) {
    let s = 0;
    if (v.length >= 8) s++; if (v.length >= 12) s++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
    if (/[0-9]/.test(v)) s++;
    if (/[^A-Za-z0-9]/.test(v)) s++;
    return v ? Math.max(1, s) : 0;
  }
  $('su-pass').addEventListener('input', function () {
    const s = strength(this.value);
    $('pwBar').style.width = [0, 20, 40, 60, 80, 100][s] + '%';
    $('pwBar').style.background = ['', 'var(--red)', 'var(--amber)', 'var(--amber)', 'var(--green)', 'var(--green)'][s];
    $('pwLabel').textContent = ['', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'][s];
  });

  /* ---------- sign in ---------- */
  const savedEmail = (function () { try { return localStorage.getItem(REMEMBER_KEY) || ''; } catch (e) { return ''; } })();
  if (savedEmail) { $('si-email').value = savedEmail; $('si-remember').checked = true; }

  $('form-signin').addEventListener('submit', async function (e) {
    e.preventDefault();
    const form = this, box = $('signinAlert'), btn = $('signinBtn');
    mcForm.clearErrors(form); alertBox(box, null);
    const email = $('si-email').value.trim(), password = $('si-pass').value;
    const errs = {};
    if (!looksLikeEmail(email)) errs.email = ['Enter a valid email address.'];
    if (!password) errs.password = ['Enter your password.'];
    if (Object.keys(errs).length) { mcForm.showErrors(form, errs); return; }

    setBusy(btn, true, 'Signing in…');
    try {
      const r = await api.post('/auth/login', { email: email, password: password });
      api.setSession(r.token, r.user);
      try { $('si-remember').checked ? localStorage.setItem(REMEMBER_KEY, email) : localStorage.removeItem(REMEMBER_KEY); } catch (x) { /* ignore */ }
      setBusy(btn, true, 'Welcome, ' + String(r.user.name || '').split(' ').slice(-1)[0] + '…');
      location.replace(NEXT);
    } catch (err) {
      setBusy(btn, false, 'Sign in');
      if (err.errors && Object.keys(err.errors).length) mcForm.showErrors(form, err.errors);
      alertBox(box, err.status === 403 ? 'info' : 'err', err.message);
      if (err.status === 422 || err.status === 0) $('si-pass').select();
    }
  });

  $('forgotLink').addEventListener('click', function () {
    mcModal({
      title: 'Forgot your password?',
      intro: '<p>For security, passwords are reset by an administrator. Ask your Super Admin to open <strong>Settings → Users</strong> and choose <strong>Reset password</strong> — you will receive a temporary password to change after signing in.</p>',
      fields: [], cancel: 'Got it',
    });
  });

  /* ---------- sign up ---------- */
  $('form-signup').addEventListener('submit', async function (e) {
    e.preventDefault();
    const form = this, box = $('signupAlert'), btn = $('signupBtn');
    mcForm.clearErrors(form); alertBox(box, null);
    const v = {
      name: $('su-name').value.trim(), email: $('su-email').value.trim(), phone: $('su-phone').value.trim(),
      requested_role: $('su-role').value, department_id: $('su-dept').value,
      password: $('su-pass').value, password_confirmation: $('su-pass2').value,
    };

    const errs = {};
    if (v.name.length < 3) errs.name = ['Enter your full name.'];
    if (!looksLikeEmail(v.email)) errs.email = ['Enter a valid email address.'];
    if (!v.requested_role) errs.requested_role = ['Choose the role you work as.'];
    if (v.password.length < 8 || !/[a-z]/.test(v.password) || !/[A-Z]/.test(v.password) || !/[0-9]/.test(v.password)) {
      errs.password = ['Use at least 8 characters with upper & lower case letters and a number.'];
    }
    if (v.password !== v.password_confirmation) errs.password_confirmation = ['The two passwords do not match.'];
    if (!$('su-terms').checked) { alertBox(box, 'err', 'Please confirm the confidentiality statement to continue.'); }
    if (Object.keys(errs).length || !$('su-terms').checked) { mcForm.showErrors(form, errs); return; }

    const body = { name: v.name, email: v.email, requested_role: v.requested_role, password: v.password, password_confirmation: v.password_confirmation };
    if (v.phone) body.phone = v.phone;
    if (v.department_id) body.department_id = v.department_id;

    setBusy(btn, true, 'Sending request…');
    try {
      await api.post('/auth/register', body);
      $('si-email').value = v.email;
      $('signupFormWrap').hidden = true; $('signupDone').hidden = false;
      form.reset(); $('pwBar').style.width = '0'; $('pwLabel').textContent = '';
    } catch (err) {
      if (err.errors && Object.keys(err.errors).length) mcForm.showErrors(form, err.errors);
      alertBox(box, 'err', err.message);
    } finally { setBusy(btn, false, 'Request account'); }
  });

  /* ---------- server status / options ---------- */
  function setServer(state, text) {
    $('srv').className = 'srv ' + state;
    $('srvText').textContent = text;
  }
  $('srvUrl').textContent = api.base;

  async function loadOptions() {
    setServer('', 'Checking server…');
    try {
      const o = await api.get('/auth/options');
      setServer('up', 'Server connected');
      if (o.hospital_name) { $('brandHospital').textContent = o.hospital_name; }
      registrationEnabled = !!o.registration_enabled;
      fillSelect($('su-role'), (o.roles && o.roles.length ? o.roles : FALLBACK_ROLES).map((r) => ({ id: r, name: r })), { placeholder: 'Select role' });
      fillSelect($('su-dept'), o.departments || [], { placeholder: 'Select department' });
      applyRegistrationState();
    } catch (err) {
      setServer('down', err.status === 0 ? 'Server unreachable' : 'Server error');
      fillSelect($('su-role'), FALLBACK_ROLES.map((r) => ({ id: r, name: r })), { placeholder: 'Select role' });
      alertBox($('signinAlert'), 'err', err.message);
    }
  }
  function applyRegistrationState() {
    $('tab-signup').disabled = !registrationEnabled;
    $('tab-signup').title = registrationEnabled ? '' : 'Self-registration is switched off';
    $('signupOff').hidden = registrationEnabled;
    $('form-signup').hidden = !registrationEnabled;
    if (!registrationEnabled && !$('panel-signup').hidden) showTab('signin');
  }

  $('changeServer').addEventListener('click', function () {
    mcModal({
      title: 'API server', subtitle: 'Where the MediCore backend is running.',
      fields: [{ name: 'url', label: 'API URL', value: api.base, placeholder: 'http://localhost:8000/api', full: true, required: true,
                 help: 'Default: ' + api.defaultBase }],
      submit: 'Test & save',
      onSubmit: async function (v) {
        const url = v.url.replace(/\/+$/, '');
        if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new ApiError(422, { message: 'Enter a full URL starting with http:// or https://', errors: { url: ['Enter a full URL starting with http:// or https://'] } });
        let res;
        try { res = await fetch(url + '/ping', { headers: { Accept: 'application/json' } }); }
        catch (x) { throw new ApiError(0, { message: 'Could not reach ' + url + '/ping — check the address and that the server allows this origin (CORS).' }); }
        if (!res.ok) throw new ApiError(res.status, { message: 'The server answered ' + res.status + ' — is this the MediCore API?' });
        api.setBase(url === api.defaultBase ? '' : url);
        location.reload();
      },
    });
  });

  /* ---------- boot ---------- */
  $('yr').textContent = new Date().getFullYear();
  showTab(location.hash === '#signup' ? 'signup' : 'signin');
  window.addEventListener('hashchange', () => showTab(location.hash === '#signup' ? 'signup' : 'signin'));

  (async function boot() {
    // already signed in? validate the token and skip straight to the app
    if (api.token()) {
      try { const r = await api.get('/auth/me'); api.setUser(r.user); location.replace(NEXT); return; }
      catch (e) { if (e.status === 401 || e.status === 403) api.clear(); }
    }
    loadOptions();
  })();
})();
