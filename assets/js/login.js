(function () {
  var form = document.getElementById('login-form');
  var user = document.getElementById('username');
  var pass = document.getElementById('password');
  var remember = document.getElementById('remember');
  var submit = document.getElementById('submit');
  var alertBox = document.getElementById('alert');
  var alertText = document.getElementById('alert-text');
  var toggle = document.getElementById('pw-toggle');

  function setFieldError(input, show) {
    var field = input.closest('.field');
    var msg = field.querySelector('.field-err');
    field.classList.toggle('invalid', show);
    msg.hidden = !show;
    input.setAttribute('aria-invalid', String(show));
  }
  function showAlert(text) {
    alertText.textContent = text;
    alertBox.hidden = false;
  }
  function busy(on) {
    submit.setAttribute('aria-busy', String(on));
    submit.disabled = on;
    submit.querySelector('.label').textContent = on ? 'Signing in?' : 'Sign in';
  }
  // Only same-site relative paths are accepted as a post-login destination.
  function destination() {
    var next = new URLSearchParams(location.search).get('next');
    return next && /^\/(?![\/\\])/.test(next) ? next : '/';
  }

  toggle.addEventListener('click', function () {
    var show = pass.type === 'password';
    pass.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    pass.focus();
  });

  [user, pass].forEach(function (el) {
    el.addEventListener('input', function () { if (el.value) setFieldError(el, false); alertBox.hidden = true; });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submit.disabled) return;
    var uBad = !user.value.trim(), pBad = !pass.value;
    setFieldError(user, uBad); setFieldError(pass, pBad);
    if (uBad || pBad) { (uBad ? user : pass).focus(); return; }

    alertBox.hidden = true;
    busy(true);
    fetch('/api/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user.value.trim(), password: pass.value, remember: remember.checked })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; });
    }).then(function (res) {
      if (res.ok) { location.replace(destination()); return; }
      busy(false);
      showAlert(res.data.error || 'Unable to sign in. Please try again.');
      pass.value = ''; pass.focus();
    }).catch(function () {
      busy(false);
      showAlert('Network error. Check your connection and try again.');
    });
  });
})();
