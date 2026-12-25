/**
 * UI behaviours: header state, scroll-spy, reveal-on-scroll, counters, theme
 * toggle, mobile menu, glass spotlight and the contact form.
 */
import { tt } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReduced = () => motionQuery.matches;

// ------------------------------------------------------------ reveal on scroll
let revealObserver;
let motionBound = false;
export function observeReveals(root = document) {
  const els = root.querySelectorAll('.reveal:not(.in)');
  if (prefersReduced() || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('in'));
    return;
  }
  if (!motionBound) {
    motionBound = true;
    motionQuery.addEventListener('change', (e) => {
      if (e.matches) document.querySelectorAll('.reveal:not(.in)').forEach((el) => el.classList.add('in'));
    });
  }
  revealObserver ||= new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          revealObserver.unobserve(e.target);
        }
      }),
    { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }
  );
  els.forEach((el) => revealObserver.observe(el));
}

// --------------------------------------------------------- header & chamber rail
function initHeaderAndRail() {
  const header = $('.site-header');
  const bar = $('.scroll-progress i');
  const rail = $('.chamber-rail');
  const navLinks = [...document.querySelectorAll('#site-nav a[href^="#"]')];
  const navMap = new Map(navLinks.map((a) => [a.getAttribute('href').slice(1), a]));
  const railLinks = [...document.querySelectorAll('.chamber-rail .chamber-pip')];

  const sectionIds = ['home', 'about', 'research', 'publications', 'projects', 'teaching', 'contact'];
  let offsets = [];
  let activeId = '';

  const measure = () => {
    const scrollTop = window.scrollY;
    offsets = sectionIds
      .map((id) => {
        const el = document.getElementById(id);
        return el ? { id, top: el.getBoundingClientRect().top + scrollTop } : null;
      })
      .filter(Boolean);
  };

  const setActive = (id) => {
    if (!id || id === activeId) return;
    activeId = id;
    navLinks.forEach((a) => a.classList.remove('active'));
    navMap.get(id)?.classList.add('active');
    railLinks.forEach((a) => {
      const isCurrent = a.dataset.chamber === id;
      a.classList.toggle('active', isCurrent);
      if (isCurrent) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  };

  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    header.classList.toggle('scrolled', y > 24);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const progress = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    if (bar) bar.style.setProperty('--p', progress.toFixed(4));
    if (rail) rail.style.setProperty('--rail-p', progress.toFixed(4));

    if (!offsets.length) measure();
    if (offsets.length) {
      let current = offsets[0].id;
      if (y > 32) {
        if (y + window.innerHeight >= document.documentElement.scrollHeight - 24) {
          current = offsets[offsets.length - 1].id;
        } else {
          const probe = y + window.innerHeight * 0.36;
          for (let i = 0; i < offsets.length; i++) {
            if (offsets[i].top <= probe) current = offsets[i].id;
          }
        }
      }
      setActive(current);
    }
  };

  const onScroll = () => !ticking && ((ticking = true), requestAnimationFrame(update));
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { measure(); onScroll(); }, { passive: true });
  window.addEventListener('load', () => { measure(); update(); }, { once: true });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => { measure(); onScroll(); });
    ro.observe(document.body);
  }
  measure();
  update();

  // mobile menu with inert background & focus restore
  const burger = $('.burger');
  const mainEl = $('#main');
  const footerEl = $('.site-footer');
  const setMenu = (open, restoreFocus = false) => {
    const wasOpen = document.body.classList.contains('menu-open');
    document.body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    [mainEl, footerEl, rail].forEach((el) => el && (el.inert = open));
    if (open && !wasOpen) {
      document.querySelector('#site-nav a')?.focus();
    } else if (!open && wasOpen && restoreFocus) {
      burger.focus();
    }
  };
  burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  document.querySelectorAll('#site-nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
      setMenu(false, true);
    }
  });
  window.matchMedia('(min-width: 921px)').addEventListener('change', (e) => e.matches && setMenu(false));
}

// ------------------------------------------------------------------- theme
function initTheme() {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const sync = () => meta && meta.setAttribute('content', root.dataset.theme === 'light' ? '#f4f4f2' : '#040405');
  sync();
  $('#theme-toggle').addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch (e) { /* ignore */ }
    sync();
  });
}

// ---------------------------------------------------------------- counters
function initCounters() {
  const nodes = document.querySelectorAll('[data-count]');
  const run = (el) => {
    const end = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.decimals || '0', 10);
    if (prefersReduced()) return (el.textContent = end.toFixed(dec));
    const t0 = performance.now();
    const dur = 1050;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = (end * eased).toFixed(dec);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) {
        run(e.target);
        io.unobserve(e.target);
      }
    })
  );
  nodes.forEach((n) => io.observe(n));
}

