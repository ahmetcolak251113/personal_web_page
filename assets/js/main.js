/**
 * Entry point.
 *   1. icons + i18n (English is in the HTML, Turkish from content/i18n/tr.json)
 *   2. load /content/*.json and render the data-driven sections
 *   3. UI behaviours
 *   4. lazy-load the Three.js background once the page is idle
 */
import { initI18n, onLangChange, setLang } from './i18n.js';
import * as R from './render.js';
import { initUI, observeReveals } from './ui.js';
import { drawIcons } from './icons.js';

const root = document.documentElement;

async function boot() {
  drawIcons();
  await initI18n();

  const data = await R.loadContent();
  const renderAll = () => {
    R.renderSiteMeta(data.site);
    R.renderSocials(data.site);
    R.renderProfile(data.profile);
    R.renderCertificates(data.certificates);
    R.renderResearch(data.research);
    R.renderPublications(data.publications);
    R.renderProjects(data.projects);
    R.renderTeaching(data.teaching);
    drawIcons();
    observeReveals();
  };
  renderAll();
  R.bindPublicationControls();
  onLangChange(renderAll);

  initUI({ getEndpoint: () => data.site.formEndpoint || 'https://formspree.io/f/xdaqgdoy' });
  startBackground();
}

// ------------------------------------------------------------ 3D background
function startBackground() {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const launch = async () => {
    try {
      const { initBackground3D } = await import('../../components/Background3D/index.js');
      const bg = initBackground3D({ container: document.getElementById('bg3d'), reducedMotion: mq.matches });
      if (!bg) return root.classList.add('no-webgl');
      mq.addEventListener('change', (e) => bg.setReducedMotion(e.matches));
      window.__bg3d = bg; // handy for debugging in the console
    } catch (err) {
      console.warn('[Background3D] disabled:', err);
      root.classList.add('no-webgl');
    }
  };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(launch, { timeout: 1500 }) : setTimeout(launch, 200));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

boot().catch((err) => {
  console.error(err);
  root.classList.remove('i18n-wait');
  document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
});

export { setLang };
