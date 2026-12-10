(function () {
  document.documentElement.classList.add('js');

  var header = document.querySelector('.site-header');
  var headerInner = header.querySelector('.header-inner');
  var nav = document.getElementById('nav');
  var list = nav.querySelector('.nav-list');
  var toggle = document.querySelector('.menu-toggle');
  var productsTrigger = document.querySelector('.nav-trigger');
  var accountTrigger = document.querySelector('.account-trigger');
  var desktop = window.matchMedia('(min-width: 981px)');
  var controls = Array.from(list.querySelectorAll(':scope > li > a, :scope > li > button'));
  var hovered = null;
  var frame = 0;

  function isOpen(button) {
    return button.getAttribute('aria-expanded') === 'true';
  }

  function setOpen(button, open) {
    var panel = document.getElementById(button.getAttribute('aria-controls'));
    (button === toggle ? panel : button.parentElement).classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (button === toggle) button.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    panel.inert = !open && (button !== toggle || !desktop.matches);
  }

  function updateIndicator() {
    if (!desktop.matches) return;
    var focused = controls.find(function (control) { return control === document.activeElement; });
    var active = hovered || focused || list.querySelector('[aria-current]') ||
      (isOpen(productsTrigger) ? productsTrigger : null);
    if (!active) { list.style.setProperty('--nav-width', '0'); return; }
    var bounds = active.getBoundingClientRect();
    list.style.setProperty('--nav-x', (bounds.left - headerInner.getBoundingClientRect().left) + 'px');
    list.style.setProperty('--nav-width', String(bounds.width));
  }

  function updateLocation() {
    var hash = location.hash;
    controls.forEach(function (control) {
      var matches = control === productsTrigger ? hash === '#products' || hash.startsWith('#product-') : control.hash === hash;
      if (matches) control.setAttribute('aria-current', hash ? 'location' : 'page');
      else control.removeAttribute('aria-current');
    });
    updateIndicator();
  }

  function closeSubmenus() {
    setOpen(productsTrigger, false);
    setOpen(accountTrigger, false);
  }

  function closeMobile() {
    closeSubmenus();
    setOpen(toggle, false);
  }

  function onScroll() {
    var threshold = header.classList.contains('scrolled') ? 32 : 56;
    header.classList.toggle('scrolled', window.scrollY > threshold);
  }
  onScroll();
  window.addEventListener('scroll', function () {
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      onScroll();
    });
  }, { passive: true });

  closeMobile();
  toggle.addEventListener('click', function () {
    if (isOpen(toggle)) closeMobile();
    else setOpen(toggle, true);
  });
  [productsTrigger, accountTrigger].forEach(function (button) {
    button.addEventListener('click', function () {
      var open = !isOpen(button);
      closeSubmenus();
      setOpen(button, open);
      updateIndicator();
    });
  });
  controls.forEach(function (control) {
    control.addEventListener('pointerenter', function (event) {
      if (event.pointerType !== 'mouse') return;
      hovered = control;
      updateIndicator();
    });
  });
  list.addEventListener('pointerleave', function () { hovered = null; updateIndicator(); });
  header.addEventListener('focusin', updateIndicator);
  header.addEventListener('focusout', function () {
    requestAnimationFrame(function () {
      [productsTrigger, accountTrigger].forEach(function (button) {
        if (!button.parentElement.contains(document.activeElement)) setOpen(button, false);
      });
      if (!header.contains(document.activeElement) && isOpen(toggle)) closeMobile();
      updateIndicator();
    });
  });
  document.addEventListener('click', function (event) {
    if (!header.contains(event.target)) closeMobile();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var open = [accountTrigger, productsTrigger, toggle].find(isOpen);
    if (!open) return;
    event.preventDefault();
    if (open === toggle) closeMobile();
    else setOpen(open, false);
    open.focus();
  });
  nav.addEventListener('click', function (event) {
    var link = event.target.closest('a');
    if (!link) return;
    var returnFocus = isOpen(toggle) ? toggle :
      (productsTrigger.parentElement.contains(link) ? productsTrigger : null);
    closeMobile();
    if (!returnFocus) return;
    var target = link.hash && link.pathname === location.pathname && document.getElementById(link.hash.slice(1));
    if (target) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    } else {
      returnFocus.focus();
    }
  });
  desktop.addEventListener('change', function () {
    var hadNavFocus = nav.contains(document.activeElement);
    closeMobile();
    hovered = null;
    if (!desktop.matches && hadNavFocus) toggle.focus();
    updateIndicator();
  });
  window.addEventListener('hashchange', updateLocation);
  window.addEventListener('resize', updateIndicator, { passive: true });
  if (document.fonts) document.fonts.ready.then(updateIndicator);
  updateLocation();

  var search = document.querySelector('.product-search');
  var query = document.getElementById('product-query');
  var products = Array.from(document.querySelectorAll('#product-list > li'));
  var resultStatus = search.querySelector('[role="status"]');
  search.hidden = false;
  function filterProducts() {
    var terms = query.value.trim().toLowerCase().split(/\s+/);
    var count = 0;
    products.forEach(function (product) {
      var title = product.querySelector('.pl-name').textContent.toLowerCase();
      var visible = terms.every(function (term) { return title.includes(term); });
      var changed = product.hidden === visible;
      product.hidden = !visible;
      if (changed) product.classList.toggle('motion-enter', visible);
      if (visible) count += 1;
    });
    resultStatus.textContent = count === 0 ? 'No matching product lines. Try another term.' :
      count + (count === 1 ? ' product line' : ' product lines');
  }
  query.addEventListener('input', filterProducts);
  filterProducts();

  // Product portfolio popup (placeholder content)
  var PORTFOLIO = {
    'airflow-sciences': { name: 'Airflow Sciences', summary: 'Flow modelling and diagnostic services for power and industrial plants.', items: [['Flow modelling', 'Placeholder description of the offering.'], ['Field testing', 'Placeholder description of the offering.'], ['Performance studies', 'Placeholder description of the offering.']] },
    'bionetics': { name: 'Bionetics', summary: 'Flow measurement instruments and district metered area solutions.', items: [['Flow measurement instruments', 'Placeholder description of the offering.'], ['DMA solutions', 'Placeholder description of the offering.'], ['Accessories & support', 'Placeholder description of the offering.']] },
    'curtiss-wright': { name: 'Curtiss-Wright', summary: 'Engineered products and services for power generation.', items: [['Product line 01', 'Placeholder description of the offering.'], ['Product line 02', 'Placeholder description of the offering.'], ['Product line 03', 'Placeholder description of the offering.']] },
    'ecom': { name: 'ecom', summary: 'Portable analysis instruments for emissions and combustion.', items: [['Portable analyzers', 'Placeholder description of the offering.'], ['Accessories', 'Placeholder description of the offering.'], ['Service & calibration', 'Placeholder description of the offering.']] },
    'emerson': { name: 'Emerson', summary: 'Automation technology and software for process and power plants.', items: [['Control systems', 'Placeholder description of the offering.'], ['Measurement & instrumentation', 'Placeholder description of the offering.'], ['Valves & actuation', 'Placeholder description of the offering.']] },
    'mistras': { name: 'Mistras', summary: 'Asset protection and non-destructive testing solutions.', items: [['Inspection services', 'Placeholder description of the offering.'], ['Monitoring systems', 'Placeholder description of the offering.'], ['Engineering analysis', 'Placeholder description of the offering.']] }
  };
  var dialog = document.getElementById('product-dialog');
  if (dialog && typeof dialog.showModal === 'function') {
    var grid = document.getElementById('pd-grid');
    var opener = null;
    function openPortfolio(button) {
      var data = PORTFOLIO[button.dataset.product];
      if (!data) return;
      var row = button.closest('li');
      var logo = document.getElementById('pd-logo');
      var visit = document.getElementById('pd-visit');
      var external = row.querySelector('.pl-link[target]');
      logo.src = row.querySelector('img').src;
      logo.alt = data.name + ' logo';
      document.getElementById('pd-title').textContent = data.name;
      document.getElementById('pd-summary').textContent = data.summary;
      grid.textContent = '';
      data.items.forEach(function (item) {
        var li = document.createElement('li');
        li.innerHTML = '<div class="pd-thumb" aria-hidden="true">Image</div><h3></h3><p></p>';
        li.querySelector('h3').textContent = item[0];
        li.querySelector('p').textContent = item[1];
        grid.appendChild(li);
      });
      visit.hidden = !external;
      if (external) visit.href = external.href;
      opener = button;
      dialog.showModal();
    }
    document.getElementById('product-list').addEventListener('click', function (event) {
      var button = event.target.closest('.pl-view');
      if (button) openPortfolio(button);
    });
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog || event.target.closest('.pd-close')) dialog.close();
      else if (event.target.closest('#pd-inquire')) dialog.close();
    });
    dialog.addEventListener('close', function () {
      if (opener) opener.focus();
    });
  }

  // Reveal on scroll
  var items = document.querySelectorAll('.svc');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.2 });
    items.forEach(function (el) { io.observe(el); });
    var hero = document.querySelector('.hero');
    var photoObserver = new IntersectionObserver(function (entries) {
      hero.classList.toggle('hero-photo-paused', !entries[0].isIntersecting);
    });
    photoObserver.observe(hero);
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  var contact = document.querySelector('.contact-form');
  contact.addEventListener('submit', function (event) {
    event.preventDefault();
    var data = new FormData(contact);
    var body = ['First name', 'Last name', 'Email', 'Mobile']
      .filter(function (field) { return data.get(field); })
      .map(function (field) { return field + ': ' + data.get(field); })
      .concat('', data.get('Message')).join('\r\n');
    location.href = contact.getAttribute('action') + '?subject=' +
      encodeURIComponent(data.get('Subject')) + '&body=' + encodeURIComponent(body);
  });

  // Sign out: invalidate the server session, then return to the login page
  var signout = document.getElementById('signout');
  if (signout) {
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (me) {
      if (me) signout.title = 'Signed in as ' + me.username;
    }).catch(function () {});
    signout.addEventListener('click', function () {
      var feedback = document.querySelector('.account-feedback');
      signout.disabled = true;
      signout.textContent = 'Signing out…';
      feedback.textContent = '';
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).then(function (response) {
        if (!response.ok && response.status !== 401) throw new Error('Sign-out failed');
        location.replace('/login');
      }).catch(function () {
        signout.disabled = false;
        signout.textContent = 'Sign out';
        feedback.textContent = 'Unable to sign out. Try again.';
      });
    });
  }
})();
