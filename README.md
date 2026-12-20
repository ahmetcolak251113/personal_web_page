# ahmetcolak.xyz — Ahmet Çolak Personal Academic Portfolio

Personal academic website for **Ahmet Çolak** (PhD Candidate in Information Technology, Ege University — International Computer Institute), focusing on geometric deep learning, graph neural networks, and spectral graph theory.

No build tool or bundler is required: the site runs on static HTML, CSS, native ES modules, JSON content files, and a vendored copy of Three.js (`vendor/three.module.min.js`), making it directly deployable to GitHub Pages, Vercel, Cloudflare Pages, or Netlify.

---

## Features

  - **Interactive 3D Background (`components/Background3D/`)**
    - **Spline Exhibition Choreography (`index.js`, `config.js`)**: `CatmullRomCurve3` camera and target paths orbiting across three chambers with subtle scroll-velocity FOV reactivity, chamber calibration rings, adaptive quality tiers (`high` / `medium` / `low`), WebGL fallback, and `prefers-reduced-motion` support.
    - **Mathematical Knots (`knots.js`)**: Parametric trefoil ($3_1$) and figure-eight ($4_1$) knots rendered with wireframe lattice, Fresnel glass shell, glowing inner core, and travelling light beads.
    - **Macromolecular Protein (`protein.js`)**: 3D extruded Rossmann-inspired $\alpha/\beta$ fold with Bishop parallel-transport frames, H-bonds, pocket ligand, Cryo-EM surface envelope, and scroll-driven `uMorph` CAD wireframe-to-solid transition.
    - **Graph Neural Network (`gnn.js`)**: Clustered 3D graph with hub halos, multi-hop BFS activation waves, message-passing particles, and GPU pointer repulsion.
    - **Connected Conduits (`bridges.js`) & Depth (`dust.js`)**: Swept 3D glass tubes and twin-helix wireframe sleeves locking Knots → Protein → GNN end-to-end via live world matrices.
- **Bilingual (EN / TR)**: Default English copy lives in `index.html` for SEO; Turkish translations live in `content/i18n/tr.json`. Data-driven sections store `{ "en": ..., "tr": ... }` objects.
- **Data-Driven Content (`content/*.json`)**: Update publications, research projects, code repositories, education/experience, teaching, certificates, or social links without editing HTML.
- **Academic Utilities**: Publication type filter + instant search, expandable abstracts, one-click BibTeX copy, `schema.org/Person` structured data, Open Graph metadata, `sitemap.xml`, and `robots.txt`.
- **Obsidian Theme & Chamber HUD**: Ultra-dark `#020308` obsidian ground (with optional Light mode toggle), left-edge Chamber Navigation Rail (`00 TOPOLOGY`–`06 CONTACT`), `Inter` / `Space Grotesk` / `JetBrains Mono` typography, and masked reveal motion.

---

## Project Structure

```text
.
├── index.html                  # Main single-page application
├── about.html, courses.html,   # Legacy URL redirects to #about, #research,
│   projects.html, contact.html #   #projects, #contact
├── sitemap.xml & robots.txt
├── components/
│   └── Background3D/
│       ├── index.js            # Spline camera choreography, velocity FOV, adaptive quality
│       ├── config.js           # Palette, station spacing, hardware quality tiers
│       ├── shaders.js          # Shared GLSL palettes and soft particle sprite
│       ├── knots.js            # Trefoil & figure-eight knot builders
│       ├── protein.js          # Extruded α/β fold, Surface Nets envelope, uMorph shader
│       ├── gnn.js              # Multi-hop GNN nodes, hub halos, and message particles
│       ├── atmosphere.js       # Per-chamber atmospheric room light pools & depth curtains
│       ├── bridges.js          # Sweeping entangled light currents & drifting motes
│       └── dust.js             # Ambient depth particles
├── content/
│   ├── site.json               # Social links (Scholar, ORCID, GitHub, LinkedIn, X), CV path, lastUpdated
│   ├── publications.json       # Theses, reports, papers (used for filters & BibTeX)
│   ├── research.json           # Research sub-projects & reports
│   ├── projects.json           # Software & ML demos
│   ├── profile.json            # Interests, education, experience, technical toolbox
│   ├── teaching.json           # Current teaching & graduate coursework
│   ├── certificates.json       # Certificates & trainings
│   └── i18n/tr.json            # Turkish UI dictionary
├── assets/
│   ├── css/style.css           # Design tokens, glassmorphism, responsive layout
│   ├── js/                     # main.js, render.js, ui.js, i18n.js, icons.js
│   ├── cv/ahmet-colak-cv.pdf   # One-click downloadable CV
│   ├── documents/              # Thesis and PhD report PDFs
│   └── images/                 # profile.svg (transparent portrait), favicon.svg, og-image.png
└── vendor/
    └── three.module.min.js     # Vendored Three.js (r160)
```

---

## Updating Content

- **Add a publication**: Append an entry to `content/publications.json` (`type`: `"journal"`, `"conference"`, `"preprint"`, `"thesis"`, or `"report"`). Filters, counts, search, and BibTeX generation update automatically.
- **Add Google Scholar / ORCID / X links**: Fill `"scholar"`, `"orcid"`, or `"x"` in `content/site.json` — icons appear automatically in the header, hero, and contact sections.
- **Update CV**: Replace `assets/cv/ahmet-colak-cv.pdf`.
- **Update last modified date**: Update `"lastUpdated"` in `content/site.json` (also update `<time id="last-updated">` in `index.html` and `sitemap.xml` if desired).

---

## Local Development

Because the site uses ES modules and `fetch()` for `content/*.json`, serve it over HTTP rather than `file://`:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Deployment

Push the repository root to **GitHub Pages**, **Vercel**, **Netlify**, or **Cloudflare Pages** (publish directory: `.`, no build command needed).
