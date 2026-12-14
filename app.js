/* ==========================================================================
   EMEROTECA DIGITALE — App principale (Redesign)
   Split-view: Graph (sinistra) + Results (destra) + Reader Modal
   ========================================================================== */

(() => {
  'use strict';

  // =========================================================================
  // STATE
  // =========================================================================
  const state = {
    documents: [],
    allTags: [],
    allSources: [],
    fuse: null,
    searchResults: [],
    currentView: 'graph', // non usato direttamente, split-view sempre visibile
    filters: {
      type: '',
      tags: [],
      dateFrom: '',
      dateTo: '',
      source: ''
    },
    pagination: { page: 1, perPage: 12 },
    graph: {
      cy: null,
      showLabels: true,
      clusterByTopic: true,
      layout: 'cose-bilkent',
      compoundNodes: new Map() // topic -> parent node id
    },
    reader: {
      currentDoc: null,
      currentParaIndex: 0,
      searchTerm: '',
      matches: [], // array of {paraIndex, indices[]}
      currentMatchIndex: -1
    }
  };

  // =========================================================================
  // DOM CACHE
  // =========================================================================
  const els = {};
  function cacheElements() {
    // Header
    els.themeToggle = $('#theme-toggle');
    els.searchInput = $('#search-input');
    els.searchSuggestions = $('#search-suggestions');
    els.docCountTotal = $('#doc-count-total');
    // Filters
    els.filterPills = $$('.filter-pill');
    els.filterTags = $('#filter-tags');
    els.filterDateFrom = $('#filter-date-from');
    els.filterDateTo = $('#filter-date-to');
    els.filterSource = $('#filter-source');
    els.clearFilters = $('#clear-filters');
    // Graph
    els.cy = $('#cy');
    els.graphShowLabels = $('#graph-show-labels');
    els.graphCluster = $('#graph-cluster');
    els.graphLayout = $('#graph-layout');
    els.graphFit = $('#graph-fit');
    els.graphLegend = $('#graph-legend');
    // Results
    els.resultsTitle = $('#results-title');
    els.resultsCount = $('#results-count');
    els.resultsList = $('#results-list');
    els.resultsEmpty = $('#results-empty');
    els.pagination = $('#pagination');
    // Reader
    els.readerModal = $('#reader-modal');
    els.readerBackdrop = $('.reader-backdrop', els.readerModal);
    els.readerMeta = $('#reader-meta');
    els.readerTitle = $('#reader-title');
    els.readerTags = $('#reader-tags');
    els.readerContent = $('#reader-content');
    els.readerNav = $('#reader-nav');
    els.readerPrevMatch = $('#reader-prev-match');
    els.readerNextMatch = $('#reader-next-match');
    els.readerClose = $('#reader-close');
    els.readerPrevPara = $('#reader-prev-para');
    els.readerNextPara = $('#reader-next-para');
    els.readerParaJump = $('#reader-para-jump');
    els.matchCounter = $('#match-counter');
    // Templates
    els.resultTemplate = $('#result-template')[0];
    els.tagChipTemplate = $('#tag-chip-template')[0];
    els.readerMetaTemplate = $('#reader-meta-template')[0];
  }

  // =========================================================================
  // UTILITIES
  // =========================================================================
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; }

  function getTheme() { return localStorage.getItem('emeroteca-theme') || 'mono'; }
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('emeroteca-theme', theme);
    els.themeToggle.attr('aria-pressed', theme === 'crimson');
    updateGraphColors();
  }

  function truncate(str, len) { return str.length > len ? str.slice(0, len - 1) + '…' : str; }

  // =========================================================================
  // DATA LOADING
  // =========================================================================
  async function loadDocuments() {
    try {
      const resp = await fetch('data/documents.json');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.documents = data.documents || data;
      normalizeDocuments();
      buildIndexes();
      initFuse();
      populateFilters();
      renderGraph();
      updateFooterStats();
      console.log(`[Emeroteca] Caricati ${state.documents.length} documenti`);
    } catch (err) {
      console.error('[Emeroteca] Errore caricamento:', err);
      els.cy.innerHTML = `<div class="error" style="padding:2rem;text-align:center;color:var(--fg-muted)"><p>Impossibile caricare <code>data/documents.json</code></p><p style="font-size:.9rem;margin-top:.5rem">${err.message}</p></div>`;
    }
  }

  function normalizeDocuments() {
    state.documents.forEach((doc, i) => {
      if (!doc.id) doc.id = `doc-${i}`;
      if (!doc.content || !Array.isArray(doc.content)) doc.content = [];
      doc.content.forEach((p, pi) => {
        if (!p.id) p.id = `p-${pi}`;
        if (typeof p.page === 'undefined') p.page = 1;
        if (!p.text) p.text = '';
      });
      if (!doc.links) doc.links = [];
      if (!doc.tags) doc.tags = [];
      if (!doc.topics) doc.topics = [...doc.tags]; // default: topics = tags
      if (doc.date && typeof doc.date === 'string') {
        doc._dateObj = new Date(doc.date + 'T00:00:00');
      }
    });
  }

  function buildIndexes() {
    const tagSet = new Set(), sourceSet = new Set();
    state.documents.forEach(doc => {
      doc.tags.forEach(t => tagSet.add(t));
      if (doc.source) sourceSet.add(doc.source);
    });
    state.allTags = [...tagSet].sort((a,b) => a.localeCompare(b, 'it'));
    state.allSources = [...sourceSet].sort((a,b) => a.localeCompare(b, 'it'));
  }

  function populateFilters() {
    // Tags
    const tagsSel = els.filterTags[0];
    tagsSel.innerHTML = '';
    state.allTags.forEach(tag => {
      const opt = document.createElement('option');
      opt.value = tag; opt.textContent = tag;
      tagsSel.appendChild(opt);
    });
    // Sources
    const srcSel = els.filterSource[0];
    state.allSources.forEach(src => {
      const opt = document.createElement('option');
      opt.value = src; opt.textContent = src;
      srcSel.appendChild(opt);
    });
  }

  // =========================================================================
  // FUSE.JS SEARCH
  // =========================================================================
  function initFuse() {
    const docsForSearch = state.documents.map(doc => ({
      ...doc,
      searchText: [
        doc.title,
        doc.source || '',
        doc.tags.join(' '),
        doc.topics.join(' '),
        doc.content.map(p => p.text).join(' ')
      ].join(' ')
    }));

    state.fuse = new Fuse(docsForSearch, {
      keys: [
        { name: 'title', weight: 3 },
        { name: 'source', weight: 1 },
        { name: 'tags', weight: 2 },
        { name: 'topics', weight: 2 },
        { name: 'content.text', weight: 1 }
      ],
      threshold: 0.35,
      distance: 100,
      minMatchCharLength: 2,
      includeMatches: true,
      includeScore: true,
      ignoreLocation: true,
      findAllMatches: true
    });
  }

  function performSearch(query) {
    if (!query.trim()) return [];
    const results = state.fuse.search(query);
    return results.map(r => ({
      ...r.item,
      score: r.score,
      matches: r.matches
    })).filter(applyFilters);
  }

  function applyFilters(doc) {
    if (state.filters.type && doc.type !== state.filters.type) return false;
    if (state.filters.tags.length && !state.filters.tags.some(t => doc.tags.includes(t))) return false;
    if (state.filters.source && doc.source !== state.filters.source) return false;
    if (state.filters.dateFrom && doc._dateObj && doc._dateObj < new Date(state.filters.dateFrom)) return false;
    if (state.filters.dateTo && doc._dateObj && doc._dateObj > new Date(state.filters.dateTo)) return false;
    return true;
  }

  function buildSnippet(doc, query) {
    let bestPara = null, bestMatch = null;
    if (doc.matches) {
      for (const match of doc.matches) {
        if (match.key === 'content.text' && match.indices) {
          for (const [start, end] of match.indices) {
            let charPos = 0;
            for (const para of doc.content) {
              if (charPos + para.text.length >= start) {
                bestPara = para; bestMatch = { start: start - charPos, end: end - charPos }; break;
              }
              charPos += para.text.length + 1;
            }
            if (bestPara) break;
          }
        }
        if (bestPara) break;
      }
    }
    if (!bestPara && doc.content.length) bestPara = doc.content[0];
    if (!bestPara) return '';

    const text = bestPara.text;
    const terms = query.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    let snippet = escapeHtml(text.substring(0, 280));
    terms.forEach(term => {
      const regex = new RegExp(`(${escapeHtml(term)})`, 'gi');
      snippet = snippet.replace(regex, '<mark>$1</mark>');
    });
    return snippet + (text.length > 280 ? '…' : '');
  }

  // =========================================================================
  // SEARCH UI
  // =========================================================================
  let searchDebounced = debounce(() => {
    const query = els.searchInput.val().trim();
    doSearch(query);
  }, 120);

  let suggestionDebounced = debounce(() => {
    renderSuggestions(els.searchInput.val().trim());
  }, 80);

  function doSearch(query) {
    state.searchResults = query ? performSearch(query) : [];
    state.pagination.page = 1;
    renderResults();
    // Aggiorna grafo: evidenzia nodi risultati
    highlightGraphResults();
  }

  function renderSuggestions(query) {
    if (!query || query.length < 2) { els.searchSuggestions.hide(); return; }
    const results = performSearch(query).slice(0, 6);
    if (!results.length) { els.searchSuggestions.hide(); return; }
    const html = results.map(r => `
      <div class="search-suggestion-item" data-doc-id="${r.id}" role="option">
        <span class="result-type-badge ${r.type}" style="font-size:.6rem;padding:2px 6px;">${r.type}</span>
        <span class="suggestion-title" style="flex:1;min-width:0;">${escapeHtml(r.title)}</span>
        <span class="suggestion-meta">${formatDate(r.date)}</span>
      </div>
    `).join('');
    els.searchSuggestions.html(html).show();
  }

  function renderResults() {
    const { page, perPage } = state.pagination;
    const start = (page - 1) * perPage;
    const end = start + perPage;
    const pageResults = state.searchResults.slice(start, end);

    els.resultsCount.textContent = `${state.searchResults.length} risultato${state.searchResults.length !== 1 ? 'i' : ''}`;
    els.resultsTitle.textContent = state.lastQuery ? `Risultati per "${state.lastQuery}"` : 'Risultati';

    const list = els.resultsList[0];
    list.innerHTML = '';

    if (pageResults.length === 0) {
      els.resultsEmpty.style.display = 'flex';
    } else {
      els.resultsEmpty.style.display = 'none';
      pageResults.forEach((doc, idx) => {
        const clone = els.resultTemplate.content.cloneNode(true);
        const card = clone.querySelector('.result-card');
        card.dataset.docId = doc.id;
        card.dataset.resultIndex = start + idx;
        card.tabIndex = 0;

        clone.querySelector('.result-type-badge').textContent = doc.type;
        clone.querySelector('.result-type-badge').classList.add(doc.type);
        clone.querySelector('.result-card-title').textContent = doc.title;
        clone.querySelector('.result-card-date').textContent = formatDate(doc.date);
        clone.querySelector('.result-card-date').dateTime = doc.date || '';
        clone.querySelector('.result-card-source').textContent = doc.source || '—';
        clone.querySelector('.result-card-snippet').innerHTML = buildSnippet(doc, state.lastQuery);

        const tagsEl = clone.querySelector('.result-card-tags');
        doc.tags.forEach(tag => {
          const tc = els.tagChipTemplate.content.cloneNode(true);
          tc.querySelector('.tag-chip').textContent = tag;
          tagsEl.appendChild(tc);
        });
        list.appendChild(clone);
      });
    }
    renderPagination();
  }

  function renderPagination() {
    const { page, perPage } = state.pagination;
    const totalPages = Math.ceil(state.searchResults.length / perPage);
    const pag = els.pagination[0];
    pag.innerHTML = '';
    if (totalPages <= 1) return;

    const maxVisible = 5;
    let start = Math.max(1, page - Math.floor(maxVisible / 2));
    let end = Math.min(totalPages, start + maxVisible - 1);
    if (end - start + 1 < maxVisible) start = Math.max(1, end - maxVisible + 1);

    const addBtn = (p, label, disabled = false, active = false) => {
      const btn = document.createElement('button');
      btn.className = 'page-btn' + (active ? ' active' : '') + (disabled ? ' disabled' : '');
      btn.textContent = label; btn.disabled = disabled;
      if (!disabled) btn.onclick = () => { state.pagination.page = p; renderResults(); };
      pag.appendChild(btn);
    };

    addBtn(1, '«', page === 1);
    if (start > 1) addBtn(start - 1, '…', true);
    for (let p = start; p <= end; p++) addBtn(p, p, false, p === page);
    if (end < totalPages) addBtn(end + 1, '…', true);
    addBtn(totalPages, '»', page === totalPages);
  }

  // =========================================================================
  // GRAPH (CYTOSCAPE) — con Compound Nodes per topic
  // =========================================================================
  function renderGraph() {
    const container = els.cy[0];
    container.innerHTML = '';
    const cy = (state.graph.cy = cytoscape({
      container,
      elements: buildGraphElements(),
      style: graphStylesheet(),
      layout: { name: state.graph.layout, animate: true, fit: true, padding: 30 },
      boxSelectionEnabled: false,
      autounselectify: true,
      minZoom: 0.08, maxZoom: 3,
      wheelSensitivity: 0.15
    }));

    // Events
    cy.on('tap', 'node', e => {
      const node = e.target;
      if (node.data().isDoc) {
        openReader(node.id(), state.lastQuery);
      } else if (node.data().isTopic) {
        filterByTopic(node.data().topic);
      }
    });
    cy.on('tap', e => { if (e.target === cy) { cy.elements().unselect(); clearResultsHighlight(); } });
    cy.on('cxttap', 'node', e => { e.target.select(); }); // right-click per selezionare compound

    // Keyboard
    cy.on('keydown', e => {
      if (e.key === 'f') { els.graphFit.click(); }
      if (e.key === 'Escape') { cy.elements().unselect(); closeReader(); }
    });

    updateGraphOptions();
    renderLegend();
  }

  function buildGraphElements() {
    const elements = [];
    const topicCounts = {};
    state.documents.forEach(doc => {
      doc.topics.forEach(t => topicCounts[t] = (topicCounts[t] || 0) + 1);
    });

    // 1. Compound nodes (parent) per topic con ≥2 documenti
    const validTopics = Object.entries(topicCounts).filter(([,c]) => c >= 2).map(([t]) => t);
    validTopics.forEach(topic => {
      const parentId = `topic-${topic.replace(/[^a-z0-9]/gi, '-')}`;
      state.graph.compoundNodes.set(topic, parentId);
      elements.push({
        data: { id: parentId, label: topic, topic, count: topicCounts[topic], isCompound: true },
        classes: 'topic-compound'
      });
    });

    // 2. Type nodes (4 fissi)
    const typeNodes = ['giornale', 'libro', 'appunti', 'altro'];
    typeNodes.forEach(type => {
      const count = state.documents.filter(d => d.type === type).length;
      if (count === 0) return;
      elements.push({
        data: { id: `type-${type}`, label: type.charAt(0).toUpperCase() + type.slice(1), type, count, isType: true },
        classes: `type-node type-${type}`
      });
    });

    // 3. Document nodes
    state.documents.forEach(doc => {
      const classes = `doc-node type-${doc.type} shape-${getShapeForType(doc.type)}`;
      elements.push({
        data: {
          id: doc.id,
          label: truncate(doc.title, 28),
          fullTitle: doc.title,
          type: doc.type,
          date: doc.date,
          source: doc.source,
          tags: doc.tags,
          topics: doc.topics,
          isDoc: true
        },
        classes,
        // parent: topic compound se cluster attivo e topic valido
        // (assegnato dopo se cluster attivo)
      });
    });

    // 4. Edges: doc -> type
    state.documents.forEach(doc => {
      elements.push({ data: { source: doc.id, target: `type-${doc.type}`, type: 'type' }, classes: 'edge-type' });
    });

    // 5. Edges: doc -> topic (compound parent)
    if (state.graph.clusterByTopic) {
      state.documents.forEach(doc => {
        doc.topics.forEach(topic => {
          const parentId = state.graph.compoundNodes.get(topic);
          if (parentId) {
            // Il nodo doc sarà child del compound via 'parent' in data
            // Cytoscape gestisce compound via data.parent
            // Lo impostiamo dopo aver creato tutti i nodi
          }
        });
      });
    }

    // 6. Manual links
    state.documents.forEach(doc => {
      (doc.links || []).forEach(link => {
        if (state.documents.some(d => d.id === link.target)) {
          elements.push({
            data: { source: doc.id, target: link.target, type: 'link', linkType: link.type || 'relazione' },
            classes: `edge-link edge-${link.type || 'relazione'}`
          });
        }
      });
    });

    // 7. Auto-similarity (Jaccard ≥ 0.3)
    for (let i = 0; i < state.documents.length; i++) {
      for (let j = i + 1; j < state.documents.length; j++) {
        const a = state.documents[i], b = state.documents[j];
        const tagsA = new Set(a.tags), tagsB = new Set(b.tags);
        const inter = [...tagsA].filter(t => tagsB.has(t)).length;
        const union = new Set([...tagsA, ...tagsB]).size;
        const jaccard = union > 0 ? inter / union : 0;
        if (jaccard >= 0.3) {
          elements.push({
            data: { source: a.id, target: b.id, type: 'similarity', weight: jaccard },
            classes: 'edge-similarity'
          });
        }
      }
    }

    // Imposta parent per compound nodes (dopo aver creato tutti i nodi)
    if (state.graph.clusterByTopic) {
      elements.forEach(el => {
        if (el.data && el.data.isDoc) {
          const doc = state.documents.find(d => d.id === el.data.id);
          if (doc) {
            for (const topic of doc.topics) {
              const parentId = state.graph.compoundNodes.get(topic);
              if (parentId) { el.data.parent = parentId; break; } // primo topic valido
            }
          }
        }
      });
    }

    return elements;
  }

  function getShapeForType(type) {
    switch (type) {
      case 'giornale': return 'square';
      case 'libro': return 'ellipse'; // circle-like
      case 'appunti': return 'diamond';
      default: return 'hexagon';
    }
  }

  function graphStylesheet() {
    const shapes = {
      square: 'rectangle',
      ellipse: 'ellipse',
      diamond: 'diamond',
      hexagon: 'hexagon'
    };

    const baseNode = {
      'label': 'data(label)',
      'text-valign': 'center', 'text-halign': 'center',
      'font-size': '10px', 'font-family': 'Inter',
      'color': 'var(--fg-primary)',
      'text-outline-width': 2, 'text-outline-color': 'var(--bg-deep)',
      'background-color': 'var(--bg-elevated)',
      'border-width': 1.5, 'border-color': 'var(--border)',
      'width': 'label', 'height': 'label', 'padding': '8px 12px',
      'shape': 'round-rectangle', 'overlay-padding': 6, 'z-index': 10
    };

    return [
      // Base node
      { selector: 'node', style: baseNode },
      { selector: 'node:selected', style: { 'border-width': 3, 'border-color': 'var(--accent)', 'z-index': 100 }},
      { selector: 'node:parent', style: { 'background-color': 'var(--compound-bg)', 'border-color': 'var(--compound-border)', 'border-width': 1.5, 'border-style': 'dashed', 'shape': 'round-rectangle', 'padding': '20px', 'font-weight': 600, 'font-size': '11px', 'text-opacity': 0.9 }},
      { selector: 'node:parent:selected', style: { 'border-style': 'solid', 'border-width': 2.5, 'border-color': 'var(--accent)' }},

      // Type nodes
      { selector: '.type-node', style: { 'font-weight': 700, 'font-size': '12px', 'background-color': 'var(--bg-base)', 'border-width': 2, 'padding': '10px 16px' }},
      { selector: '.type-giornale', style: { 'border-color': 'var(--type-giornale-bg)', 'background-color': 'var(--type-giornale-bg)', 'color': 'var(--type-giornale-fg)' }},
      { selector: '.type-libro', style: { 'border-color': 'var(--type-libro-bg)', 'background-color': 'var(--type-libro-bg)', 'color': 'var(--type-libro-fg)' }},
      { selector: '.type-appunti', style: { 'border-color': 'var(--type-appunti-bg)', 'background-color': 'var(--type-appunti-bg)', 'color': 'var(--type-appunti-fg)' }},
      { selector: '.type-altro', style: { 'border-color': 'var(--type-altro-bg)', 'background-color': 'var(--type-altro-bg)', 'color': 'var(--type-altro-fg)' }},

      // Topic compound
      { selector: '.topic-compound', style: { 'background-color': 'var(--compound-bg)', 'border-color': 'var(--compound-border)', 'border-width': 1.5, 'border-style': 'dashed', 'shape': 'round-rectangle', 'padding': '20px', 'font-weight': 600, 'font-size': '11px', 'text-opacity': 0.9 }},

      // Doc nodes - forme diverse per mono, colori per crimson
      { selector: '.doc-node', style: { 'font-size': '9px', 'width': 140, 'height': 36, 'padding': '6px 10px', 'shape': 'round-rectangle' }},
      { selector: '.doc-node.shape-square', style: { 'shape': 'rectangle', 'border-radius': '2px' }},
      { selector: '.doc-node.shape-ellipse', style: { 'shape': 'ellipse' }},
      { selector: '.doc-node.shape-diamond', style: { 'shape': 'diamond' }},
      { selector: '.doc-node.shape-hexagon', style: { 'shape': 'hexagon' }},
      // Colori per tipo (soprascrivono forma in crimson)
      { selector: '.doc-node.type-giornale', style: { 'background-color': 'var(--type-giornale-bg)', 'border-color': 'var(--type-giornale-bg)', 'color': 'var(--type-giornale-fg)', 'border-width': 2 }},
      { selector: '.doc-node.type-libro', style: { 'background-color': 'var(--type-libro-bg)', 'border-color': 'var(--type-libro-bg)', 'color': 'var(--type-libro-fg)', 'border-width': 2 }},
      { selector: '.doc-node.type-appunti', style: { 'background-color': 'var(--type-appunti-bg)', 'border-color': 'var(--type-appunti-bg)', 'color': 'var(--type-appunti-fg)', 'border-width': 2 }},
      { selector: '.doc-node.type-altro', style: { 'background-color': 'var(--type-altro-bg)', 'border-color': 'var(--type-altro-bg)', 'color': 'var(--type-altro-fg)', 'border-width': 2 }},

      // Edges
      { selector: 'edge', style: { 'width': 1, 'line-color': 'var(--border)', 'opacity': 0.5, 'curve-style': 'bezier', 'z-index': 1, 'target-arrow-shape': 'none' }},
      { selector: '.edge-type', style: { 'width': 1, 'line-color': 'var(--fg-subtle)', 'opacity': 0.3, 'line-style': 'dotted' }},
      { selector: '.edge-link', style: { 'width': 2, 'opacity': 0.9, 'target-arrow-shape': 'triangle', 'target-arrow-fill': 'filled' }},
      { selector: '.edge-riferimento', style: { 'line-color': 'var(--link-riferimento)', 'target-arrow-color': 'var(--link-riferimento)' }},
      { selector: '.edge-argomento', style: { 'line-color': 'var(--link-argomento)', 'target-arrow-color': 'var(--link-argomento)', 'target-arrow-shape': 'vee' }},
      { selector: '.edge-relazione', style: { 'line-color': 'var(--link-relazione)', 'target-arrow-color': 'var(--link-relazione)', 'target-arrow-shape': 'circle' }},
      { selector: '.edge-similarity', style: { 'width': 'mapData(weight, 0.3, 1, 0.5, 2)', 'line-color': 'var(--accent)', 'opacity': 'mapData(weight, 0.3, 1, 0.2, 0.6)', 'line-style': 'dashed' }},
    ];
  }

  function renderLegend() {
    const items = [
      { label: 'Giornali', class: 'shape-square', bg: 'var(--type-giornale-bg)', fg: 'var(--type-giornale-fg)' },
      { label: 'Libri', class: 'shape-ellipse', bg: 'var(--type-libro-bg)', fg: 'var(--type-libro-fg)' },
      { label: 'Appunti', class: 'shape-diamond', bg: 'var(--type-appunti-bg)', fg: 'var(--type-appunti-fg)' },
      { label: 'Altro', class: 'shape-hexagon', bg: 'var(--type-altro-bg)', fg: 'var(--type-altro-fg)' },
      { label: 'Argomento (cluster)', class: 'dashed', bg: 'var(--compound-border)', isDashed: true },
      { label: 'Riferimento', class: 'line', bg: 'var(--link-riferimento)', isLine: true, arrow: 'triangle' },
      { label: 'Argomento', class: 'line', bg: 'var(--link-argomento)', isLine: true, arrow: 'vee' },
      { label: 'Relazione', class: 'line', bg: 'var(--link-relazione)', isLine: true, arrow: 'circle' },
      { label: 'Similitudine (auto)', class: 'line', bg: 'var(--accent)', isLine: true, isDashed: true }
    ];
    els.graphLegend.html(items.map(item => `
      <span class="legend-item">
        <span class="legend-swatch ${item.class || ''}" style="${item.isLine ? 'width:24px;height:2px;border-radius:1px;' : ''} background: ${item.isDashed ? 'repeating-linear-gradient(90deg,'+item.bg+','+item.bg+' 4px,transparent 4px,transparent 8px)' : item.bg}; ${item.arrow ? '' : ''}"></span>
        ${escapeHtml(item.label)}
      </span>
    `).join(''));
  }

  function updateGraphOptions() {
    const cy = state.graph.cy; if (!cy) return;
    // Labels
    cy.nodes().style('label', state.graph.showLabels ? 'data(label)' : '');
    cy.nodes(':parent').style('label', state.graph.showLabels ? 'data(label)' : '');
    // Layout
    if (cy.layout() && cy.layout().name !== state.graph.layout) {
      cy.layout({ name: state.graph.layout, animate: true, fit: true, padding: 30 }).run();
    }
  }

  function updateGraphColors() {
    const cy = state.graph.cy; if (!cy) return;
    cy.style(graphStylesheet()).update();
  }

  function highlightGraphResults() {
    const cy = state.graph.cy; if (!cy) return;
    const resultIds = new Set(state.searchResults.map(r => r.id));
    cy.nodes().forEach(n => {
      if (n.data().isDoc) {
        if (resultIds.has(n.id())) {
          n.addClass('highlighted-result');
        } else {
          n.removeClass('highlighted-result');
        }
      }
    });
    // Aggiungi stile dinamico per highlighted
    if (!document.getElementById('graph-highlight-style')) {
      const style = document.createElement('style');
      style.id = 'graph-highlight-style';
      style.textContent = `
        .highlighted-result { border-width: 3px !important; border-color: var(--accent) !important; box-shadow: 0 0 12px var(--accent); z-index: 50; }
      `;
      document.head.appendChild(style);
    }
  }

  function clearResultsHighlight() {
    const cy = state.graph.cy; if (!cy) return;
    cy.nodes().removeClass('highlighted-result');
  }

  function filterByTopic(topic) {
    state.filters.tags = [topic];
    els.filterTags.val([topic]);
    doSearch(state.lastQuery || '');
  }

  // =========================================================================
  // READER MODAL
  // =========================================================================
  function openReader(docId, searchTerm = '') {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc) return;
    state.reader.currentDoc = doc;
    state.reader.currentParaIndex = 0;
    state.reader.searchTerm = searchTerm;
    state.reader.matches = [];
    state.reader.currentMatchIndex = -1;

    renderReaderMeta(doc);
    renderReaderContent(doc, searchTerm);
    renderReaderNav(doc);
    findMatches(doc, searchTerm);
    updateMatchCounter();

    els.readerModal.hidden = false;
    document.body.style.overflow = 'hidden';
    // Focus per keyboard
    setTimeout(() => els.readerClose[0].focus(), 50);
    // Scroll al primo match
    if (state.reader.matches.length > 0) {
      state.reader.currentMatchIndex = 0;
      scrollToMatch(0);
    }
  }

  function closeReader() {
    els.readerModal.hidden = true;
    document.body.style.overflow = '';
    state.reader.currentDoc = null;
    clearResultsHighlight();
    // Rimuovi highlight dai paragrafi
    $$('.reader-paragraph.current-match').forEach(el => el.classList.remove('current-match'));
  }

  function renderReaderMeta(doc) {
    const clone = els.readerMetaTemplate.content.cloneNode(true);
    clone.querySelector('.reader-type-badge').textContent = doc.type;
    clone.querySelector('.reader-type-badge').classList.add(doc.type);
    clone.querySelector('.reader-date').textContent = formatDate(doc.date);
    clone.querySelector('.reader-date').dateTime = doc.date || '';
    clone.querySelector('.reader-source').textContent = doc.source || '—';
    clone.querySelector('.reader-title').textContent = doc.title;
    const tagsEl = clone.querySelector('.reader-tags');
    doc.tags.forEach(tag => {
      const tc = els.tagChipTemplate.content.cloneNode(true);
      tc.querySelector('.tag-chip').textContent = tag;
      tagsEl.appendChild(tc);
    });
    els.readerMeta.innerHTML = '';
    els.readerMeta.appendChild(clone);
  }

  function renderReaderContent(doc, searchTerm) {
    const terms = searchTerm.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    const html = doc.content.map((para, i) => `
      <section class="reader-paragraph" id="${para.id}" data-index="${i}" data-page="${para.page}">
        <span class="para-num">p. ${para.page} · §${i + 1} · ${para.id}</span>
        <div class="para-text">${highlightText(escapeHtml(para.text), terms)}</div>
      </section>
    `).join('');
    els.readerContent.innerHTML = html;
  }

  function highlightText(html, terms) {
    terms.forEach(term => {
      const regex = new RegExp(`(${escapeHtml(term)})`, 'gi');
      html = html.replace(regex, '<mark>$1</mark>');
    });
    return html;
  }

  function renderReaderNav(doc) {
    const total = doc.content.length;
    const jump = els.readerParaJump[0];
    jump.innerHTML = doc.content.map((p, i) => `
      <option value="${i}">p.${p.page} §${i+1}</option>
    `).join('');
    jump.value = 0;
    updateNavButtons(0, total);
  }

  function updateNavButtons(current, total) {
    els.readerPrevPara.prop('disabled', current === 0);
    els.readerNextPara.prop('disabled', current === total - 1);
    els.readerPrevMatch.prop('disabled', state.reader.matches.length === 0);
    els.readerNextMatch.prop('disabled', state.reader.matches.length === 0);
  }

  function findMatches(doc, searchTerm) {
    if (!searchTerm) return;
    const terms = searchTerm.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    state.reader.matches = [];
    doc.content.forEach((para, pi) => {
      const text = para.text.toLowerCase();
      terms.forEach(term => {
        let idx = text.indexOf(term);
        while (idx !== -1) {
          state.reader.matches.push({ paraIndex: pi, start: idx, end: idx + term.length, term });
          idx = text.indexOf(term, idx + 1);
        }
      });
    });
    // Sort by paragraph then position
    state.reader.matches.sort((a,b) => a.paraIndex - b.paraIndex || a.start - b.start);
  }

  function scrollToMatch(matchIdx) {
    if (matchIdx < 0 || matchIdx >= state.reader.matches.length) return;
    const match = state.reader.matches[matchIdx];
    const paraEl = $(`.reader-paragraph[data-index="${match.paraIndex}"]`, els.readerContent);
    if (paraEl) {
      // Rimuovi highlight precedente
      $$('.reader-paragraph.current-match').forEach(el => el.classList.remove('current-match'));
      // Aggiungi highlight
      paraEl.classList.add('current-match');
      paraEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      state.reader.currentParaIndex = match.paraIndex;
      els.readerParaJump.val(match.paraIndex);
      updateNavButtons(match.paraIndex, state.reader.currentDoc.content.length);
    }
  }

  function updateMatchCounter() {
    const { matches, currentMatchIndex } = state.reader;
    if (matches.length === 0) {
      els.matchCounter.textContent = '—';
    } else {
      els.matchCounter.textContent = `${currentMatchIndex + 1} / ${matches.length}`;
    }
  }

  // Reader Navigation
  function navigateMatch(delta) {
    const { matches, currentMatchIndex } = state.reader;
    if (matches.length === 0) return;
    let newIdx = currentMatchIndex + delta;
    if (newIdx < 0) newIdx = matches.length - 1;
    if (newIdx >= matches.length) newIdx = 0;
    state.reader.currentMatchIndex = newIdx;
    scrollToMatch(newIdx);
    updateMatchCounter();
  }

  function navigatePara(delta) {
    const doc = state.reader.currentDoc; if (!doc) return;
    const newIdx = state.reader.currentParaIndex + delta;
    if (newIdx < 0 || newIdx >= doc.content.length) return;
    state.reader.currentParaIndex = newIdx;
    // Rimuovi highlight match
    $$('.reader-paragraph.current-match').forEach(el => el.classList.remove('current-match'));
    // Highlight paragrafo corrente
    const paraEl = $(`.reader-paragraph[data-index="${newIdx}"]`, els.readerContent);
    if (paraEl) {
      paraEl.classList.add('current-match');
      paraEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    els.readerParaJump.val(newIdx);
    updateNavButtons(newIdx, doc.content.length);
  }

  function jumpToPara(index) {
    navigatePara(index - state.reader.currentParaIndex);
  }

  // =========================================================================
  // FOOTER STATS
  // =========================================================================
  function updateFooterStats() {
    const totalParas = state.documents.reduce((sum, d) => sum + d.content.length, 0);
    els.docCountTotal.textContent = state.documents.length.toLocaleString('it-IT');
    // Potremmo aggiungere paragrafi totali se vogliamo
  }

  // =========================================================================
  // EVENT BINDINGS
  // =========================================================================
  function bindEvents() {
    // Theme
    els.themeToggle.on('click', () => setTheme(getTheme() === 'crimson' ? 'mono' : 'crimson'));
    $(document).on('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 't') { e.preventDefault(); els.themeToggle.click(); } });

    // Search input
    els.searchInput.on('input', () => {
      searchDebounced();
      suggestionDebounced();
    });
    els.searchInput.on('keydown', e => {
      if (e.key === 'Escape') { els.searchInput.val('').blur(); doSearch(''); els.searchSuggestions.hide(); }
      if (e.key === 'Enter') { e.preventDefault(); doSearch(els.searchInput.val().trim()); els.searchSuggestions.hide(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); highlightNextSuggestion(1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); highlightNextSuggestion(-1); }
    });
    // Focus search with Cmd+K
    $(document).on('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); els.searchInput.focus(); } });

    // Suggestions delegation
    els.searchSuggestions.on('click', '.search-suggestion-item', function() {
      const docId = this.dataset.docId;
      els.searchInput.val('');
      doSearch('');
      els.searchSuggestions.hide();
      openReader(docId, state.lastQuery);
    });

    // Filter pills (type)
    els.filterPills.forEach(btn => {
      btn.addEventListener('click', () => {
        els.filterPills.forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('active'); btn.setAttribute('aria-pressed', 'true');
        state.filters.type = btn.dataset.type;
        doSearch(state.lastQuery);
      });
    });

    // Filter tags
    els.filterTags.on('change', () => {
      state.filters.tags = els.filterTags.val() || [];
      doSearch(state.lastQuery);
    });

    // Filter date
    els.filterDateFrom.on('change', () => { state.filters.dateFrom = els.filterDateFrom.val(); doSearch(state.lastQuery); });
    els.filterDateTo.on('change', () => { state.filters.dateTo = els.filterDateTo.val(); doSearch(state.lastQuery); });

    // Filter source
    els.filterSource.on('change', () => { state.filters.source = els.filterSource.val(); doSearch(state.lastQuery); });

    // Clear filters
    els.clearFilters.on('click', () => {
      state.filters = { type: '', tags: [], dateFrom: '', dateTo: '', source: '' };
      els.filterPills.forEach(b => { b.classList.toggle('active', b.dataset.type === ''); b.setAttribute('aria-pressed', b.dataset.type === ''); });
      els.filterTags.val([]);
      els.filterDateFrom.val('');
      els.filterDateTo.val('');
      els.filterSource.val('');
      doSearch(state.lastQuery);
    });

    // Result cards delegation
    els.resultsList.on('click', '.result-card', function() {
      const docId = this.dataset.docId;
      const resultIndex = +this.dataset.resultIndex;
      const doc = state.searchResults[resultIndex];
      openReader(docId, state.lastQuery);
    });
    els.resultsList.on('keydown', '.result-card', function(e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.click(); }
    });

    // Graph controls
    els.graphShowLabels.on('change', () => { state.graph.showLabels = els.graphShowLabels.prop('checked'); updateGraphOptions(); });
    els.graphCluster.on('change', () => { state.graph.clusterByTopic = els.graphCluster.prop('checked'); renderGraph(); highlightGraphResults(); });
    els.graphLayout.on('change', () => { state.graph.layout = els.graphLayout.val(); updateGraphOptions(); });
    els.graphFit.on('click', () => { state.graph.cy?.fit(null, 30); });

    // Reader
    els.readerClose.on('click', closeReader);
    els.readerBackdrop.on('click', closeReader);
    els.readerPrevMatch.on('click', () => navigateMatch(-1));
    els.readerNextMatch.on('click', () => navigateMatch(1));
    els.readerPrevPara.on('click', () => navigatePara(-1));
    els.readerNextPara.on('click', () => navigatePara(1));
    els.readerParaJump.on('change', e => jumpToPara(+e.target.value));

    // Keyboard in reader
    $(document).on('keydown', e => {
      if (els.readerModal.hidden) return;
      if (e.key === 'Escape') { closeReader(); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'g') { e.preventDefault(); navigateMatch(e.shiftKey ? -1 : 1); }
      if (e.key === 'ArrowLeft' && e.altKey) { e.preventDefault(); navigatePara(-1); }
      if (e.key === 'ArrowRight' && e.altKey) { e.preventDefault(); navigatePara(1); }
    });

    // Click paragraph in reader per navigazione
    els.readerContent.on('click', '.reader-paragraph', function() {
      const idx = +this.dataset.index;
      if (idx !== state.reader.currentParaIndex) {
        $$('.reader-paragraph.current-match').forEach(el => el.classList.remove('current-match'));
        this.classList.add('current-match');
        state.reader.currentParaIndex = idx;
        els.readerParaJump.val(idx);
        updateNavButtons(idx, state.reader.currentDoc.content.length);
      }
    });
  }

  let suggestionHighlighted = -1;
  function highlightNextSuggestion(dir) {
    const items = $$('.search-suggestion-item', els.searchSuggestions[0]);
    if (!items.length) return;
    suggestionHighlighted = (suggestionHighlighted + dir + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle('highlighted', i === suggestionHighlighted));
    items[suggestionHighlighted].scrollIntoView({ block: 'nearest' });
  }

  // =========================================================================
  // HASH ROUTING (deep linking)
  // =========================================================================
  function handleHash() {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const [action, ...params] = hash.split(':');
    if (action === 'doc' && params[0]) {
      openReader(params[0], params[2] || '');
    } else if (action === 'search' && params[0]) {
      const q = decodeURIComponent(params[0]);
      els.searchInput.val(q);
      doSearch(q);
    } else if (action === 'topic' && params[0]) {
      filterByTopic(decodeURIComponent(params[0]));
    }
  }

  function updateHash(action, ...params) {
    window.location.hash = `${action}:${params.join(':')}`;
  }

  // Override openReader per hash
  const originalOpenReader = openReader;
  window.openReader = function(docId, searchTerm) {
    originalOpenReader(docId, searchTerm);
    updateHash('doc', docId, '', searchTerm || '');
  };

  window.addEventListener('hashchange', handleHash);

  // =========================================================================
  // INIT
  // =========================================================================
  function init() {
    cacheElements();
    setTheme(getTheme());
    bindEvents();
    loadDocuments();
    handleHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
