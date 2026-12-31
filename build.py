"""Rebuild static academic pages from the JSON content. Python 3, standard library only."""
from pathlib import Path
import json, html, re, hashlib, posixpath
from urllib.parse import urlsplit, urlunsplit
ROOT=Path(__file__).resolve().parent
def data(name):return json.loads((ROOT/'data'/f'{name}.json').read_text())
p=data('profile'); papers=data('publications'); research=data('research'); teaching=data('teaching')
E=lambda s:html.escape(str(s),quote=True)
NAV=[('Home','/'),('Research','/research/'),('Publications','/publications/'),('Interactive Figures','/visualizations/'),('CV','/cv/')]
links=''.join(f'<a href="{E(url)}">{E(name)}</a>' for name,url in p['links'])
def bundle(entries):
    root=ROOT/'assets/js'
    seen=set(); chunks=[]
    imp=re.compile(r"^import\s+\{([^}]+)\}\s+from\s+[\"']\.\/([^\"']+)[\"'];?\s*$",re.M)
    exp=re.compile(r"^export\s+(const|let|function|class)\s+([A-Za-z_$][\w$]*)",re.M)
    def visit(name):
        if name in seen: return
        src=(root/name).read_text()
        imports=imp.findall(src)
        for _,dep in imports: visit(dep)
        names=[n for _,n in exp.findall(src)]
        src=imp.sub(lambda m:"const {"+m.group(1)+"}=modules["+json.dumps(m.group(2))+"];",src)
        src=exp.sub(lambda m:m.group(1)+" "+m.group(2),src)
        chunks.append("modules["+json.dumps(name)+"]=(function(){\n"+src+"\nreturn {"+",".join(names)+"};\n})();")
        seen.add(name)
    for name in entries: visit(name)
    body="(function(){'use strict';const modules={};try{\n"+"\n".join(chunks)+"\nconst loading=document.getElementById('lab-loading');if(loading)loading.hidden=true;\n}catch(error){console.error('Interactive figures could not initialize:',error);const loading=document.getElementById('lab-loading');if(loading)loading.textContent='The interactive figures could not initialize. Please reload the page.';} })();\n"
    digest=hashlib.sha256(body.encode()).hexdigest()[:12]
    name=('figures' if 'lab.mjs' in entries else 'home')+'-3d.js'
    (root/name).write_text(body)
    return f'<script src="/assets/js/{name}?v={digest}" defer></script>'
def relative_links(markup,path):
    def replace(m):
        raw=m.group(2)
        parsed=urlsplit(raw)
        target=parsed.path.lstrip('/')
        if not target or target.endswith('/'): target+='index.html'
        link=posixpath.relpath(target,str(path.parent.relative_to(ROOT)) or '.')
        return m.group(1)+urlunsplit(('','',link,parsed.query,parsed.fragment))+'"'
    return re.sub(r'(\b(?:href|src)=")(/(?!/)[^"]*)"',replace,markup)
