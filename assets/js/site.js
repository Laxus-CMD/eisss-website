(function () {
  document.documentElement.classList.add('js');

  var header = document.querySelector('.site-header');
  var nav = document.getElementById('nav');
  var toggle = document.querySelector('.menu-toggle');
  var mega = document.querySelector('.has-mega');
  var trigger = mega.querySelector('.nav-trigger');
  var desktop = window.matchMedia('(min-width: 981px)');
  var closeTimer;

  // Header border once scrolled
  function onScroll() { header.classList.toggle('scrolled', window.scrollY > 8); }
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Mega menu
  function setMega(open) {
    mega.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }
  trigger.addEventListener('click', function () { setMega(!mega.classList.contains('open')); });
  mega.addEventListener('mouseenter', function () { if (desktop.matches) { clearTimeout(closeTimer); setMega(true); } });
  mega.addEventListener('mouseleave', function () { if (desktop.matches) { closeTimer = setTimeout(function () { setMega(false); }, 160); } });
  mega.addEventListener('focusout', function (e) { if (desktop.matches && !mega.contains(e.relatedTarget)) setMega(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (mega.classList.contains('open')) { setMega(false); trigger.focus(); }
      if (nav.classList.contains('open')) setMenu(false);
    }
  });
  document.addEventListener('click', function (e) { if (desktop.matches && !mega.contains(e.target)) setMega(false); });

  // Mobile menu
  function setMenu(open) {
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  toggle.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (a) { setMenu(false); setMega(false); }
  });
  desktop.addEventListener('change', function () { setMenu(false); setMega(false); });

  // Reveal on scroll
  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  // Sign out: invalidate the server session, then return to the login page
  var signout = document.getElementById('signout');
  if (signout) {
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (me) {
      if (me) signout.title = 'Signed in as ' + me.username;
    }).catch(function () {});
    signout.addEventListener('click', function () {
      signout.disabled = true;
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(function () { location.replace('/login'); });
    });
  }
})();
