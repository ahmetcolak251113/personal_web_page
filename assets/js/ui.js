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
  const railMap = new Map(railLinks.map((a) => [a.dataset.chamber, a]));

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

  // mobile menu
  const burger = $('.burger');
  const setMenu = (open) => {
    document.body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
  };
  burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  document.querySelectorAll('#site-nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
  window.matchMedia('(min-width: 921px)').addEventListener('change', (e) => e.matches && setMenu(false));
  void railMap;
}

// ------------------------------------------------------------------- theme
function initTheme() {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const sync = () => meta && meta.setAttribute('content', root.dataset.theme === 'light' ? '#f6f6f7' : '#000000');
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

// --------------------------------------------------------------- spotlight
function initSpotlight() {
  if (window.matchMedia('(pointer: coarse)').matches) return;
  let raf = 0;
  document.addEventListener(
    'pointermove',
    (e) => {
      const card = e.target.closest && e.target.closest('.glass');
      if (!card || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    },
    { passive: true }
  );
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

// -------------------------------------------------------------------- form
function initForm(getEndpoint) {
  const form = $('#contact-form');
  const status = $('#form-status');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    status.className = 'form-status';
    if (!data.name?.trim() || !/^\S+@\S+\.\S+$/.test(data.email || '') || !data.message?.trim()) {
      status.textContent = tt('form.invalid', 'Please fill in all fields with a valid email.');
      status.classList.add('err');
      return;
    }
    if (data._gotcha) return; // honeypot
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
    } catch (err) {
      status.textContent = tt('form.err', 'Something went wrong. Please email me directly.');
      status.classList.add('err');
    }
  });
}

export function initUI({ getEndpoint }) {
  initHeaderAndRail();
  initTheme();
  initCounters();
  initSpotlight();
  initMagnetic();
  initForm(getEndpoint);
  observeReveals();
}
