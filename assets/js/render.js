/**
 * Data-driven sections. Everything is rendered from /content/*.json so that
 * updating the site never requires touching HTML:
 *   publications.json · research.json · projects.json · profile.json ·
 *   teaching.json · certificates.json · site.json
 */
import { pick, tt, getLang } from './i18n.js';
import { iconElement } from './icons.js';

const $ = (sel, root = document) => root.querySelector(sel);

/** hyperscript-style element factory */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  children.flat().forEach((c) => {
    if (c == null || c === false) return;
    el.append(c.nodeType ? c : document.createTextNode(c));
  });
  return el;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.appendChild(use);
  return svg;
}

const ext = (href) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noopener' } : {});
const reveal = (i = 0) => ({ class: 'reveal', style: `--i:${i % 6}` });

// ----------------------------------------------------------------- loading
export async function loadContent() {
  const names = ['site', 'profile', 'research', 'publications', 'projects', 'teaching', 'certificates'];
  const out = {};
  await Promise.all(
    names.map(async (n) => {
      try {
        const res = await fetch(`content/${n}.json`);
        out[n] = await res.json();
      } catch (err) {
        console.warn(`[content] failed to load ${n}.json`, err);
        out[n] = n === 'site' || n === 'profile' || n === 'teaching' ? {} : [];
      }
    })
  );
  return out;
}

// ------------------------------------------------------------------ socials
const SOCIAL_DEFS = [
  { key: 'scholar', icon: 'scholar', label: 'Google Scholar' },
  { key: 'orcid', icon: 'orcid', label: 'ORCID' },
  { key: 'x', icon: 'x', label: 'X / Twitter' },
];

/** Adds optional profiles (Scholar, ORCID, X) wherever they are configured. */
export function renderSocials(site) {
  document.querySelectorAll('[data-dyn-social]').forEach((n) => n.remove());
  const active = SOCIAL_DEFS.filter((d) => site[d.key]);
  document.querySelectorAll('[data-socials]').forEach((box) => {
    const variant = box.dataset.socials;
    active.forEach((d) => {
      const url = site[d.key];
      const common = { href: url, 'data-dyn-social': '', ...ext(url), rel: 'me noopener' };
      if (variant === 'header') {
        box.append(h('a', { ...common, 'aria-label': d.label, title: d.label }, icon(d.icon)));
      } else if (variant === 'hero') {
        box.append(h('a', { ...common, class: 'social', 'aria-label': d.label }, icon(d.icon), h('span', { text: d.label })));
      } else if (variant === 'contact') {
        box.append(
          h(
            'a',
            { ...common, class: 'contact-link glass' },
            icon(d.icon),
            h('span', {}, h('b', { text: d.label }), h('small', { text: url.replace(/^https?:\/\/(www\.)?/, '') }))
          )
        );
      }
    });
  });
}

