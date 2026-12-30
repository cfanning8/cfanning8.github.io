# Charles Fanning — Academic website

A self-contained static website for **https://cfanning8.github.io/**. No package installation,
server-side code, API key, or external JavaScript service is required.

## Publishing

1. Extract this archive. Upload the **contents** (not a containing directory) to
   the root of the public repository `cfanning8/cfanning8.github.io`.
2. Commit to the `main` branch. In Settings → Pages, select **Deploy from a
   branch**, `main`, `/ (root)`, and save.
3. GitHub Pages deploys the prebuilt HTML as-is. Open https://cfanning8.github.io/ after deployment.
   The hidden `.nojekyll` file disables Jekyll; include it when uploading.
   If using GitHub Desktop, clone the new repository, copy all extracted files
   into it, commit, and push. Do not replace the repository's `.git` folder.

## Updating the website

- **Publications:** edit `data/publications.json`; keep stable IDs. The site lists
  journal articles, conference papers, and preprints separately. Each entry
  supplies a short research summary and DOI or arXiv link.
- **Academic details:** edit `data/profile.json`, `data/research.json`, and
  `data/teaching.json`.
- Run `python build.py` from the project folder to regenerate HTML. The
  already-generated HTML is included so this step is unnecessary for the first
  upload. Commit both edited content files and regenerated pages together.
- CV and publication PDFs are stored under `assets/pdf/`. Replace those files
  with the latest public versions.
- Course files and mathematical reference/study materials are deliberately
  deferred. Do not publish exams, solutions, private transcripts, or other
  application materials inadvertently.
- For a local preview, run `python -m http.server 8000` from the project folder
  and open http://localhost:8000. Opening index.html directly as a file is not
  intended because the site uses root-relative URLs and JavaScript modules.

## Mathematical visualizations

The originals of the two supplied Python modules are included unchanged under
`software/` (renamed to their importable filenames). The browser implementations
are dependency-free ES modules in `assets/js/`.

- VPD arithmetic normalizes signed integer coefficients and removes points on
  the distinguished subset. The plane and lattice have interval coordinates;
  the circular and warped discrete examples are geometry/arithmetic modes.
- Rank surfaces use piecewise constant cells, Gaussian surfaces use a finite
  sampled mesh, and persistence image pixels use Gaussian quadrature. Signed
  Betti curves are drawn as exact step functions, and signed landscape curves
  are constructed from their exact breakpoints using graded signed rank
  integration. Positive and negative landscape indices are distinct.
- The simplicial editor validates the face-before-coface condition. Its
  barcode uses standard boundary-column reduction over F₂.
- Rotatable 3D views are browser Canvas projections with depth sorting, not a
  pixel-identical VTK/PyVista renderer. Numeric computations and interactive
  graphics are independent of the local Python renderer.
- Run `node --test tests/math.test.mjs` to verify mathematical functions.
- Interactive editors have bounded display coordinates and input counts
  to keep rendering responsive. The original offline modules retain their
  full APIs.

Academic claims are based on the current CV, publication list, research
statement, teaching statement, and the previous public website. The revised
Gaussian-kernel title is used. Publications are not presented as accepted
unless their publication status was established in the current materials.