def page(path,title,description,body,active,scripts=()):
    nav=''.join(f'<a href="{url}"'+(' aria-current="page"' if active==name else '')+f'>{name}</a>' for name,url in NAV)
    path=ROOT/path
    path.parent.mkdir(parents=True,exist_ok=True)
    canonical="https://cfanning8.github.io/"+str(path.relative_to(ROOT)).removesuffix('index.html')
    title_text=p['name'] if title=='Home' else f"{title} | {p['name']}"
    path.write_text(relative_links(f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(title_text)}</title><meta name="description" content="{E(description)}">
<meta property="og:title" content="{E(title_text)}"><meta property="og:description" content="{E(description)}"><meta property="og:type" content="website"><link rel="canonical" href="{E(canonical)}">
<link rel="icon" href="/assets/images/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/css/site.css?v=3.1">
<script>try{{var t=localStorage.getItem("cf-theme");document.documentElement.dataset.theme=(t==="light"||t==="dark")?t:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}}catch(e){{}}</script></head>
<body><a class="skip" href="#main">Skip to main content</a><header class="site-header"><div class="wrap header-inner"><a class="wordmark" href="/">Charles Fanning</a><nav class="nav" aria-label="Main navigation">{nav}</nav><div class="header-controls"><select id="theme-toggle" class="theme-select" aria-label="Color theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select><button id="menu-toggle" class="menu-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false">☰</button></div></div></header>
<main id="main" class="wrap">{body}</main>
<footer class="wrap"><div class="site-footer"><div>Charles Fanning · Kennesaw State University<br><a href="mailto:{E(p['email'])}">{E(p['email'])}</a></div><div class="footer-links">{links}</div></div></footer>
<script src="/assets/js/site.js?v=3.1" defer></script>{bundle(scripts) if scripts else ''}
</body></html>''',path),encoding='utf-8')
def paper_url(q):return 'https://doi.org/'+q['doi'] if 'doi' in q else 'https://arxiv.org/abs/'+q['arxiv']
def citation(q):
    author=' and '.join(q['authors']); typ={'Journal article':'article','Conference paper':'inproceedings','Preprint':'misc'}[q['type']]
    fields=[('author',author),('title','{'+q['title']+'}'),('year',str(q['year']))]
    if 'venue' in q:fields.append(('journal' if typ=='article' else 'booktitle',q['venue']))
    if q.get('doi'):fields.append(('doi',q['doi']))
    if q.get('arxiv'):fields.extend([('eprint',q['arxiv']),('archivePrefix','arXiv')])
    fields.append(('url',paper_url(q)))
    return '@'+typ+'{fanning'+str(q['year'])+q['id'].replace('-','')+',\n'+',\n'.join('  '+k+' = {'+v+'}' for k,v in fields)+'\n}'
def paper_html(q,full=False):
    venue=q.get('venue',f"arXiv:{q.get('arxiv','')}")
    authors=', '.join(q['authors'])
    summary=f'<p class="summary">{E(q["summary"])}</p>' if full else ''
    if full: summary+='<div class="tags">'+''.join(f'<span class="tag">{E(t)}</span>' for t in q.get("topics",[]))+'</div>'
    actions=f'<div class="paper-actions"><a href="{E(paper_url(q))}">{"DOI" if "doi" in q else "arXiv"} ↗</a><button type="button" class="text-button copy-citation" data-citation="{E(citation(q))}">Copy BibTeX</button></div>' if full else ''
    visuals={'spectral':('reconstruction','Approximation of persistence diagram vectorizations'), 'higher-order':('higher-order','Higher-order persistence intervals'), 'random-walks':('heat-kernels','Generators of a virtual persistence diagram group')}
    if full and q['id'] in visuals:
        img,alt=visuals[q['id']]
        summary+=f'<details class="paper-figure"><summary>Figure</summary><a href="/assets/images/research/{img}.webp" target="_blank"><img class="figure-light" loading="lazy" src="/assets/images/research/{img}.webp" alt="{E(alt)}"><img class="figure-dark" loading="lazy" src="/assets/images/research/{img}-dark.webp" alt="{E(alt)}"></a></details>'
    return f'<article class="paper" id="{E(q["id"])}" data-type="{E(q["type"])}" data-topics="{E(" ".join(q.get("topics",[])))}"><h3><a href="{E(paper_url(q))}">{E(q["title"])}</a></h3><p class="authors">{E(authors)}</p><p class="meta">{E(venue)} · {q["year"]}</p>{summary}{actions}</article>'
def cards():
    return '''<div class="project-grid">
    <a class="project" href="/visualizations/#virtual-persistence-diagrams"><canvas data-preview="vpd" role="img" aria-label="Three-dimensional signed virtual persistence diagram"></canvas><div class="project-copy"><div class="project-title"><h3>Virtual Persistence Diagrams</h3><span class="arrow" aria-hidden="true">↗</span></div><p>Diagram arithmetic and vectorizations.</p></div></a>
    <a class="project" href="/visualizations/#persistent-homology"><canvas data-preview="complex" role="img" aria-label="A translucent tetrahedral boundary with colored simplices"></canvas><div class="project-copy"><div class="project-title"><h3>Persistent Homology</h3><span class="arrow" aria-hidden="true">↗</span></div><p>Simplicial complexes, barcodes, and persistence diagrams.</p></div></a></div>'''
shorts=[
"Fourier analysis, reproducing kernel Hilbert spaces, spectral synthesis, and the analysis of vectorizations.",
"Classification of square metric spaces and the ordered metric spaces of persistence intervals.",
"Uniform Roe algebras and the classification of reversible linear transformations up to stable homotopy.",
"Virtual persistence diagrams as data structures for change, higher-order diagrams, and applications."
]
home=f'''<section class="hero"><div><h1>Charles Fanning</h1><p class="role">{E(p["position"])}<br>{E(p["affiliation"])} · Expected {E(p["expected"])}<br>Adviser: {E(p["advisor"])}</p><p class="lead">{E(p["intro"].split(". ")[0])}.</p><p class="intro">{E(p["intro"].split(". ",1)[1])}</p><div class="linkrow"><a class="button" href="/research/">Research</a><a class="button secondary" href="/assets/pdf/Fanning_CV.pdf">Curriculum vitae (PDF)</a></div><div class="linkrow"><a href="mailto:{E(p["email"])}">Email ↗</a><a href="{E(p["links"][0][1])}">Google Scholar ↗</a><a href="https://github.com/cfanning8">GitHub ↗</a></div></div><figure class="hero-figure"><canvas id="hero-canvas" data-preview="vpd" tabindex="0" role="img" aria-label="Interactive signed diagram; drag or use arrow keys to rotate"></canvas><figcaption class="figure-foot"><div><div class="legend"><span><i class="swatch pos"></i>Positive multiplicity</span><span><i class="swatch neg"></i>Negative multiplicity</span></div></div><a href="/visualizations/#virtual-persistence-diagrams">Open explorer ↗</a></figcaption></figure></section>
<section class="section"><div class="section-heading"><h2>Research</h2><a href="/research/">Research program →</a></div><div class="research-grid">'''+''.join(f'<a class="research-tile theme-{E(q["id"])}" href="/research/#{E(q["id"])}"><span class="arrow" aria-hidden="true">↗</span><h3>{E(q["title"])}</h3><p>{E(s)}</p></a>' for q,s in zip(research,shorts))+f'''</div></section>
<section class="section"><div class="section-heading"><h2>Interactive figures</h2><a href="/visualizations/">All visualizations →</a></div>{cards()}</section>
<section class="section"><div class="section-heading"><h2>Selected publications</h2><a href="/publications/">Full publication list →</a></div><div class="paper-list">'''+''.join(paper_html(next(q for q in papers if q['id']==qid)) for qid in ['rkhs','gaussian','spectral','squares','roe'])+'''</div></section>
<section class="section"><div class="section-heading"><h2>Education</h2><a href="/cv/">Full CV →</a></div><div class="education-list">'''+''.join(f'<div class="edu"><strong>{E(d)}</strong><p>{E(s)}</p><p>{E(y)}</p></div>' for d,s,y in p['education'])+'''</div></section>'''
page('index.html','Home','Academic website of Charles Fanning, researcher in harmonic analysis, metric geometry, and persistence theory.',home,'Home',['previews.mjs'])
def figure(name,caption,paper=None):
    citation_link=f'<a href="/publications/#{paper}">Paper ↗</a>' if paper else ''
    return f'<figure class="research-figure"><a class="figure-link" href="/assets/images/research/{name}.webp" target="_blank" rel="noopener"><img class="figure-light" src="/assets/images/research/{name}.webp" loading="lazy" alt="{E(caption)}"><img class="figure-dark" src="/assets/images/research/{name}-dark.webp" loading="lazy" alt="{E(caption)}"></a><figcaption>{E(caption)} {citation_link}</figcaption></figure>'
def toc(items):
    return '<nav class="local-nav" aria-label="On this page">'+''.join(f'<a href="#{E(i)}">{E(title)}</a>' for i,title in items)+'</nav>'
rbody='''<header class="page-head research-head"><div><h1>Research</h1><p class="lead">The analysis and geometry of virtual persistence diagram groups</p><p>Persistence diagrams record intervals of change. Virtual persistence diagrams permit signed integer multiplicities and form an abelian group. I develop the mathematical theory of these groups to study persistence diagrams as data structures.</p></div><div class="research-hero-figure">'''+figure('metric-pairs','Persistence diagrams and their formal differences on three metric pairs.','spectral')+'''</div></header>'''
rbody+='<div class="research-layout">'+toc([(q['id'],q['short']) for q in research])+ '<div class="research-content">'
for q in research:
    pp=[next(x for x in papers if x['id']==i) for i in q['papers']]
    rbody+=f'<section id="{E(q["id"])}" class="research-section theme-{E(q["id"])}"><div class="research-section-head"><h2>{E(q["title"])}</h2><p class="subtitle">{E(q["subtitle"])}</p></div><p class="research-context">{E(q["body"])}</p><div class="result-grid">'
    for label,content,pid in q['results']:
        rbody+=f'<article class="result-card"><h3>{E(label)}</h3><p>{E(content)}</p><a href="/publications/#{E(pid)}">Related paper ↗</a></article>'
    rbody+='</div></div>'
    if q['id']=='analysis':
        rbody+='<div class="figure-grid">'+figure('fourier','Fourier analysis on a virtual persistence diagram group of finite rank.','spectral')+figure('reconstruction','Approximation of vectorizations using finite quantization and character expansions.','spectral')+'</div>'
    if q['id']=='applications':
        rbody+='<div class="figure-grid">'+figure('persistent-homology','Persistent homology and persistence diagrams.','spectral')+figure('higher-order','Higher-order persistence intervals.','higher-order')+'</div>'
    rbody+='<div class="future"><h3>Research objectives</h3><ul>'+''.join(f'<li>{E(x)}</li>' for x in q['future'])+f'</ul></div><details class="related-details"><summary>Related publications ({len(pp)})</summary><div class="related">'+''.join(f'<a href="/publications/#{E(x["id"])}">{E(x["title"])} ↗</a>' for x in pp)+'</div></details></section>'
rbody+='</div></div>'
page('research/index.html','Research','Research program in virtual persistence diagrams, harmonic and functional analysis, metric geometry, and operator algebras.',rbody,'Research')
body=f'''<header class="page-head"><h1>Publications</h1><div class="linkrow"><a class="button secondary" href="/assets/pdf/Publications.pdf">Publication list (PDF)</a><a href="https://scholar.google.com/citations?user=VoA9UwUAAAAJ&amp;hl=en">Google Scholar ↗</a><a href="https://orcid.org/0009-0002-8251-2802">ORCID ↗</a></div></header>
{toc([('journal-articles','Journal articles'),('conference-papers','Conference papers'),('preprints','Preprints')])}<div class="filters"><input id="paper-search" type="search" aria-label="Search publications" placeholder="Search titles, authors, or topics"><select id="paper-kind" aria-label="Publication type"><option value="all">All types</option><option>Journal article</option><option>Conference paper</option><option>Preprint</option></select><span id="paper-count" class="result-count" aria-live="polite">{len(papers)} publications</span></div><p id="no-papers" class="notice" hidden>No publications match your search.</p>'''
for typ,head in [('Journal article','Journal articles'),('Conference paper','Conference papers'),('Preprint','Preprints')]:
    body+=f'<section class="publication-group" id="{head.lower().replace(' ','-')}"><h2 class="group-heading">{head}</h2><div class="paper-list">'+''.join(paper_html(q,True) for q in papers if q['type']==typ)+'</div></section>'
page('publications/index.html','Publications','Journal articles, conference papers, and preprints by Charles Fanning.',body,'Publications')
page('teaching/index.html','Teaching','Course materials.', '<header class="page-head"><h1>Teaching</h1></header>','Teaching')
page('resources/index.html','Mathematical Resources','Mathematical resources.', '<header class="page-head"><h1>Mathematical Resources</h1></header>','Mathematical Resources')
page('cv/index.html','Curriculum Vitae','Academic CV and professional profiles of Charles Fanning.', '''<header class="page-head"><h1>Curriculum Vitae</h1><div class="linkrow"><a class="button" href="/assets/pdf/Fanning_CV.pdf" download>Download CV (PDF)</a><a href="/assets/pdf/Fanning_CV.pdf" target="_blank" rel="noopener">Open PDF ↗</a></div></header><object class="pdf-frame" data="/assets/pdf/Fanning_CV.pdf#view=FitH" type="application/pdf" aria-label="Charles Fanning curriculum vitae"><p><a href="/assets/pdf/Fanning_CV.pdf">View the curriculum vitae PDF</a></p></object>''','CV')
vpd='''
<header class="explorer-head"><h2>Virtual Persistence Diagrams</h2></header>
<div class="workspace">
<div class="visual-column"><section class="panel"><div class="panel-head"><h2 id="diagram-title">A − B</h2><div class="legend"><span><i class="swatch pos"></i>Positive</span><span><i class="swatch neg"></i>Negative</span></div></div><div class="canvas-shell"><canvas id="diagram" class="plot" tabindex="0" role="img" aria-label="3D virtual persistence diagram. Drag or use arrow keys to rotate, plus or minus to zoom."></canvas></div><div class="canvas-note"><span>Drag to rotate · Click, then scroll to zoom</span><div class="plot-actions"><button class="button secondary small" id="camera-reset">Reset view</button><button class="button secondary small" id="export-diagram">Save PNG</button></div></div></section>
<section class="panel vector-panel"><div class="panel-head"><h2>Vectorizations</h2></div><div id="vector-disabled" class="panel-body" hidden><p>Interval vectorizations require birth ≤ death.</p></div>
<div id="vector-content"><div class="toolbar"><label for="vector-kind">Representation</label><select id="vector-kind"><option value="rank">Rank function</option><option value="surface">Persistence surface</option><option value="image">Persistence image</option><option value="betti">Betti curve</option><option value="landscape">Persistence landscape</option></select>
<div class="vector-controls" id="gaussian-options" hidden><label>σ <input id="sigma" type="number" min=".05" max="1.5" step=".05" value=".24"></label><label>Weight power <input id="weight" type="number" min=".05" max="3" step=".1" value=".2"></label></div>
<div class="vector-controls" id="image-options" hidden><label>Grid size <input id="resolution" type="number" min="4" max="48" value="20"></label></div>
<div class="vector-controls" id="landscape-options" hidden><label>Layer <select id="landscape-index"><option value="both">−1 and +1</option><option value="-3">−3</option><option value="-2">−2</option><option value="-1">−1</option><option value="1">+1</option><option value="2">+2</option><option value="3">+3</option></select></label></div></div>
<canvas id="vectorization" class="plot" tabindex="0" role="img" aria-label="Vectorization of the selected signed diagram"></canvas><div class="canvas-note"><span id="vector-status"></span><div class="plot-actions"><button class="button secondary small" id="vector-camera-reset">Reset view</button><button class="button secondary small" id="export-vector">Save PNG</button></div></div><details class="math-note definition"><summary>Definition</summary><p class="formula" id="vector-formula"></p><p id="vector-explanation"></p></details><span id="vector-title" hidden></span></div></section></div>
<aside class="panel controls-panel"><div class="panel-head"><h2>Diagram editor</h2></div><div class="panel-body">
<div class="form-row"><label class="form-label" for="domain">Metric pair</label><select id="domain"><option value="r2">ℝ² with diagonal</option><option value="z2">ℤ² with diagonal</option><option value="proper">Discrete metric space</option></select><span id="domain-description" hidden></span></div>
<div class="form-row"><span class="form-label">Show</span><div class="seg" aria-label="Arithmetic operation"><button data-operation="a" aria-pressed="false">A</button><button data-operation="b" aria-pressed="false">B</button><button data-operation="diff" aria-pressed="true">A − B</button><button data-operation="sum" aria-pressed="false">A + B</button></div></div>
<div class="form-row"><span class="form-label">Edit diagram</span><div class="seg"><button data-editor="a" aria-pressed="true">A</button><button data-editor="b" aria-pressed="false">B</button></div></div>
<table class="data-table"><thead><tr><th id="coordinate-heading">Birth</th><th id="death-heading">Death</th><th>Multiplicity</th><th style="width:32px"><span class="hidden">Remove</span></th></tr></thead><tbody id="point-rows"></tbody></table>
<div class="side-actions"><button class="button small" id="add-point">Add point</button><button class="button secondary small" id="clear-diagram">Clear</button></div><p class="status" id="point-status" aria-live="polite"></p><button class="button secondary small" id="reset-diagrams">Restore example</button><h3 class="subheading">Result</h3><div class="summary-box" aria-live="polite"><strong id="support-count"></strong><div id="diagram-result"></div></div></div></aside></div>
<div class="linkrow source-links"><a href="/software/virtual_persistence_diagrams.py" download>Python source ↓</a><a href="/research/#analysis">Related research →</a></div>'''
comp='''<header class="explorer-head"><h2>Persistent Homology</h2></header>
<div class="workspace"><div class="visual-column"><section class="panel"><div class="panel-head"><h2>Filtered complex</h2><div class="legend"><span><i class="swatch neg"></i>Earlier</span><span><i class="swatch pos"></i>Later</span></div></div><div class="canvas-shell"><canvas id="complex" class="plot" tabindex="0" role="img" aria-label="3D simplicial complex; drag or use arrow keys to rotate"></canvas></div><div class="canvas-note"><span id="complex-count"></span><div class="plot-actions"><button class="button secondary small" id="camera-reset">Reset view</button><button class="button secondary small" id="export-complex">Save PNG</button></div></div></section>
<section class="panel vector-panel"><div class="panel-head"><h2>Persistence</h2><button class="button secondary small" id="export-barcode">Save PNG</button></div><div class="toolbar"><div class="check-grid" style="grid-template-columns:repeat(4,1fr)"><label><input type="checkbox" data-bar-dimension="0" checked><i class="swatch homology-0" aria-hidden="true"></i>H₀</label><label><input type="checkbox" data-bar-dimension="1" checked><i class="swatch homology-1" aria-hidden="true"></i>H₁</label><label><input type="checkbox" data-bar-dimension="2" checked><i class="swatch homology-2" aria-hidden="true"></i>H₂</label><label><input type="checkbox" data-bar-dimension="3"><i class="swatch homology-3" aria-hidden="true"></i>H₃</label></div></div><div class="toolbar persistence-options"><label for="persistence-scope">Filtration</label><select id="persistence-scope"><option value="prefix">Up to current parameter</option><option value="full">Full filtration</option></select><span class="hint">Coefficients in F₂</span></div><div class="persistence-pair"><div><h3>Barcode</h3><canvas id="barcode" class="plot" role="img" aria-label="Persistence barcode"></canvas></div><div><h3>Finite persistence diagram</h3><canvas id="homology-diagram" class="plot" tabindex="0" role="img" aria-label="Three-dimensional persistence diagram of the selected homology dimension"></canvas><p class="essential-intervals" id="essential-intervals" aria-live="polite"></p></div></div><div class="canvas-note"><span id="persistence-note">Intervals with no observed death are shown at infinity.</span><button class="button secondary small" id="export-homology-diagram">Save diagram</button></div><div class="toolbar transfer"><label for="transfer-dimension">Diagram dimension</label><select id="transfer-dimension"><option value="0">H₀</option><option value="1" selected>H₁</option><option value="2">H₂</option><option value="3">H₃</option></select><button id="transfer-a" class="button secondary small">Use as diagram A</button><button id="transfer-b" class="button secondary small">Use as diagram B</button></div></section></div>
<aside class="panel controls-panel"><div class="panel-head"><h2>Filtration editor</h2></div><div class="panel-body">
<div class="form-row"><label class="form-label" for="complex-preset">Example</label><select id="complex-preset"><option value="tetra">Tetrahedron</option><option value="cycle">Cycle and cone</option><option value="octa">Octahedron and solid</option></select></div><div class="form-row"><label class="form-label" for="filtration-time">Filtration parameter</label><div class="slider-row"><input id="filtration-time" type="range" min="0" max="4" value="3" step=".05"><output id="time-output" for="filtration-time">3.00</output></div><div class="side-actions"><button class="button small" id="play-filtration" aria-pressed="false">Play</button><button class="button secondary small" id="reset-filtration">Restore example</button></div></div>
<div class="form-row"><span class="form-label">Visible dimensions</span><div class="check-grid"><label><input type="checkbox" data-dimension="0" checked>Vertices</label><label><input type="checkbox" data-dimension="1" checked>Edges</label><label><input type="checkbox" data-dimension="2" checked>Triangles</label><label><input type="checkbox" data-dimension="3" checked>Tetrahedra</label><label><input type="checkbox" id="vertex-labels" checked>Vertex labels</label></div></div>
<h3 class="subheading">Betti numbers</h3><div class="betti-stats" style="grid-template-columns:repeat(4,1fr)" aria-live="polite"><div>β₀<b id="betti-0">0</b></div><div>β₁<b id="betti-1">0</b></div><div>β₂<b id="betti-2">0</b></div><div>β₃<b id="betti-3">0</b></div></div>
<details><summary>Simplex birth times and deletion</summary><div class="editor-scroll"><table class="data-table"><thead><tr><th>Simplex</th><th>Birth</th><th><span class="sr-only">Delete</span></th></tr></thead><tbody id="birth-rows"></tbody></table></div></details><details open><summary>Vertices</summary><div class="editor-scroll"><table class="data-table vertex-table"><thead><tr><th>Vertex</th><th>x</th><th>y</th><th>z</th></tr></thead><tbody id="vertex-rows"></tbody></table></div><button class="button small secondary" id="add-vertex">Add vertex</button></details>
<details open><summary>Add simplex</summary><div class="add-simplex"><label class="form-label" for="simplex-vertices">Vertices (e.g. 0, 1, 2)</label><input id="simplex-vertices" class="input" placeholder="0, 1, 2"><label class="form-label" for="simplex-birth">Birth</label><input id="simplex-birth" type="number" min="0" max="8" step=".25" value="3"><button class="button small" id="add-simplex">Add simplex</button></div></details><p class="status" id="filtration-status" aria-live="polite"></p></div></aside></div>
<div class="linkrow source-links"><a href="/software/simplicial_complexes.py" download>Python source ↓</a></div>'''

# Persistent homology and VPDs use a shared workspace, with linked diagram data.
body='<header class="page-head compact"><h1>Interactive Figures</h1></header><p id="lab-loading" class="notice">Loading interactive figures…</p><noscript><p class="notice">JavaScript is required for the interactive figures.</p></noscript><nav class="lab-tabs" aria-label="Interactive figures"><a href="#virtual-persistence-diagrams" data-lab="virtual-persistence-diagrams">Virtual Persistence Diagrams</a><a href="#persistent-homology" data-lab="persistent-homology">Persistent Homology</a></nav><div id="virtual-persistence-diagrams" class="lab-pane">'+vpd+'</div><div id="persistent-homology" class="lab-pane" hidden>'+comp.replace('id="camera-reset"','id="complex-camera-reset"')+'</div>'
page('visualizations/index.html','Interactive Figures','Virtual persistence diagrams and persistent homology.',body,'Interactive Figures',['lab.mjs','vpd.mjs','complex.mjs'])
for slug,anchor in [('virtual-persistence-diagrams','virtual-persistence-diagrams'),('simplicial-complexes','persistent-homology')]:
    path=ROOT/'visualizations'/slug/'index.html'
    path.write_text(f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Interactive Figures | Charles Fanning</title><meta http-equiv="refresh" content="0; url=../index.html#{anchor}"></head><body><a href="../index.html#{anchor}">Interactive Figures</a></body></html>')
print("Built",len(list(ROOT.rglob('index.html'))),"pages.")