export function renderSiteMeta(site) {
  if (site.cv) document.querySelectorAll('[data-cv]').forEach((a) => a.setAttribute('href', encodeURI(site.cv)));
  const t = $('#last-updated');
  if (t && site.lastUpdated) {
    t.setAttribute('datetime', site.lastUpdated);
    const d = new Date(site.lastUpdated + 'T12:00:00');
    t.textContent = isNaN(d)
      ? site.lastUpdated
      : new Intl.DateTimeFormat(getLang() === 'tr' ? 'tr-TR' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
  }
  const y = $('#year');
  if (y) y.textContent = new Date().getFullYear();
}

// ------------------------------------------------------------------ profile
export function renderProfile(profile) {
  const interests = $('#interests');
  if (interests) interests.replaceChildren(...(profile.interests || []).map((i) => h('li', { class: 'chip', text: pick(i) })));

  const timeline = (items) =>
    (items || []).map((e) =>
      h(
        'li',
        {},
        h('span', { class: 'period', text: pick(e.period) }),
        h('h4', { text: pick(e.title) }),
        e.place && h('p', { class: 'place', text: pick(e.place) }),
        e.detail && h('p', { class: 'detail', text: pick(e.detail) })
      )
    );
  $('#education')?.replaceChildren(...timeline(profile.education));
  $('#experience')?.replaceChildren(...timeline(profile.experience));

  $('#skills')?.replaceChildren(
    ...(profile.skills || []).map((g) =>
      h(
        'div',
        { class: 'skill-group' },
        h('h4', { text: pick(g.group) }),
        h('div', { class: 'chips' }, g.items.map((s) => h('span', { class: 'tag', text: pick(s) })))
      )
    )
  );
}

export function renderCertificates(certs) {
  const grid = $('#certs-grid');
  if (!grid) return;
  grid.replaceChildren(
    ...certs.map((c) =>
      h(
        'article',
        { class: 'cert' },
        h('span', { class: 'issuer', text: c.issuer }),
        h('h4', { text: pick(c.title) }),
        c.detail && h('p', { text: pick(c.detail) }),
        pick(c.date) && h('span', { class: 'date', text: pick(c.date) })
      )
    )
  );
  const count = $('#certs-count');
  if (count) count.textContent = `${certs.length} ${tt('about.certsCount', 'items')}`;
}

// ----------------------------------------------------------------- research
export function renderResearch(items) {
  const grid = $('#research-grid');
  if (!grid) return;
  grid.replaceChildren(
    ...items.map((r, i) => {
      const icn = iconElement(r.icon || 'knot', 'rcard-icon');
      return h(
        'article',
        { ...reveal(i), class: 'rcard glass reveal', 'data-accent': r.accent || 'cyan' },
        h('div', { class: 'rcard-head' }, h('span', { class: 'status', text: pick(r.status) }), icn),
        h('h4', { text: pick(r.title) }),
        h('p', { text: pick(r.summary) }),
        r.links?.length &&
          h(
            'div',
            { class: 'links' },
            r.links.map((l) => h('a', { class: 'link-btn', href: l.href, ...ext(l.href) }, icon('file'), pick(l.label)))
          ),
        h('div', { class: 'tags' }, (r.tags || []).map((t) => h('span', { class: 'tag', text: t })))
      );
    })
  );
}

// ------------------------------------------------------------- publications
const TYPE_ORDER = ['journal', 'conference', 'preprint', 'thesis', 'report'];
const TYPE_LABEL = {
  all: ['All', 'Tümü'],
  journal: ['Journal', 'Dergi'],
  conference: ['Conference', 'Konferans'],
  preprint: ['Preprint', 'Ön baskı'],
  thesis: ['Thesis', 'Tez'],
  report: ['Report', 'Rapor'],
};
const typeLabel = (t) => (TYPE_LABEL[t] || [t, t])[getLang() === 'tr' ? 1 : 0];

const initParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
export const pubState = {
  type: initParams.get('type') || 'all',
  query: initParams.get('q') || '',
};

function bibtex(p) {
  const authors = p.authors.map((a) => {
    const parts = a.trim().split(/\s+/);
    return parts.length > 1 ? `${parts.pop()}, ${parts.join(' ')}` : a;
  });
  const slug = (p.title.en || '').split(/\W+/).find((w) => w.length > 3) || 'work';
  const key = `${(p.authors[0] || 'anon').split(/\s+/).pop().toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${p.year}${slug.toLowerCase()}`;
  const type = { thesis: 'mastersthesis', report: 'techreport', journal: 'article', conference: 'inproceedings' }[p.type] || 'misc';
  const venue = p.venue?.en || '';
  const fields = [
    ['author', authors.join(' and ')],
    ['title', `{${p.title.en}}`],
    ['year', p.year],
  ];
  if (type === 'mastersthesis') fields.push(['school', venue.split('·').pop().trim()]);
  else if (type === 'techreport') fields.push(['institution', venue.split('·').pop().trim()], ['note', venue]);
  else if (type === 'article') fields.push(['journal', venue]);
  else if (type === 'inproceedings') fields.push(['booktitle', venue]);
  else fields.push(['howpublished', venue]);
  if (p.links?.doi) fields.push(['doi', p.links.doi]);
  if (p.links?.arxiv) fields.push(['eprint', p.links.arxiv], ['archivePrefix', 'arXiv']);
  if (p.links?.pdf) fields.push(['url', `https://ahmetcolak.xyz/${p.links.pdf}`]);
  return `@${type}{${key},\n` + fields.map(([k, v]) => `  ${k} = {${v}}`).join(',\n') + '\n}';
}

export function renderPublications(pubs) {
  const list = $('#pub-list');
  const filters = $('#pub-filters');
  if (!list || !filters) return;
  const sorted = [...pubs].sort((a, b) => b.year - a.year);
  const types = TYPE_ORDER.filter((t) => sorted.some((p) => p.type === t));
  if (!types.includes(pubState.type) && pubState.type !== 'all') pubState.type = 'all';

  // filter chips
  filters.replaceChildren(
    ...['all', ...types].map((t) => {
      const n = t === 'all' ? sorted.length : sorted.filter((p) => p.type === t).length;
      return h(
        'button',
        { class: 'filter', type: 'button', 'data-type': t, 'aria-pressed': String(pubState.type === t) },
        typeLabel(t),
        h('small', { text: n })
      );
    })
  );

  // list
  list.replaceChildren(
    ...sorted.map((p, i) => {
      const links = [];
      if (p.links?.pdf) links.push(h('a', { href: p.links.pdf, ...ext(p.links.pdf) }, icon('file'), 'PDF'));
      if (p.links?.doi) links.push(h('a', { href: `https://doi.org/${p.links.doi}`, ...ext('https:') }, icon('arrow'), 'DOI'));
      if (p.links?.arxiv) links.push(h('a', { href: `https://arxiv.org/abs/${p.links.arxiv}`, ...ext('https:') }, icon('arrow'), 'arXiv'));
      if (p.links?.code) links.push(h('a', { href: p.links.code, ...ext(p.links.code) }, icon('code'), tt('pubs.code', 'Code')));
      if (p.links?.url) links.push(h('a', { href: p.links.url, ...ext(p.links.url) }, icon('arrow'), tt('pubs.link', 'Link')));
      const copy = h('button', { type: 'button', 'data-bib': p.id }, icon('copy'), 'BibTeX');
      links.push(copy);

      const authors = h('p', { class: 'authors' });
      p.authors.forEach((a, k) => {
        if (k) authors.append('; ');
        authors.append(/çolak/i.test(a) ? h('strong', { text: a }) : a);
      });

      return h(
        'li',
        {
          class: 'pub-item reveal',
          style: `--i:${i % 6}`,
          'data-type': p.type,
          'data-search': [p.title.en, p.title.tr, ...(p.keywords || []), p.venue?.en, p.venue?.tr, p.abstract?.en, p.abstract?.tr, p.year].join(' ').toLowerCase(),
        },
        h(
          'details',
          { class: 'pub' },
          h(
            'summary',
            {},
            h('span', { class: 'year', text: p.year }),
            h('span', { class: 'p-title' }, pick(p.title), h('span', { class: 'p-venue', text: pick(p.venue) })),
            h('span', { class: 'badge', 'data-type': p.type, text: typeLabel(p.type) }),
            (() => {
              const c = icon('chevron');
              c.setAttribute('class', 'chev');
              return c;
            })()
          ),
          h(
            'div',
            { class: 'pub-body' },
            authors,
            p.abstract && h('p', { text: pick(p.abstract) }),
            p.keywords?.length && h('div', { class: 'chips' }, p.keywords.map((k) => h('span', { class: 'tag', text: k }))),
            h('div', { class: 'pub-links' }, links)
          )
        )
      );
    })
  );

  // BibTeX copy buttons
  list.querySelectorAll('[data-bib]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      if (btn.dataset.copying) return;
      const p = pubs.find((x) => x.id === btn.dataset.bib);
      try {
        await navigator.clipboard.writeText(bibtex(p));
        btn.dataset.copying = '1';
        const orig = [...btn.childNodes];
        btn.classList.add('is-copied');
        btn.replaceChildren(icon('check'), tt('pubs.copied', 'Copied!'));
        setTimeout(() => {
          btn.classList.remove('is-copied');
          btn.replaceChildren(...orig);
          delete btn.dataset.copying;
        }, 1600);
      } catch (e) {
        const body = btn.closest('.pub-body');
        if (!body) return;
        let box = body.querySelector('.bib-preview');
        if (box) box.remove();
        else {
          box = h('pre', { class: 'bib-preview', tabindex: '0', text: bibtex(p) });
          body.append(box);
        }
      }
    })
  );

  applyPubFilter();
}

