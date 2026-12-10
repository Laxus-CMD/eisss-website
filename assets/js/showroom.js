(function () {
  'use strict';
  var DATA_URL = 'assets/data/showroom.json';
  var $ = function (id) { return document.getElementById(id); };
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var TBC = '<em class="sr-tbc">To be supplied</em>';
  var data = null, state = { q: '', cat: 'all' };

  /* ---------- header (mirrors the main site's behaviour) ---------- */
  var toggle = document.querySelector('.menu-toggle'), nav = $('nav');
  toggle.addEventListener('click', function () {
    var open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    nav.classList.toggle('open', open);
  });
  var acct = document.querySelector('.account'), acctBtn = document.querySelector('.account-trigger');
  acctBtn.addEventListener('click', function () {
    var open = acctBtn.getAttribute('aria-expanded') !== 'true';
    acctBtn.setAttribute('aria-expanded', String(open)); acct.classList.toggle('open', open);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && acct.classList.contains('open')) { acctBtn.setAttribute('aria-expanded', 'false'); acct.classList.remove('open'); acctBtn.focus(); }
  });
  var header = document.querySelector('.site-header');
  function onScroll() { header.classList.toggle('scrolled', window.scrollY > 40); }
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
  $('signout').addEventListener('click', function () {
    var btn = this, fb = document.querySelector('.account-feedback');
    btn.disabled = true; fb.textContent = '';
    fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).then(function (r) {
      if (!r.ok && r.status !== 401) throw 0; location.replace('/login');
    }).catch(function () { btn.disabled = false; fb.textContent = 'Unable to sign out. Try again.'; });
  });

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function catName(id) { var c = data.categories.find(function (x) { return x.id === id; }); return c ? c.name : ''; }
  function img(src, alt, cls) {
    return '<img class="' + (cls || '') + '" src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async" width="800" height="600">';
  }
  function transition(fn) {
    if (document.startViewTransition && !reduce.matches) { var t = document.startViewTransition(fn); [t.ready, t.finished, t.updateCallbackDone].forEach(function (x) { x.catch(function () {}); }); } else fn();
  }
  // Image states: fade in on load; on failure keep the striped placeholder (never a broken icon)
  function wireImages(root) {
    root.querySelectorAll('img.ph').forEach(function (im) {
      if (im.complete && im.naturalWidth) { im.classList.add('is-loaded'); return; }
      im.addEventListener('load', function () { im.classList.add('is-loaded'); }, { once: true });
      im.addEventListener('error', function () { im.remove(); }, { once: true });
    });
  }

  /* ---------- load with retry ---------- */
  var grid = $('sr-grid'), statusEl = $('sr-status'), slowTimer;
  function skeleton() {
    grid.setAttribute('aria-busy', 'true'); grid.hidden = false;
    grid.innerHTML = '<li><div class="sr-skel"></div></li><li><div class="sr-skel"></div></li><li><div class="sr-skel"></div></li>';
    $('sr-error').hidden = true;
  }
  function load() {
    skeleton();
    statusEl.textContent = 'Loading the collection…';
    clearTimeout(slowTimer);
    slowTimer = setTimeout(function () { statusEl.textContent = 'This is taking longer than usual. Still trying…'; }, 5000);
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 15000);
    return fetch(DATA_URL, { credentials: 'same-origin', signal: ctl.signal })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        if (!d || !Array.isArray(d.products) || !Array.isArray(d.categories)) throw new Error('Bad data');
        data = d; clearTimeout(slowTimer); clearTimeout(t); statusEl.textContent = '';
        init();
      })
      .catch(function (err) {
        clearTimeout(slowTimer); clearTimeout(t); statusEl.textContent = '';
        grid.hidden = true; grid.setAttribute('aria-busy', 'false');
        $('sr-error-msg').textContent = err && err.name === 'AbortError' ? 'The collection took too long to load.' : 'The collection could not be loaded.';
        $('sr-error').hidden = false;
        $('sr-cats').innerHTML = '';
      });
  }
  $('sr-retry').addEventListener('click', load);

  /* ---------- render ---------- */
  function init() {
    renderCats(); renderChips(); renderSpot(); renderSelect(); renderGrid(); route(true);
  }
  function renderCats() {
    $('sr-cats').innerHTML = data.categories.map(function (c, i) {
      var n = data.products.filter(function (p) { return p.category === c.id; }).length;
      return '<li><a class="sr-cat" href="#collection" data-cat="' + esc(c.id) + '">' +
        img(c.image, '', 'ph is-loaded').replace('loading="lazy"', 'loading="lazy"') +
        '<span class="sr-cat-idx">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span><h3 class="sr-cat-name">' + esc(c.name) + '</h3><p class="sr-cat-desc">' + esc(c.desc) + '</p></span>' +
        '<span class="sr-cat-foot"><span class="sr-cat-n">' + n + (n === 1 ? ' line' : ' lines') + '</span><span class="sr-cat-arrow" aria-hidden="true">&#8599;</span></span></a></li>';
    }).join('');
    $('sr-cats').querySelectorAll('img').forEach(function (im) { im.addEventListener('error', function () { im.remove(); }, { once: true }); });
  }
  $('sr-cats').addEventListener('click', function (e) {
    var a = e.target.closest('[data-cat]'); if (!a) return;
    e.preventDefault(); setCat(a.dataset.cat); scrollToEl($('collection'));
  });
  function renderChips() {
    var all = [{ id: 'all', name: 'All' }].concat(data.categories);
    $('sr-chips').innerHTML = all.map(function (c) {
      return '<button type="button" class="sr-chip" data-cat="' + esc(c.id) + '" aria-pressed="' + (c.id === state.cat) + '">' + esc(c.name) + '</button>';
    }).join('');
  }
  $('sr-chips').addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (b) setCat(b.dataset.cat); });
  function setCat(id) {
    state.cat = id;
    $('sr-chips').querySelectorAll('.sr-chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.cat === id)); });
    applyFilter();
  }
  function renderGrid() {
    grid.hidden = false; grid.setAttribute('aria-busy', 'false');
    grid.innerHTML = data.products.map(function (p) {
      return '<li data-id="' + esc(p.id) + '" class="' + (p.featured ? 'is-featured' : '') + '" style="view-transition-name:sr-' + esc(p.id) + '">' +
        '<a class="sr-ex" href="#/' + esc(p.id) + '">' +
        '<span class="sr-ex-img">' + img(p.image, 'Placeholder photograph for ' + p.name, 'ph') +
        '<span class="sr-ex-logo">' + img(p.logo, p.manufacturer + ' logo', 'lg').replace('800', '120').replace('600', '60') + '</span>' +
        '<span class="sr-ex-flag">Placeholder image</span>' + '</span>' +
        '<span class="sr-ex-body"><span class="sr-ex-cat">' + esc(catName(p.category)) + '</span>' +
        '<h3 class="sr-ex-name">' + esc(p.name) + '</h3>' +
        '<span class="sr-ex-mfr">' + esc(p.manufacturer) + '</span>' +
        '<span class="sr-ex-desc">' + (p.descriptor ? esc(p.descriptor) : 'Product details to be supplied') + '</span>' +
        '<span class="sr-ex-arrow" aria-hidden="true">&#8599;</span></span></a></li>';
    }).join('');
    wireImages(grid); applyFilter(true);
  }
  function matches(p) {
    var q = state.q.trim().toLowerCase();
    return (state.cat === 'all' || p.category === state.cat) &&
      (!q || (p.name + ' ' + p.manufacturer + ' ' + (p.descriptor || '') + ' ' + catName(p.category)).toLowerCase().indexOf(q) !== -1);
  }
  // Pack rows: featured = 8 cols, others 4; the last row's items stretch to close the gap
  function layoutSpans() {
    var vis = Array.prototype.filter.call(grid.children, function (li) { return !li.hidden; }), row = [], used = 0;
    function flush() { if (row.length && used < 12) { var l = row[row.length - 1]; var w = parseInt(l.style.getPropertyValue('--span'), 10) + 12 - used; l.style.setProperty('--span', w); l.dataset.span = w; } row = []; used = 0; }
    vis.forEach(function (li) {
      var s = li.classList.contains('is-featured') ? 8 : 4;
      if (used + s > 12) flush();
      li.style.setProperty('--span', s); li.dataset.span = s; row.push(li); used += s; if (used === 12) flush();
    });
    flush();
  }
  function applyFilter(instant) {
    var run = function () {
      var n = 0;
      data.products.forEach(function (p) {
        var li = grid.querySelector('[data-id="' + p.id + '"]'), ok = matches(p);
        li.hidden = !ok; if (ok) n++;
      });
      layoutSpans();
      $('sr-count').textContent = n;
      $('sr-count-label').textContent = n === 1 ? 'product line' : 'product lines';
      $('sr-empty').hidden = n !== 0;
      statusEl.textContent = n === 0 ? 'No product lines match.' : n + (n === 1 ? ' product line shown.' : ' product lines shown.');
    };
    if (instant === true) run(); else transition(run);
  }
  $('sr-q').addEventListener('input', function () { state.q = this.value; applyFilter(); });
  $('sr-reset').addEventListener('click', function () { $('sr-q').value = ''; state.q = ''; setCat('all'); $('sr-q').focus(); });

  function specTable(p, caption) {
    var rows = [['Manufacturer', esc(p.manufacturer)], ['Classification', esc(catName(p.category)) + ' (provisional)'],
      ['Model range', TBC], ['Operating range', TBC], ['Standards & certifications', TBC]];
    return '<table class="sr-specs"><caption>' + caption + '</caption><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  function renderSpot() {
    var p = data.products.find(function (x) { return x.featured; }) || data.products[0];
    $('spotlight').innerHTML = '<div class="sr-spot-grid">' +
      '<h2 class="sr-spot-name" id="sr-spot-h"><span class="sr-visually">Technology spotlight: </span>' + esc(p.name) + '</h2>' +
      '<div class="sr-spot-info"><p class="sr-kicker">05 / Technology spotlight</p>' +
      '<p>' + (p.descriptor ? esc(p.descriptor) + '. ' : '') + 'Supplied through EISSS with local engineering support. A full technical overview will appear here once supplied.</p>' +
      '<a class="sr-btn" href="#/' + esc(p.id) + '">Explore ' + esc(p.name) + '</a></div>' +
      '<div class="sr-spot-img">' + img(p.image, 'Placeholder photograph for ' + p.name, 'ph') + '</div>' +
      '<div class="sr-spot-specs">' + specTable(p, 'Specifications &mdash; placeholders until verified data is supplied') + '</div></div>';
    wireImages($('spotlight'));
  }
  function renderSelect() {
    $('sr-product').innerHTML = '<option value="">General enquiry</option>' + data.products.map(function (p) { return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>'; }).join('');
  }

  /* ---------- detail view & routing ---------- */
  var detail = $('sr-detail'), home = $('sr-home');
  function renderDetail(p) {
    var rel = data.products.filter(function (x) { return x.category === p.category && x.id !== p.id; });
    if (!rel.length) rel = data.products.filter(function (x) { return x.id !== p.id; }).slice(0, 3);
    detail.innerHTML = '<div class="wrap"><div class="sr-d-hero">' +
      '<a class="sr-d-back" href="#collection">&larr; Back to the collection</a>' +
      '<div class="sr-d-title"><h1>' + esc(p.name) + '</h1><p>' + esc(p.manufacturer) + ' &middot; ' + esc(catName(p.category)) + '</p></div>' +
      '<div class="sr-d-img" style="view-transition-name:sr-' + esc(p.id) + '">' + img(p.image, 'Placeholder photograph for ' + p.name, 'ph') + '</div></div>' +
      '<div class="sr-d-body">' +
      sec('01', 'Engineering overview', '<p>' + (p.descriptor ? esc(p.descriptor) + '.' : TBC) + '</p><p>Detailed overview to be supplied by EISSS.</p>') +
      sec('02', 'Problem addressed', '<p>' + TBC + '</p>') +
      sec('03', 'Key capabilities', '<p>' + TBC + '</p>') +
      sec('04', 'Technical specifications', specTable(p, 'Placeholders until verified data is supplied')) +
      sec('05', 'Industrial applications', '<p>' + TBC + '</p>') +
      sec('06', 'Datasheets & resources', '<p>No datasheets have been linked yet.</p>' + (p.url ? '<p><a class="sr-link" style="color:inherit" href="' + esc(p.url) + '" target="_blank" rel="noopener">Manufacturer website <span aria-hidden="true">&rarr;</span></a></p>' : '')) +
      sec('07', 'Related technologies', '<div class="sr-related">' + rel.map(function (r) { return '<a href="#/' + esc(r.id) + '">' + esc(r.name) + '</a>'; }).join('') + '</div>') +
      sec('08', 'Enquire', '<p>Ask EISSS about ' + esc(p.name) + '.</p><button type="button" class="sr-btn sr-btn-solid" data-inquire="' + esc(p.name) + '">Request information</button>') +
      '</div></div>';
    wireImages(detail);
  }
  function sec(n, h, body) { return '<section class="sr-d-sec" aria-label="' + h.replace(/&/g, '&amp;') + '"><h2>' + n + ' / ' + h.replace(/&/g, '&amp;') + '</h2><div>' + body + '</div></section>'; }
  detail.addEventListener('click', function (e) {
    var b = e.target.closest('[data-inquire]'); if (!b) return;
    $('sr-product').value = b.dataset.inquire; scrollToEl($('consult')); setTimeout(function () { $('sr-form').querySelector('input').focus({ preventScroll: true }); }, 400);
  });
  function scrollToEl(el) { el.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' }); }
  var lastId = null;
  function route(first) {
    if (!data) return;
    var m = location.hash.match(/^#\/([a-z0-9-]+)$/), p = m && data.products.find(function (x) { return x.id === m[1]; });
    var show = function () {
      if (p) {
        renderDetail(p); home.hidden = true; detail.hidden = false;
        document.title = p.name + ' | EISSS Showroom'; window.scrollTo(0, 0);
      } else {
        detail.hidden = true; home.hidden = false; document.title = 'Showroom | EISSS Technology Portfolio';
        var t = location.hash.length > 1 && !/^#\//.test(location.hash) && document.getElementById(location.hash.slice(1));
        if (t) t.scrollIntoView(); else if (lastId && !first) { var li = grid.querySelector('[data-id="' + lastId + '"] a'); if (li) li.focus({ preventScroll: false }); }
      }
      lastId = p ? p.id : lastId;
    };
    if (first) show(); else transition(show);
    document.querySelectorAll('.nav-list a').forEach(function (a) { /* current page marker stays on Showroom */ });
  }
  window.addEventListener('hashchange', function () { route(false); });

  /* ---------- inquiry (mailto draft, same mechanism as the main site) ---------- */
  var form = $('sr-form'), intent = 'Discuss requirements';
  form.addEventListener('click', function (e) { var b = e.target.closest('button[type=submit]'); if (b) intent = b.dataset.intent; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var d = new FormData(form), lines = ['Name', 'Company', 'Email', 'Phone', 'Product', 'Application', 'Requirements']
      .filter(function (k) { return d.get(k); }).map(function (k) { return k + ': ' + d.get(k); });
    var subject = 'Showroom enquiry: ' + intent + (d.get('Product') ? ' — ' + d.get('Product') : '');
    location.href = form.getAttribute('action') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\r\n'));
  });

  load();
})();
