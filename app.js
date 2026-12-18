/* ==========================================================================
   EMEROTECA DIGITALE — App
   Ricerca (Fuse.js) + Mappa argomenti (Cytoscape.js) + Lettore.
   jQuery per il DOM; nessun build step.

   Deep link (utili anche alle AI):
     #doc:<id>                 apre un documento
     #doc:<id>:<paraId>        apre e porta al paragrafo (es. #doc:libro-001:p-4)
     #doc:<id>:<paraId>:<q>    idem, evidenziando <q>
     #search:<q>               esegue una ricerca
     #topic:<argomento>        filtra per argomento/tag
   ========================================================================== */

(function ($) {
  'use strict';

  const TYPES = ['giornale', 'libro', 'appunti', 'altro'];
  const TYPE_LABEL = { giornale: 'Giornale', libro: 'Libro', appunti: 'Appunti', altro: 'Altro' };
  const TYPE_SHAPE = { giornale: 'round-rectangle', libro: 'ellipse', appunti: 'diamond', altro: 'hexagon' };
  const PER_PAGE = 20;

  // =========================================================================
  // STATE
  // =========================================================================
  const state = {
    documents: [],
    byId: new Map(),
    fuse: null,
    query: '',
    results: [],          // [{ doc, paraIndex, score }]
    page: 1,
    filters: { type: '', tags: [], source: '', dateFrom: '', dateTo: '' },
    graph: { cy: null, showLabels: true, cluster: true, layout: 'sphere', hover: false },
    reader: { doc: null, query: '', paraIndex: 0, hits: [], hitIndex: -1 }
  };

  const els = {};
  function cacheElements() {
    els.docCount     = $('#doc-count-total');
    els.search       = $('#search-input');
    els.suggestions  = $('#search-suggestions');
    els.themeOpts    = $('.theme-opt');

    els.typeTabs     = $('.type-tab');
    els.tagsToggle   = $('#tags-toggle');
    els.tagsPopover  = $('#tags-popover');
    els.tagsSearch   = $('#tags-search');
    els.tagsList     = $('#tags-list');
    els.tagsBadge    = $('#tags-badge');
    els.source       = $('#filter-source');
    els.dateFrom     = $('#filter-date-from');
    els.dateTo       = $('#filter-date-to');
    els.clear        = $('#clear-filters');

    els.cy           = $('#cy');
    els.showLabels   = $('#graph-show-labels');
    els.cluster      = $('#graph-cluster');
    els.layout       = $('#graph-layout');
    els.fit          = $('#graph-fit');
    els.legend       = $('#graph-legend');

    els.resultsTitle = $('#results-title');
    els.resultsCount = $('#results-count');
    els.resultsList  = $('#results-list');
    els.resultsEmpty = $('#results-empty');
    els.pagination   = $('#pagination');

    els.reader       = $('#reader-modal');
    els.readerBack   = $('#reader-backdrop');
    els.readerCrumb  = $('#reader-crumb');
    els.readerHead   = $('#reader-head');
    els.readerBody   = $('#reader-content');
    els.readerScroll = $('#reader-scroll');
    els.matchNav     = $('#match-nav');
    els.matchCounter = $('#match-counter');
    els.prevMatch    = $('#reader-prev-match');
    els.nextMatch    = $('#reader-next-match');
    els.paraJump     = $('#reader-para-jump');
    els.prevPara     = $('#reader-prev-para');
    els.nextPara     = $('#reader-next-para');
    els.readerPos    = $('#reader-pos');
    els.readerClose  = $('#reader-close');
  }

  // =========================================================================
  // UTILS
  // =========================================================================
  const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const isTyping = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);

  // Data da mostrare: se il documento ha una data "parlante" (es. "Novembre 2026") usa quella
  function docDate(doc) { return doc.dateLabel || formatDate(doc.date); }
  function formatDate(d) {
    if (!d) return '';
    const dt = new Date(d + 'T00:00:00');
    return isNaN(dt) ? d : dt.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function terms(q) { return (q || '').toLowerCase().split(/\s+/).filter(t => t.length > 1); }
  function highlight(text, q) {
    let html = escapeHtml(text);
    const ts = terms(q).map(t => escapeRe(escapeHtml(t)));
    if (!ts.length) return html;
    return html.replace(new RegExp(`(${ts.join('|')})`, 'gi'), '<mark>$1</mark>');
  }
  function plural(n, one, many) { return `${n.toLocaleString('it-IT')} ${n === 1 ? one : many}`; }

  // =========================================================================
  // THEME
  // =========================================================================
  // Ogni versione ha la sua scelta di colore: Desktop tutte le palette, classica due, smartphone solo la grigia
  const uiMode = () => document.documentElement.dataset.ui;
  const themeKey = () => (uiMode() === 'desktop' ? 'emeroteca-theme-desktop' : 'emeroteca-theme');
  function getTheme() {
    if (uiMode() === 'mobile') return 'mono';
    const t = localStorage.getItem(themeKey()) || 'mono';
    if (uiMode() === 'desktop') return (window.PALETTES || []).some(p => p.id === t) ? t : 'mono';
    return t === 'crimson' ? 'crimson' : 'mono';
  }
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (uiMode() !== 'mobile') localStorage.setItem(themeKey(), theme);
    els.themeOpts.each(function () { $(this).attr('aria-pressed', String(this.dataset.themeSet === theme)); });
    if (state.graph.cy) state.graph.cy.style(graphStyle()).update();
  }

  // =========================================================================
  // TRADUZIONE (Google Translate, IT → EN)
  // Il widget legge il cookie "googtrans": si imposta e si ricarica la pagina.
  // La ricerca resta sui testi originali italiani.
  // =========================================================================
  const isEnglish = () => localStorage.getItem('emeroteca-lang') === 'en';

  function setLangCookie(value) {
    const base = 'googtrans=' + value + ';path=/' + (value ? '' : ';expires=Thu, 01 Jan 1970 00:00:00 GMT');
    document.cookie = base;
    const parts = location.hostname.split('.');
    if (parts.length > 1) document.cookie = base + ';domain=.' + parts.slice(-2).join('.');
  }

  function initTranslation() {
    const en = isEnglish();
    $('#lang-toggle').attr('aria-pressed', String(en)).on('click', () => {
      localStorage.setItem('emeroteca-lang', en ? 'it' : 'en');
      setLangCookie(en ? '' : '/it/en');
      location.reload();
    });
    setLangCookie(en ? '/it/en' : '');
    if (!en) return;
    window.googleTranslateElementInit = () =>
      new google.translate.TranslateElement({ pageLanguage: 'it', includedLanguages: 'en', autoDisplay: false }, 'google-translate');
    $('<script>', { src: 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit' }).appendTo(document.head);
    const bridge = document.getElementById('i18n-bridge');
    new MutationObserver(debounce(applyGraphTranslation, 200)).observe(bridge, { childList: true, subtree: true, characterData: true });
  }

  // Etichette del grafo: copiate nel DOM (dove Google le traduce) e rilette
  function fillBridge(cy) {
    if (!isEnglish()) return;
    const bridge = $('#i18n-bridge').empty();
    cy.nodes().forEach(n => $('<span>').attr('data-node', n.id()).text(n.data('label')).appendTo(bridge));
  }
  function applyGraphTranslation() {
    const cy = state.graph.cy; if (!cy) return;
    cy.batch(() => {
      $('#i18n-bridge > span').each(function () {
        const n = cy.getElementById(this.dataset.node), text = this.textContent.trim();
        if (text && n.length) n.data('label', text);
      });
    });
  }

  // =========================================================================
  // DATA
  // =========================================================================
  async function loadDocuments() {
    try {
      const resp = await fetch('data/documents.json', { cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.documents = data.documents || data;
      normalize();
      initFuse();
      populateFilters();
      renderGraph();
      refresh();
      handleHash();
    } catch (err) {
      console.error('[Emeroteca] Errore caricamento:', err);
      els.cy.html(`<div class="load-error"><p>Impossibile caricare <code>data/documents.json</code></p><p>${escapeHtml(err.message)}</p></div>`);
    }
  }

  function normalize() {
    state.documents.forEach((doc, i) => {
      doc.id = doc.id || `doc-${i}`;
      doc.type = TYPES.includes(doc.type) ? doc.type : 'altro';
      doc.content = Array.isArray(doc.content) ? doc.content : [];
      doc.content.forEach((p, pi) => { p.id = p.id || `p-${pi + 1}`; p.page = p.page ?? 1; p.text = p.text || ''; });
      doc.links = doc.links || [];
      doc.tags = doc.tags || [];
      doc.topics = doc.topics || [...doc.tags];
      doc._date = doc.date ? new Date(doc.date + 'T00:00:00') : null;
      state.byId.set(doc.id, doc);
    });
    els.docCount.text(state.documents.length.toLocaleString('it-IT'));
  }

  function initFuse() {
    state.fuse = new Fuse(state.documents, {
      keys: [
        { name: 'title', weight: 3 },
        { name: 'tags', weight: 2 },
        { name: 'topics', weight: 2 },
        { name: 'kicker', weight: 1.5 },
        { name: 'author', weight: 1 },
        { name: 'source', weight: 1 },
        { name: 'content.text', weight: 1 }
      ],
      threshold: 0.32,
      ignoreLocation: true,
      minMatchCharLength: 2,
      includeMatches: true,
      includeScore: true
    });
  }

  // =========================================================================
  // FILTRI
  // =========================================================================
  function populateFilters() {
    // Conteggi per tipo
    $('.type-tab .count').each(function () {
      const t = this.dataset.count;
      $(this).text(t ? state.documents.filter(d => d.type === t).length : state.documents.length);
    });

    // Tag + argomenti (deduplicati)
    const all = new Set();
    state.documents.forEach(d => { d.tags.forEach(t => all.add(t)); d.topics.forEach(t => all.add(t)); });
    const sorted = [...all].sort((a, b) => a.localeCompare(b, 'it'));
    els.tagsList.html(sorted.map(t =>
      `<button type="button" class="tag" data-tag="${escapeHtml(t)}" aria-pressed="false">${escapeHtml(t)}</button>`).join(''));

    // Fonti
    const sources = [...new Set(state.documents.map(d => d.source).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
    sources.forEach(s => els.source.append($('<option>').val(s).text(s)));
  }

  function passesFilters(doc) {
    const f = state.filters;
    if (f.type && doc.type !== f.type) return false;
    if (f.tags.length && !f.tags.some(t => doc.tags.includes(t) || doc.topics.includes(t))) return false;
    if (f.source && doc.source !== f.source) return false;
    if (f.dateFrom && doc._date && doc._date < new Date(f.dateFrom + 'T00:00:00')) return false;
    if (f.dateTo && doc._date && doc._date > new Date(f.dateTo + 'T00:00:00')) return false;
    return true;
  }
  function hasFilters() {
    const f = state.filters;
    return !!(f.type || f.tags.length || f.source || f.dateFrom || f.dateTo);
  }

  function syncFilterUI() {
    const f = state.filters;
    els.typeTabs.each(function () {
      const on = this.dataset.type === f.type;
      $(this).toggleClass('is-active', on).attr('aria-pressed', String(on));
    });
    els.tagsList.find('.tag').each(function () {
      $(this).attr('aria-pressed', String(f.tags.includes(this.dataset.tag)));
    });
    els.tagsBadge.text(f.tags.length).prop('hidden', !f.tags.length);
    els.source.val(f.source);
    els.dateFrom.val(f.dateFrom);
    els.dateTo.val(f.dateTo);
    els.clear.prop('hidden', !hasFilters());
  }

  // =========================================================================
  // RICERCA
  // =========================================================================
  // Trova il paragrafo migliore per il documento: prima match esatto dei termini,
  // poi il paragrafo indicato da Fuse.
  function bestParagraph(doc, q, fuseMatches) {
    const ts = terms(q);
    if (ts.length) {
      const i = doc.content.findIndex(p => { const low = p.text.toLowerCase(); return ts.some(t => low.includes(t)); });
      if (i >= 0) return i;
    }
    const m = (fuseMatches || []).find(m => m.key === 'content.text');
    return m && typeof m.refIndex === 'number' ? m.refIndex : -1;
  }

  function computeResults() {
    const q = state.query;
    if (q) {
      state.results = state.fuse.search(q)
        .filter(r => passesFilters(r.item))
        .map(r => ({ doc: r.item, score: r.score, paraIndex: bestParagraph(r.item, q, r.matches) }));
    } else {
      state.results = state.documents.filter(passesFilters)
        .sort((a, b) => (b._date || 0) - (a._date || 0))
        .map(doc => ({ doc, paraIndex: -1 }));
    }
  }

  function refresh() {
    computeResults();
    state.page = 1;
    syncFilterUI();
    renderResults();
    highlightGraph();
  }

  function snippet(doc, paraIndex, q) {
    const para = doc.content[paraIndex >= 0 ? paraIndex : 0];
    if (!para) return '';
    const text = para.text;
    const ts = terms(q);
    let start = 0;
    if (ts.length) {
      const low = text.toLowerCase();
      const pos = Math.min(...ts.map(t => low.indexOf(t)).filter(i => i >= 0));
      if (isFinite(pos)) start = Math.max(0, pos - 70);
    }
    if (start > 0) { const sp = text.indexOf(' ', start); start = sp > 0 && sp - start < 20 ? sp + 1 : start; }
    const piece = text.slice(start, start + 240);
    return (start > 0 ? '… ' : '') + highlight(piece, q) + (start + 240 < text.length ? ' …' : '');
  }

  // =========================================================================
  // RISULTATI
  // =========================================================================
  function renderResults() {
    const total = state.results.length;
    const q = state.query;

    els.resultsTitle.html(q ? `«<em>${escapeHtml(q)}</em>»` : (hasFilters() ? 'Selezione' : 'Archivio'));
    els.resultsCount.text(plural(total, 'documento', 'documenti'));

    const slice = state.results.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);
    els.resultsEmpty.prop('hidden', total > 0);
    els.resultsList.prop('hidden', total === 0);

    els.resultsList.html(slice.map((r, i) => {
      const d = r.doc;
      const para = d.content[r.paraIndex];
      const where = q && para ? `<div class="result-where">p. ${escapeHtml(para.page)} · § ${r.paraIndex + 1}</div>` : '';
      const tags = d.tags.slice(0, 4).map(t => `<span class="tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</span>`).join('');
      return `
        <button type="button" class="result" role="listitem" data-doc-id="${escapeHtml(d.id)}" data-para="${r.paraIndex}" style="animation-delay:${Math.min(i, 10) * 18}ms">
          <div class="result-meta">
            <i class="glyph ${d.type}" aria-hidden="true"></i>${TYPE_LABEL[d.type]}
            <span class="sep">·</span>${escapeHtml(docDate(d))}
            ${d.source ? `<span class="sep">·</span><span class="src">${escapeHtml(d.source)}</span>` : ''}
          </div>
          ${d.kicker ? `<div class="result-kicker">${escapeHtml(d.kicker)}</div>` : ''}
          <div class="result-title">${highlight(d.title, q)}</div>
          <div class="result-snippet">${snippet(d, r.paraIndex, q)}</div>
          ${where}
          ${tags ? `<div class="result-tags">${tags}</div>` : ''}
        </button>`;
    }).join(''));
    els.resultsList.scrollTop(0);
    renderPagination();
  }

  function renderPagination() {
    const pages = Math.ceil(state.results.length / PER_PAGE);
    els.pagination.empty();
    if (pages <= 1) return;
    const add = (p, label, disabled, active) => $('<button type="button" class="page-btn">')
      .text(label).prop('disabled', disabled).toggleClass('is-active', !!active)
      .on('click', () => { state.page = p; renderResults(); })
      .appendTo(els.pagination);
    add(state.page - 1, '‹', state.page === 1);
    for (let p = 1; p <= pages; p++) {
      if (p === 1 || p === pages || Math.abs(p - state.page) <= 1) add(p, p, false, p === state.page);
      else if (Math.abs(p - state.page) === 2) add(p, '…', true);
    }
    add(state.page + 1, '›', state.page === pages);
  }

  // =========================================================================
  // SUGGERIMENTI
  // =========================================================================
  let suggestionIndex = -1;
  function renderSuggestions() {
    const q = els.search.val().trim();
    suggestionIndex = -1;
    if (q.length < 2) { els.suggestions.hide(); return; }
    const res = state.fuse.search(q).filter(r => passesFilters(r.item)).slice(0, 6);
    if (!res.length) { els.suggestions.hide(); return; }
    els.suggestions.html(res.map(r => `
      <div class="suggestion" role="option" data-doc-id="${escapeHtml(r.item.id)}" data-para="${bestParagraph(r.item, q, r.matches)}">
        <i class="glyph ${r.item.type}" aria-hidden="true"></i>
        <span class="suggestion-title">${highlight(r.item.title, q)}</span>
        <span class="suggestion-meta">${escapeHtml(docDate(r.item))}</span>
      </div>`).join('')).show();
  }
  function moveSuggestion(dir) {
    const items = els.suggestions.find('.suggestion');
    if (!items.length || !els.suggestions.is(':visible')) return false;
    suggestionIndex = (suggestionIndex + dir + items.length) % items.length;
    items.removeClass('is-hl').eq(suggestionIndex).addClass('is-hl')[0].scrollIntoView({ block: 'nearest' });
    return true;
  }

  // =========================================================================
  // GRAFO
  // =========================================================================
  // Grafo stile "vault": articoli (punti pieni), argomenti (anelli), tag (puntini).
  // I tag sono nodi veri, così il centro del grafo si riempie dei legami tra documenti.
  const keyOf = s => 'k-' + s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-');

  function buildElements() {
    const out = [];
    const nodes = new Map();      // id -> data
    const addNode = (id, data, cls) => { if (!nodes.has(id)) { nodes.set(id, { data: { id, deg: 0, ...data }, classes: cls }); } return nodes.get(id); };
    const edges = [];
    const addEdge = (s, t, cls, extra = {}) => { edges.push({ data: { id: `e${edges.length}`, source: s, target: t, ...extra }, classes: cls }); };

    state.documents.forEach(d => addNode(d.id, { label: truncate(d.title, 34), type: d.type, isDoc: true }, `doc t-${d.type}`));

    if (state.graph.cluster) {
      const topics = new Set(state.documents.flatMap(d => d.topics.map(t => t.toLowerCase())));
      state.documents.forEach(d => {
        d.topics.forEach(t => { addNode(keyOf(t), { label: t, term: t, isTopic: true }, 'topic'); addEdge(d.id, keyOf(t), 'e-topic'); });
        d.tags.filter(t => !topics.has(t.toLowerCase())).forEach(t => {
          addNode(keyOf(t), { label: t, term: t, isTag: true }, 'tag'); addEdge(d.id, keyOf(t), 'e-tag');
        });
      });
    } else {
      // Senza tag: similarità automatica tra documenti (Jaccard sui tag ≥ 0.3)
      const docs = state.documents;
      for (let i = 0; i < docs.length; i++) {
        const A = new Set(docs[i].tags);
        for (let j = i + 1; j < docs.length; j++) {
          const B = docs[j].tags, inter = B.filter(t => A.has(t)).length, union = new Set([...A, ...B]).size;
          const w = union ? inter / union : 0;
          if (w >= 0.3) addEdge(docs[i].id, docs[j].id, 'e-sim', { weight: w });
        }
      }
    }

    state.documents.forEach(d => d.links.forEach(l => {
      if (!state.byId.has(l.target)) return;
      const kind = ['riferimento', 'argomento', 'relazione'].includes(l.type) ? l.type : 'relazione';
      addEdge(d.id, l.target, `e-link e-${kind}`);
    }));

    edges.forEach(e => { nodes.get(e.data.source).data.deg++; nodes.get(e.data.target).data.deg++; });
    return [...nodes.values(), ...edges];
  }

  // =========================================================================
  // SFERA 3D — layout a forze in tre dimensioni, proiettato in prospettiva.
  // I nodi restano nodi Cytoscape (hover, click, ricerca funzionano uguale):
  // a ogni fotogramma cambiano solo posizione, dimensione e profondità.
  // =========================================================================
  const sphere = { pts: new Map(), R: 200, ax: -0.38, ay: 0, raf: 0, last: 0, drag: null, dirty: true };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function layout3d(cy) {
    const nodes = cy.nodes().toArray();
    const N = nodes.length;
    const idx = new Map(nodes.map((n, i) => [n.id(), i]));
    const P = nodes.map(() => {
      // punto casuale in una sfera
      const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = 100 * Math.cbrt(Math.random());
      const s = Math.sqrt(1 - u * u);
      return [r * s * Math.cos(t), r * s * Math.sin(t), r * u];
    });
    const E = cy.edges().map(e => [idx.get(e.source().id()), idx.get(e.target().id())]);
    const F = P.map(() => [0, 0, 0]);
    const ITER = 320;
    for (let it = 0; it < ITER; it++) {
      const temp = 6 * (1 - it / ITER) + 0.3;
      F.forEach(f => { f[0] = f[1] = f[2] = 0; });
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], dz = P[i][2] - P[j][2];
        const d2 = Math.max(dx * dx + dy * dy + dz * dz, 4);
        const f = 2600 / d2 / Math.sqrt(d2);
        F[i][0] += dx * f; F[i][1] += dy * f; F[i][2] += dz * f;
        F[j][0] -= dx * f; F[j][1] -= dy * f; F[j][2] -= dz * f;
      }
      E.forEach(([a, b]) => {
        const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], dz = P[b][2] - P[a][2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, f = (d - 45) * 0.04 / d;
        F[a][0] += dx * f; F[a][1] += dy * f; F[a][2] += dz * f;
        F[b][0] -= dx * f; F[b][1] -= dy * f; F[b][2] -= dz * f;
      });
      for (let i = 0; i < N; i++) {
        const f = F[i];
        f[0] -= P[i][0] * 0.012; f[1] -= P[i][1] * 0.012; f[2] -= P[i][2] * 0.012;
        const m = Math.hypot(f[0], f[1], f[2]) || 1, k = Math.min(m, temp) / m;
        P[i][0] += f[0] * k; P[i][1] += f[1] * k; P[i][2] += f[2] * k;
      }
    }
    // Centra e riempi una palla in modo uniforme: ognuno conserva direzione e ordine di distanza
    const c = [0, 1, 2].map(k => P.reduce((s, p) => s + p[k], 0) / N);
    const order = P.map((p, i) => ({ i, d: Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) })).sort((a, b) => a.d - b.d);
    sphere.R = 40 * Math.cbrt(N);
    sphere.pts.clear();
    order.forEach((o, rank) => {
      const p = P[o.i], r = sphere.R * Math.cbrt((rank + 0.5) / N), d = o.d || 1;
      sphere.pts.set(nodes[o.i].id(), [(p[0] - c[0]) / d * r, (p[1] - c[1]) / d * r, (p[2] - c[2]) / d * r]);
    });
    sphere.dirty = true;
  }

  function projectSphere() {
    const cy = state.graph.cy; if (!cy) return;
    const { R } = sphere, f = 2.8 * R;
    const ca = Math.cos(sphere.ay), sa = Math.sin(sphere.ay), cb = Math.cos(sphere.ax), sb = Math.sin(sphere.ax);
    cy.batch(() => {
      cy.nodes().forEach(n => {
        const p = sphere.pts.get(n.id()); if (!p) return;
        const x1 = p[0] * ca - p[2] * sa, z1 = p[0] * sa + p[2] * ca;
        const y2 = p[1] * cb - z1 * sb, z2 = p[1] * sb + z1 * cb;
        const s = f / (f - z2);
        n.position({ x: x1 * s, y: y2 * s });
        n.data({ s, depth: Math.max(0, Math.min(1, (z2 + R) / (2 * R))) });
      });
      cy.edges().forEach(e => e.data('depth', (e.source().data('depth') + e.target().data('depth')) / 2));
    });
    sphere.dirty = false;
  }

  function fitSphere(animate) {
    const cy = state.graph.cy; if (!cy) return;
    const w = els.cy.width(), h = els.cy.height();
    const viewport = { zoom: Math.min(w, h) / (2 * sphere.R * 1.12), pan: { x: w / 2, y: h / 2 } };
    if (animate) cy.animate(viewport, { duration: 300 }); else cy.viewport(viewport);
  }

  // la sfera si ferma solo quando non si vede (finestra chiusa o coperta da una a schermo intero,
  // Archivista aperto) o mentre trascini una finestra
  function graphActive() {
    const el = els.cy[0];
    if (!el.offsetParent || !document.getElementById('ask-panel').hidden) return false;
    const win = el.closest('.os-win');
    if (!win) return true;
    if (document.body.classList.contains('os-dragging')) return false;
    return win.classList.contains('is-front') || !document.querySelector('.os-win.is-front.is-max');
  }

  function sphereLoop(t) {
    sphere.raf = requestAnimationFrame(sphereLoop);
    if (sphere.last && t - sphere.last < 30 && !sphere.drag) return;       // ~30 fps bastano per la rotazione
    const dt = sphere.last ? Math.min(t - sphere.last, 50) : 33;
    sphere.last = t;
    const idle = !reduceMotion && !sphere.drag && !state.graph.hover && !state.reader.doc && !document.hidden && graphActive();
    if (idle) { sphere.ay += dt * 0.00011; sphere.dirty = true; }       // un giro ogni ~57 s
    if (sphere.dirty) projectSphere();
  }

  function startSphere(cy) {
    stopSphere();
    cy.userPanningEnabled(false);
    cy.autoungrabify(true);
    layout3d(cy);
    projectSphere();
    fitSphere(false);
    sphere.raf = requestAnimationFrame(sphereLoop);
  }

  function stopSphere() {
    if (sphere.raf) cancelAnimationFrame(sphere.raf);
    sphere.raf = 0; sphere.last = 0;
    const cy = state.graph.cy;
    if (cy) {
      cy.userPanningEnabled(true);
      cy.autoungrabify(false);
      cy.batch(() => { cy.nodes().data({ s: 1, depth: 1 }); cy.edges().data('depth', 1); });
    }
  }

  function graphStyle() {
    const c = {
      bg: cssVar('--bg'), text: cssVar('--text'), accent: cssVar('--accent'),
      edge: cssVar('--g-edge'), link: cssVar('--g-edge-link'),
      doc: cssVar('--g-doc'), topic: cssVar('--g-topic'), tag: cssVar('--g-tag')
    };
    const label = state.graph.showLabels ? 'data(label)' : '';
    // dimensione per grado; in sfera moltiplicata per la prospettiva (s) — davanti più grande
    const size = (base, k) => ele => (base + k * Math.sqrt(ele.data('deg') || 0)) * (ele.data('s') || 1);
    const depth = ele => { const d = ele.data('depth'); return d === undefined ? 1 : d; };
    const front = (min, max) => ele => { const d = depth(ele); return d < min ? 0 : max * Math.min(1, (d - min) / 0.25); };

    return [
      { selector: 'node', style: {
        'shape': 'ellipse', 'label': label, 'font-family': 'Geist, system-ui, sans-serif', 'color': c.text,
        'text-valign': 'bottom', 'text-halign': 'center', 'text-margin-y': 4,
        'text-wrap': 'ellipsis', 'text-max-width': 140, 'min-zoomed-font-size': 7,
        'text-outline-color': c.bg, 'text-outline-width': 2, 'text-outline-opacity': 0.9,
        'border-width': 0, 'overlay-opacity': 0,
        'opacity': ele => 0.18 + 0.82 * depth(ele), 'z-index': ele => Math.round(depth(ele) * 100)
      }},
      { selector: 'node.doc', style: { 'width': size(7, 2.4), 'height': size(7, 2.4), 'background-color': c.doc, 'font-size': 10, 'text-opacity': front(0.42, 0.85) }},
      { selector: 'node.topic', style: {
        'width': size(5, 1.8), 'height': size(5, 1.8), 'background-color': c.bg, 'border-width': 1.5, 'border-color': c.topic,
        'font-family': 'Geist Mono, ui-monospace, monospace', 'font-size': 8.5, 'text-opacity': front(0.55, 0.6) }},
      { selector: 'node.tag', style: { 'width': size(3, 1.2), 'height': size(3, 1.2), 'background-color': c.tag, 'font-size': 6, 'text-opacity': front(0.72, 0.45) }},

      { selector: 'edge', style: { 'curve-style': 'straight', 'width': 0.8, 'line-color': c.edge, 'opacity': ele => 0.08 + 0.7 * depth(ele), 'overlay-opacity': 0 }},
      { selector: 'edge.e-tag', style: { 'opacity': ele => 0.05 + 0.45 * depth(ele) }},
      { selector: 'edge.e-sim', style: { 'line-style': 'dashed', 'line-dash-pattern': [4, 4], 'width': 'mapData(weight, 0.3, 1, 0.6, 1.6)', 'line-color': c.text, 'opacity': 'mapData(weight, 0.3, 1, 0.12, 0.35)' }},
      { selector: 'edge.e-link', style: { 'curve-style': 'bezier', 'width': 1.3, 'line-color': c.link, 'target-arrow-color': c.link, 'arrow-scale': 0.6, 'opacity': ele => 0.15 + 0.7 * depth(ele) }},
      { selector: 'edge.e-riferimento', style: { 'target-arrow-shape': 'triangle' }},
      { selector: 'edge.e-argomento', style: { 'target-arrow-shape': 'chevron' }},
      { selector: 'edge.e-relazione', style: { 'target-arrow-shape': 'circle' }},

      // Ricerca: i risultati restano, il resto si spegne
      { selector: '.faded', style: { 'opacity': 0.12 }},
      { selector: 'node.hit', style: { 'border-width': 2, 'border-color': c.accent, 'text-opacity': 1 }},

      // Hover: si accende il vicinato, come in Obsidian
      { selector: '.dim', style: { 'opacity': 0.08 }},
      { selector: 'node.near', style: { 'opacity': 1, 'text-opacity': 1, 'min-zoomed-font-size': 0 }},
      { selector: 'edge.near', style: { 'opacity': 1, 'line-color': c.accent, 'width': 1.2 }},
      { selector: 'node.focus', style: { 'background-color': c.accent, 'border-color': c.accent, 'text-opacity': 1, 'font-weight': 600, 'z-index': 99 }}
    ];
  }

  // Dopo il layout a forze: rimappa i nodi su un disco pieno.
  // Ogni nodo conserva la sua direzione dal centro e il suo "ordine" di distanza
  // (chi era al centro resta al centro), ma la densità diventa uniforme e il contorno rotondo.
  function circularize(cy) {
    const nodes = cy.nodes();
    if (nodes.length < 3) return;
    const pos = nodes.map(n => n.position());
    const cx = pos.reduce((s, p) => s + p.x, 0) / pos.length;
    const cyy = pos.reduce((s, p) => s + p.y, 0) / pos.length;
    const polar = nodes.map(n => {
      const p = n.position(), dx = p.x - cx, dy = p.y - cyy;
      return { n, a: Math.atan2(dy, dx), r: Math.hypot(dx, dy) };
    }).sort((p, q) => p.r - q.r);
    const R = Math.sqrt(polar.length) * 34;          // ~34px tra un punto e l'altro
    polar.forEach((p, i) => {
      const r = R * Math.sqrt((i + 0.5) / polar.length);
      p.n.position({ x: cx + r * Math.cos(p.a), y: cyy + r * Math.sin(p.a) });
    });
    cy.fit(undefined, 40);
  }

  function layoutOptions(animate) {
    // Ripiego se il plugin cose-bilkent non è stato caricato dal CDN
    if (state.graph.layout === 'cose-bilkent' && !hasLayout('cose-bilkent')) state.graph.layout = 'cose';
    if (state.graph.layout === 'sphere') return { name: 'preset', fit: false };
    const base = { name: state.graph.layout, fit: true, padding: 40, animate };
    if (['cose-bilkent', 'cose'].includes(state.graph.layout)) base.stop = ev => circularize(ev.cy);
    if (state.graph.layout === 'cose-bilkent') Object.assign(base, {
      animate: animate ? 'end' : false, randomize: true, nodeRepulsion: 12000, idealEdgeLength: 90,
      edgeElasticity: 0.3, gravity: 0.2, gravityRange: 3.8, numIter: document.documentElement.dataset.ui === 'mobile' ? 500 : 3000, tile: false
    });
    if (state.graph.layout === 'cose') Object.assign(base, { nodeRepulsion: () => 16000, idealEdgeLength: () => 90, gravity: 0.4 });
    if (state.graph.layout === 'concentric') Object.assign(base, { concentric: n => n.data('deg'), levelWidth: () => 3, minNodeSpacing: 28 });
    return base;
  }

  function hasLayout(name) {
    try { cytoscape({ headless: true }).layout({ name }); return true; } catch (e) { return false; }
  }

  function renderGraph() {
    stopSphere();
    if (state.graph.cy) state.graph.cy.destroy();
    const cy = state.graph.cy = cytoscape({
      container: els.cy[0],
      elements: buildElements(),
      style: graphStyle(),
      layout: layoutOptions(false),
      minZoom: 0.15, maxZoom: 4, wheelSensitivity: 0.2,
      // meno pixel da ridisegnare sugli schermi ad alta densità
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      // smartphone: mentre trascini o ingrandisci muove un'immagine del grafo invece di ridisegnarlo
      textureOnViewport: uiMode() === 'mobile', hideEdgesOnViewport: uiMode() === 'mobile',
      boxSelectionEnabled: false, autounselectify: true
    });

    cy.on('tap', 'node', e => {
      const d = e.target.data();
      if (d.isDoc) openReader(d.id, state.query);
      else if (d.term) toggleTagFilter(d.term, true);
    });
    // Sfera: trascina lo sfondo per ruotarla
    cy.on('tapstart', e => { if (e.target === cy && sphere.raf) sphere.drag = { ...e.renderedPosition }; });
    cy.on('tapdrag', e => {
      if (!sphere.drag) return;
      const p = e.renderedPosition;
      sphere.ay += (p.x - sphere.drag.x) * 0.006;
      sphere.ax = Math.max(-1.45, Math.min(1.45, sphere.ax - (p.y - sphere.drag.y) * 0.006));
      sphere.drag = { ...p }; sphere.dirty = true;
    });
    cy.on('tapend', () => { sphere.drag = null; });
    if (state.graph.layout === 'sphere') startSphere(cy);

    cy.on('mouseover', 'node', e => focusNode(e.target, true));
    cy.on('mouseout', 'node', e => focusNode(e.target, false));

    // Il canvas non si ridisegna da solo quando arrivano i webfont
    if (document.fonts) document.fonts.ready.then(() => cy.style(graphStyle()).update());
    $(window).off('resize.sphere').on('resize.sphere', debounce(() => { if (sphere.raf) fitSphere(false); }, 150));

    renderLegend();
    highlightGraph();
    fillBridge(cy);
  }

  function focusNode(node, on) {
    const cy = state.graph.cy; if (!cy || !node || node.empty()) return;
    state.graph.hover = on;                 // la sfera si ferma mentre sei su un nodo
    cy.batch(() => {
      cy.elements().removeClass('dim near focus');
      if (!on) return;
      const hood = node.closedNeighborhood();
      cy.elements().not(hood).addClass('dim');
      hood.addClass('near');
      node.addClass('focus');
    });
    els.cy.css('cursor', on ? 'pointer' : '');
    els.resultsList.find('.is-hover').removeClass('is-hover');
    if (on && node.data('isDoc')) els.resultsList.find(`[data-doc-id="${CSS.escape(node.id())}"]`).addClass('is-hover');
  }

  function highlightGraph() {
    const cy = state.graph.cy; if (!cy) return;
    const active = !!state.query || hasFilters();
    const ids = new Set(state.results.map(r => r.doc.id));
    cy.batch(() => {
      cy.elements().removeClass('faded hit');
      if (!active) return;
      const hits = cy.nodes('.doc').filter(n => ids.has(n.id()));
      hits.addClass('hit');
      const keep = hits.union(hits.connectedEdges().filter(e => e.connectedNodes().every(n => !n.data('isDoc') || ids.has(n.id()))));
      const keepAll = keep.union(keep.connectedNodes().filter(n => !n.data('isDoc')));
      cy.elements().not(keepAll).addClass('faded');
    });
  }

  function renderLegend() {
    els.legend.html(`
      <span class="legend-item"><span class="legend-dot doc"></span>articolo</span>
      <span class="legend-item"><span class="legend-dot topic"></span>argomento</span>
      <span class="legend-item"><span class="legend-dot tag"></span>tag</span>
      <span class="legend-item"><span class="legend-line"></span>collegamento</span>
      ${state.graph.cluster ? '' : '<span class="legend-item"><span class="legend-line dashed"></span>simile</span>'}`);
  }

  // =========================================================================
  // LETTORE
  // =========================================================================
  function openReader(docId, query = '', paraTarget) {
    // Versione Desktop: ogni documento si apre in una finestra sua (vedi os.js)
    if (window.Emeroteca.openOverride) { window.Emeroteca.openOverride(docId, query, paraTarget); return; }
    const doc = state.byId.get(docId);
    if (!doc) return;
    const r = state.reader;
    r.doc = doc; r.query = query || '';
    els.suggestions.hide();

    // Intestazione
    els.readerCrumb.html(`<i class="glyph ${doc.type}" aria-hidden="true"></i>${TYPE_LABEL[doc.type]}${doc.source ? ` <span>·</span> ${escapeHtml(doc.source)}` : ''}`);
    const pages = [...new Set(doc.content.map(p => p.page))];
    els.readerHead.html(`
      ${doc.kicker ? `<p class="reader-kicker">${escapeHtml(doc.kicker)}</p>` : ''}
      <h1 class="reader-title" id="reader-title">${escapeHtml(doc.title)}</h1>
      <div class="reader-sub">
        ${doc.author ? `<span class="reader-author">${escapeHtml(doc.author)}</span>` : ''}
        <span>${escapeHtml(docDate(doc))}</span>
        <span>${plural(doc.content.length, 'paragrafo', 'paragrafi')}</span>
        <span>${pages.length > 1 ? `pp. ${pages[0]}–${pages[pages.length - 1]}` : `p. ${pages[0] ?? 1}`}</span>
        <span class="notranslate" translate="no">${escapeHtml(doc.id)}</span>
        ${doc.scans && doc.scans.length ? `<span title="Foto originali della pagina">scan: ${doc.scans.map(escapeHtml).join(', ')}</span>` : ''}
      </div>
      ${doc.tags.length ? `<div class="reader-tags">${doc.tags.map(t => `<button type="button" class="tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}</div>` : ''}`);

    // Corpo, con separatore a ogni cambio pagina
    let lastPage = null;
    els.readerBody.html(doc.content.map((p, i) => {
      const newPage = p.page !== lastPage; lastPage = p.page;
      return `${newPage ? `<div class="page-break" aria-hidden="true">Pagina ${escapeHtml(p.page)}</div>` : ''}
      <section class="para" id="${escapeHtml(p.id)}" data-index="${i}">
        <span class="para-ref">p.${escapeHtml(p.page)} · §${i + 1}</span>
        <p>${highlight(p.text, r.query)}</p>
      </section>`;
    }).join(''));
    els.paraJump.html(doc.content.map((p, i) => `<option value="${i}">p.${escapeHtml(p.page)} · §${i + 1}</option>`).join(''));

    r.hits = els.readerBody.find('mark').toArray();
    r.hitIndex = -1;
    els.matchNav.prop('hidden', !r.hits.length);

    els.reader.prop('hidden', false);
    $('body').css('overflow', 'hidden');
    els.readerScroll.scrollTop(0);

    // Posizionamento: paragrafo richiesto → primo match in quel paragrafo → primo match
    let paraIndex = typeof paraTarget === 'number' ? paraTarget
      : typeof paraTarget === 'string' ? doc.content.findIndex(p => p.id === paraTarget) : -1;
    if (r.hits.length) {
      let hi = 0;
      if (paraIndex >= 0) {
        const inPara = r.hits.findIndex(m => +$(m).closest('.para').data('index') === paraIndex);
        if (inPara >= 0) hi = inPara;
      }
      setTimeout(() => goToHit(hi), 60);
    } else {
      setTimeout(() => goToPara(Math.max(0, paraIndex), paraIndex >= 0), 60);
    }
    updateMatchCounter();
    setHash(`doc:${doc.id}`);
    setTimeout(() => els.readerClose.trigger('focus'), 80);
  }

  function closeReader() {
    if (els.reader.prop('hidden')) return;
    els.reader.prop('hidden', true);
    $('body').css('overflow', '');
    state.reader.doc = null;
    setHash(state.query ? `search:${encodeURIComponent(state.query)}` : '');
  }

  function goToPara(i, mark = true) {
    const doc = state.reader.doc; if (!doc) return;
    i = Math.max(0, Math.min(doc.content.length - 1, i));
    state.reader.paraIndex = i;
    const $p = els.readerBody.find('.para').removeClass('is-current').eq(i);
    if (mark) $p.addClass('is-current');
    if ($p[0]) $p[0].scrollIntoView({ behavior: 'smooth', block: i === 0 && !mark ? 'start' : 'center' });
    els.paraJump.val(i);
    els.prevPara.prop('disabled', i === 0);
    els.nextPara.prop('disabled', i === doc.content.length - 1);
    els.readerPos.text(`§ ${i + 1} / ${doc.content.length} · p. ${doc.content[i].page}`);
    setHash(`doc:${doc.id}:${doc.content[i].id}`);
  }

  function goToHit(n) {
    const r = state.reader;
    if (!r.hits.length) return;
    r.hitIndex = (n + r.hits.length) % r.hits.length;
    $(r.hits).removeClass('is-current-hit');
    const m = $(r.hits[r.hitIndex]).addClass('is-current-hit');
    const idx = +m.closest('.para').data('index');
    goToPara(idx);
    m[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    updateMatchCounter();
  }

  function updateMatchCounter() {
    const r = state.reader;
    els.matchCounter.text(r.hits.length ? `${Math.max(r.hitIndex, 0) + 1} / ${r.hits.length}` : '');
  }

  // =========================================================================
  // AZIONI
  // =========================================================================
  function setTypeFilter(type) { state.filters.type = type; refresh(); }
  function toggleTagFilter(tag, only) {
    const tags = state.filters.tags;
    if (only) state.filters.tags = tags.length === 1 && tags[0] === tag ? [] : [tag];
    else state.filters.tags = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag];
    refresh();
  }
  function runSearch(q) {
    state.query = q.trim();
    refresh();
    if (!state.reader.doc) setHash(state.query ? `search:${encodeURIComponent(state.query)}` : '');
  }

  // =========================================================================
  // HASH (deep link)
  // =========================================================================
  function setHash(h) {
    const url = location.pathname + location.search + (h ? '#' + h : '');
    history.replaceState(null, '', url);
  }
  function handleHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    if (!hash) return;
    const [action, ...params] = hash.split(':');
    if (action === 'doc' && params[0]) {
      const q = params.slice(2).join(':');
      if (q) { state.query = q; els.search.val(q); refresh(); }
      openReader(params[0], q, params[1] || undefined);
    } else if (action === 'search' && params.length) {
      const q = params.join(':');
      els.search.val(q); runSearch(q);
    } else if (action === 'topic' && params.length) {
      toggleTagFilter(params.join(':'), true);
    }
  }

  // =========================================================================
  // EVENTI
  // =========================================================================
  function bindEvents() {
    // Tema
    els.themeOpts.on('click', function () { setTheme(this.dataset.themeSet); });

    // Ricerca
    const searchLater = debounce(() => runSearch(els.search.val()), 140);
    els.search.on('input', () => { searchLater(); renderSuggestions(); });
    els.search.on('keydown', e => {
      if (e.key === 'ArrowDown' && moveSuggestion(1)) e.preventDefault();
      else if (e.key === 'ArrowUp' && moveSuggestion(-1)) e.preventDefault();
      else if (e.key === 'Enter') {
        e.preventDefault();
        const hl = els.suggestions.find('.is-hl');
        if (hl.length) { hl.trigger('click'); return; }
        runSearch(els.search.val()); els.suggestions.hide();
      } else if (e.key === 'Escape') {
        if (els.suggestions.is(':visible')) els.suggestions.hide();
        else { els.search.val(''); runSearch(''); els.search.trigger('blur'); }
      }
    });
    els.search.on('focus', renderSuggestions);
    els.suggestions.on('mousedown', '.suggestion', function (e) { e.preventDefault(); });
    els.suggestions.on('click', '.suggestion', function () {
      runSearch(els.search.val());
      openReader(this.dataset.docId, state.query, +this.dataset.para);
    });
    $(document).on('mousedown', e => {
      if (!$(e.target).closest('.search').length) els.suggestions.hide();
      if (!$(e.target).closest('.popover-wrap').length) closeTagsPopover();
    });

    // Filtri
    els.typeTabs.on('click', function () { setTypeFilter(this.dataset.type); });
    els.tagsToggle.on('click', () => {
      const open = els.tagsPopover.prop('hidden');
      els.tagsPopover.prop('hidden', !open);
      els.tagsToggle.attr('aria-expanded', String(open));
      if (open) els.tagsSearch.val('').trigger('input').trigger('focus');
    });
    els.tagsSearch.on('input', function () {
      const q = this.value.toLowerCase();
      els.tagsList.find('.tag').each(function () { $(this).prop('hidden', q && !this.dataset.tag.toLowerCase().includes(q)); });
    });
    els.tagsList.on('click', '.tag', function () { toggleTagFilter(this.dataset.tag); });
    els.source.on('change', () => { state.filters.source = els.source.val(); refresh(); });
    els.dateFrom.on('change', () => { state.filters.dateFrom = els.dateFrom.val(); refresh(); });
    els.dateTo.on('change', () => { state.filters.dateTo = els.dateTo.val(); refresh(); });
    els.clear.on('click', () => { state.filters = { type: '', tags: [], source: '', dateFrom: '', dateTo: '' }; refresh(); });

    // Risultati
    els.resultsList.on('click', '.result', function () { openReader(this.dataset.docId, state.query, +this.dataset.para); });
    els.resultsList.on('click', '.result .tag', function (e) { e.stopPropagation(); toggleTagFilter(this.dataset.tag, true); });
    els.resultsList.on('mouseenter', '.result', function () { if (state.graph.cy) focusNode(state.graph.cy.getElementById(this.dataset.docId), true); });
    els.resultsList.on('mouseleave', '.result', function () { if (state.graph.cy) focusNode(state.graph.cy.getElementById(this.dataset.docId), false); });

    // Grafo
    els.showLabels.on('change', () => { state.graph.showLabels = els.showLabels.prop('checked'); state.graph.cy.style(graphStyle()).update(); });
    els.cluster.on('change', () => { state.graph.cluster = els.cluster.prop('checked'); renderGraph(); });
    els.layout.on('change', () => {
      state.graph.layout = els.layout.val();
      if (state.graph.layout === 'sphere') startSphere(state.graph.cy);
      else { stopSphere(); state.graph.cy.layout(layoutOptions(true)).run(); }
    });
    els.fit.on('click', () => {
      if (sphere.raf) fitSphere(true);
      else state.graph.cy?.animate({ fit: { eles: state.graph.cy.elements(), padding: 60 } }, { duration: 300 });
    });

    // Lettore
    els.readerClose.on('click', closeReader);
    els.readerBack.on('click', closeReader);
    els.prevMatch.on('click', () => goToHit(state.reader.hitIndex - 1));
    els.nextMatch.on('click', () => goToHit(state.reader.hitIndex + 1));
    els.prevPara.on('click', () => goToPara(state.reader.paraIndex - 1));
    els.nextPara.on('click', () => goToPara(state.reader.paraIndex + 1));
    els.paraJump.on('change', () => goToPara(+els.paraJump.val()));
    els.readerBody.on('click', '.para', function () { goToPara(+this.dataset.index); });
    els.readerHead.on('click', '.tag', function () { closeReader(); toggleTagFilter(this.dataset.tag, true); });

    // Tastiera globale
    $(document).on('keydown', e => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); els.search.trigger('focus').trigger('select'); return; }
      if (state.reader.doc) {
        if (e.key === 'Escape') { e.preventDefault(); closeReader(); }
        else if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); goToHit(state.reader.hitIndex + (e.shiftKey ? -1 : 1)); }
        else if (!isTyping(e) && (e.key === 'ArrowDown' || e.key === 'j')) { e.preventDefault(); goToPara(state.reader.paraIndex + 1); }
        else if (!isTyping(e) && (e.key === 'ArrowUp' || e.key === 'k')) { e.preventDefault(); goToPara(state.reader.paraIndex - 1); }
        return;
      }
      if (isTyping(e)) return;
      if (e.key === '/') { e.preventDefault(); els.search.trigger('focus'); }
      else if (e.key === 'f') els.fit.trigger('click');
      else if (e.key === 'Escape') closeTagsPopover();
    });

    window.addEventListener('hashchange', handleHash);
  }

  function closeTagsPopover() {
    els.tagsPopover.prop('hidden', true);
    els.tagsToggle.attr('aria-expanded', 'false');
  }

  // Accesso per ask.js
  window.Emeroteca = {
    docs: () => state.documents, open: openReader, setTheme,
    get: id => state.byId.get(id),
    // ricerca su tutto l'archivio, senza i filtri della lista (per Spotlight)
    search: q => (state.fuse ? state.fuse.search(q).slice(0, 8).map(r => ({ doc: r.item, paraIndex: bestParagraph(r.item, q, r.matches) })) : []),
    filter: q => { els.search.val(q); runSearch(q); },
    filterTag: tag => toggleTagFilter(tag, true),
    util: { escapeHtml, highlight, docDate, TYPE_LABEL },
    // chiamata dalle finestre quando cambiano dimensione
    resizeGraph: () => {
      const cy = state.graph.cy; if (!cy) return;
      cy.resize();
      if (sphere.raf) fitSphere(false); else cy.fit(null, 40);
    }
  };

  // =========================================================================
  // INIT
  // =========================================================================
  $(function () {
    cacheElements();
    // Smartphone: grafo leggero (Organico, senza nodi tag) e meno iterazioni
    if (document.documentElement.dataset.ui === 'mobile') {
      state.graph.layout = 'cose-bilkent'; state.graph.cluster = false;
      els.layout.val('cose-bilkent'); els.cluster.prop('checked', false);
    }
    setTheme(getTheme());
    initTranslation();
    bindEvents();
    loadDocuments();
  });

})(jQuery);