export function applyPubFilter() {
  const list = $('#pub-list');
  const items = [...document.querySelectorAll('#pub-list .pub-item')];
  const q = pubState.query.trim().toLowerCase();
  let shown = 0;
  items.forEach((li) => {
    const ok = (pubState.type === 'all' || li.dataset.type === pubState.type) && (!q || li.dataset.search.includes(q));
    li.hidden = !ok;
    if (ok) shown++;
  });
  if (list) list.hidden = shown === 0;
  const empty = $('#pub-empty');
  if (empty) empty.hidden = shown > 0;
  document.querySelectorAll('#pub-filters .filter').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === pubState.type)));
  try {
    const url = new URL(window.location.href);
    if (pubState.type && pubState.type !== 'all') url.searchParams.set('type', pubState.type);
    else url.searchParams.delete('type');
    if (pubState.query.trim()) url.searchParams.set('q', pubState.query.trim());
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (e) { /* ignore */ }
}

export function bindPublicationControls() {
  const search = $('#pub-search');
  if (search && pubState.query) search.value = pubState.query;
  $('#pub-filters')?.addEventListener('click', (e) => {
    const b = e.target.closest('.filter');
    if (!b) return;
    pubState.type = b.dataset.type;
    applyPubFilter();
  });
  search?.addEventListener('input', (e) => {
    pubState.query = e.target.value;
    applyPubFilter();
  });
}