// ------------------------------------------------- pointer stage & spotlight
function initSpotlight() {
  if (window.matchMedia('(pointer: coarse)').matches) return;
  const aura = $('.cursor-aura');
  const interactiveSel = 'a, button, summary, input, textarea, .pcard, .rcard, .contact-link';
  let tx = -200, ty = -200, cx = -200, cy = -200;
  let raf = 0;
  let hoveredCard = null;
  let cardRaf = 0;

  const tick = () => {
    raf = 0;
    if (!aura || prefersReduced()) return;
    cx += (tx - cx) * 0.22;
    cy += (ty - cy) * 0.22;
    aura.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
    if (Math.hypot(tx - cx, ty - cy) > 0.25) raf = requestAnimationFrame(tick);
  };

  document.addEventListener(
    'pointermove',
    (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (aura && !prefersReduced()) {
        if (cx < -100) { cx = tx; cy = ty; }
        aura.classList.add('is-visible');
        document.body.classList.toggle('is-hovering', !!(e.target.closest && e.target.closest(interactiveSel)));
        if (!raf) raf = requestAnimationFrame(tick);
      }
      hoveredCard = e.target.closest && e.target.closest('.glass');
      if (hoveredCard && !cardRaf) {
        cardRaf = requestAnimationFrame(() => {
          cardRaf = 0;
          if (!hoveredCard) return;
          const r = hoveredCard.getBoundingClientRect();
          hoveredCard.style.setProperty('--mx', `${e.clientX - r.left}px`);
          hoveredCard.style.setProperty('--my', `${e.clientY - r.top}px`);
        });
      }
    },
    { passive: true }
  );

  document.documentElement.addEventListener('pointerleave', () => {
    aura && aura.classList.remove('is-visible');
    document.body.classList.remove('is-hovering');
  });
}

// --------------------------------------------------------- magnetic buttons
function initMagnetic() {
  if (window.matchMedia('(pointer: coarse)').matches) return;
  const targets = document.querySelectorAll('.hero-cta .btn, .cv-btn, .form .btn-primary');
  targets.forEach((btn) => {
    let raf = 0;
    const reset = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      btn.classList.remove('is-magnetic');
      btn.style.removeProperty('--mag-x');
      btn.style.removeProperty('--mag-y');
    };
    btn.addEventListener(
      'pointermove',
      (e) => {
        if (prefersReduced()) return reset();
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const r = btn.getBoundingClientRect();
          const dx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 5;
          const dy = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 3.5;
          btn.classList.add('is-magnetic');
          btn.style.setProperty('--mag-x', `${dx.toFixed(2)}px`);
          btn.style.setProperty('--mag-y', `${dy.toFixed(2)}px`);
        });
      },
      { passive: true }
    );
    btn.addEventListener('pointerleave', reset);
    btn.addEventListener('blur', reset);
  });
}

// -------------------------------------------------------------- copy email
function initCopyEmail() {
  const btn = $('#copy-email');
  const feedback = $('#copy-email-status');
  if (!btn || !feedback) return;
  let timer = 0;
  btn.addEventListener('click', async () => {
    const email = btn.dataset.email || 'ahmetcolakofficial@hotmail.com';
    try {
      await navigator.clipboard.writeText(email);
      feedback.textContent = tt('contact.copied', 'Email copied to clipboard!');
    } catch (e) {
      feedback.textContent = email;
    }
    clearTimeout(timer);
    timer = setTimeout(() => (feedback.textContent = ''), 2400);
  });
}

// -------------------------------------------------------------------- form
function initForm(getEndpoint) {
  const form = $('#contact-form');
  const status = $('#form-status');
  const submit = $('#form-submit');
  if (!form || !submit) return;

  const fields = [
    { input: $('#c-name'), err: $('#err-name'), check: (v) => v.trim().length > 0, msg: () => tt('form.errName', 'Please enter your full name.') },
    { input: $('#c-email'), err: $('#err-email'), check: (v) => /^\S+@\S+\.\S+$/.test(v.trim()), msg: () => tt('form.errEmail', 'Please enter a valid email address (e.g. name@domain.com).') },
    { input: $('#c-msg'), err: $('#err-msg'), check: (v) => v.trim().length > 0, msg: () => tt('form.errMsg', 'Please enter a short message.') },
  ];

  const clearFieldError = (f) => {
    f.input?.removeAttribute('aria-invalid');
    if (f.err) f.err.textContent = '';
  };

  fields.forEach((f) => f.input?.addEventListener('input', () => clearFieldError(f)));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    if (data._gotcha) return;

    status.className = 'form-status';
    status.textContent = '';

    let firstBad = null;
    fields.forEach((f) => {
      const val = f.input?.value || '';
      if (!f.check(val)) {
        f.input?.setAttribute('aria-invalid', 'true');
        if (f.err) f.err.textContent = f.msg();
        if (!firstBad) firstBad = f.input;
      } else {
        clearFieldError(f);
      }
    });

    if (firstBad) {
      status.textContent = tt('form.invalid', 'Please review the highlighted fields.');
      status.classList.add('err');
      firstBad.focus();
      return;
    }

    const origLabel = submit.querySelector('span');
    const origText = origLabel ? origLabel.textContent : '';
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    if (origLabel) origLabel.textContent = tt('form.sending', 'Sending…');
    status.textContent = tt('form.sending', 'Sending…');

    try {
      const res = await fetch(getEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: data.name, email: data.email, message: data.message }),
      });
      if (!res.ok) throw new Error(res.status);
      status.textContent = tt('form.ok', "Message sent — I'll get back to you soon.");
      status.classList.add('ok');
      form.reset();
      fields.forEach(clearFieldError);
    } catch (err) {
      status.textContent = tt('form.err', 'Something went wrong. Please email me directly.');
      status.classList.add('err');
    } finally {
      submit.disabled = false;
      submit.removeAttribute('aria-busy');
      if (origLabel) origLabel.textContent = tt('form.send', origText || 'Send message');
    }
  });
}

export function initUI({ getEndpoint }) {
  initHeaderAndRail();
  initTheme();
  initCounters();
  initSpotlight();
  initMagnetic();
  initCopyEmail();
  initForm(getEndpoint);
  observeReveals();
}