// ----------------------------------------------------------------- projects
export function renderProjects(items) {
  const grid = $('#projects-grid');
  if (!grid) return;
  grid.replaceChildren(
    ...items.map((p, i) => {
      const idx = String(i + 1).padStart(2, '0');
      const featured = i === 0;
      const foot = (p.links || []).map((l) =>
        h(
          'a',
          { class: `btn ${featured ? 'btn-primary' : 'btn-glass'} btn-sm`, href: l.href, ...ext(l.href) },
          icon(l.type === 'code' ? 'github' : 'arrow'),
          l.type === 'code' ? tt('projects.code', 'View on GitHub') : tt('projects.demo', 'Try the demo')
        )
      );
      if (p.status) foot.push(h('span', { class: 'status-tag', text: pick(p.status) }));
      const meta = h(
        'div',
        { class: 'pcard-meta' },
        h('span', { text: idx }),
        featured ? h('span', { class: 'status-tag', text: tt('projects.featured', 'Featured') }) : null
      );
      const tags = h('div', { class: 'tags' }, (p.tags || []).map((t) => h('span', { class: 'tag', text: t })));

      if (featured) {
        return h(
          'article',
          { class: 'pcard glass reveal is-featured', style: `--i:${i % 6}` },
          h(
            'div',
            { class: 'pcard-main' },
            meta,
            h('h3', { text: pick(p.title) }),
            h('p', { text: pick(p.description) }),
            p.impact && h('p', { class: 'impact', text: pick(p.impact) })
          ),
          h('div', { class: 'pcard-side' }, tags, foot.length && h('div', { class: 'foot' }, foot))
        );
      }

      return h(
        'article',
        { class: 'pcard glass reveal', style: `--i:${i % 6}` },
        meta,
        h('h3', { text: pick(p.title) }),
        h('p', { text: pick(p.description) }),
        p.impact && h('p', { class: 'impact', text: pick(p.impact) }),
        tags,
        foot.length && h('div', { class: 'foot' }, foot)
      );
    })
  );
}

// ----------------------------------------------------------------- teaching
export function renderTeaching(t) {
  const cur = $('#teaching-current');
  if (cur) cur.textContent = pick(t.current);
  $('#coursework')?.replaceChildren(
    ...(t.coursework || []).map((g) =>
      h('div', { class: 'course-group' }, h('h4', { text: pick(g.level) }), h('ul', {}, g.courses.map((c) => h('li', { text: pick(c) }))))
    )
  );
}
