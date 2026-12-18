/* Emeroteca OS: finestre in stile macOS, barra dei menu con Dynamic Island, dock e Spotlight.
   Si attiva solo se <html data-ui="desktop"> (vedi modes.js). */
(function ($) {
  'use strict';
  if (document.documentElement.dataset.ui !== 'desktop') return;

  const MENU_H = 30, DOCK_H = 96;
  const app = () => window.Emeroteca;
  const en = () => localStorage.getItem('emeroteca-lang') === 'en';
  const svg = d => `<svg viewBox="0 0 48 48" aria-hidden="true">${d}</svg>`;
  const stroke = d => svg(`<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${d}</g>`);
  const LENS = stroke('<circle cx="21" cy="21" r="11"/><path d="M29.5 29.5L39 39"/>');
  const PALETTE_ICON = svg('<path d="M24 7C14.6 7 7 14.4 7 23.6S14.6 41 23 41c3 0 4-1.8 3.4-3.8-.7-2.4.4-4.6 3.2-4.6h4.6c4 0 6.8-3 6.8-7.6C41 15 33.4 7 24 7z" fill="none" stroke="currentColor" stroke-width="2.6"/><g fill="currentColor"><circle cx="15.5" cy="23" r="2.8"/><circle cx="20" cy="15" r="2.8"/><circle cx="29" cy="15" r="2.8"/><circle cx="33.5" cy="22.5" r="2.8"/></g>');
  const ICONS = {
    graph: svg('<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M14 30L24 14M24 14L36 28M14 30L36 28M14 30L22 38M36 28L22 38"/></g><g fill="currentColor"><circle cx="24" cy="14" r="4.5"/><circle cx="14" cy="30" r="4"/><circle cx="36" cy="28" r="4.5"/><circle cx="22" cy="38" r="3.2"/></g>'),
    // cartella d'archivio (come quella del Mac): i colori seguono la palette (os.css)
    archive: '<svg class="folder" viewBox="0 0 64 56" aria-hidden="true"><path class="f-back" d="M6 9a4 4 0 0 1 4-4h14c2 0 3 1 4 3l1 3h27a4 4 0 0 1 4 4v8H4z"/><path class="f-front" d="M3 17a3 3 0 0 1 3-3h52a3 3 0 0 1 3 3l-2 31a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path class="f-shine" d="M6 15.5h52"/><g class="f-box"><path d="M18 20h28v8H18zM19.5 29.5h25V46h-25z"/></g><rect class="f-slot" x="27" y="32.5" width="10" height="4" rx="2"/></svg>',
    doc: stroke('<path d="M14 8h14l8 8v24H14zM28 8v8h8M19 24h12M19 31h12"/>'),
    libro: stroke('<path d="M24 14c-4-3-10-4-15-3v26c5-1 11 0 15 3 4-3 10-4 15-3V11c-5-1-11 0-15 3zM24 14v26"/>'),
    ask: '<span class="dock-orb"></span>'
  };

  const wins = {};                 // chiave -> finestra
  let z = 100, cascade = 0;

  const $desk = $('<div id="os-desk"></div>').appendTo('body');
  $('body').addClass('os');

  // ------------------------------------------------------------------ barra dei menu
  const $info = $('<div id="os-info" class="os-menu" hidden></div>');
  const $bar = $(`
    <header id="os-menubar" class="notranslate" translate="no">
      <div class="mb-left">
        <button type="button" class="mb-btn" id="mb-info" aria-label="Informazioni sul sito" aria-expanded="false">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.2" fill="currentColor"/></svg>
        </button>
        <strong class="mb-title">Emeroteca OS</strong>
      </div>
      <div class="mb-center">
        <button type="button" id="os-island" aria-label="Dynamic Island" aria-expanded="false">
          <span class="di-dot"></span><span class="di-text"></span>
        </button>
      </div>
      <div class="mb-right"></div>
    </header>`);
  $('body').append($bar, $info);

  const $lens = $(`<button type="button" class="mb-btn" id="mb-spot" aria-label="Cerca (⌘K)" title="Cerca (⌘K)">${LENS}</button>`);
  const $palBtn = $(`<button type="button" class="mb-btn" id="mb-palette" aria-label="Palette colori" title="Palette colori">${PALETTE_ICON}</button>`);
  const $clock = $('<span id="mb-clock" class="mb-clock" aria-label="Ora"></span>');
  $bar.find('.mb-right').append($lens, $('#ask-open'), $palBtn, $('#lang-toggle'), $clock);

  function tick() {
    const it = !en();
    const t = new Intl.DateTimeFormat(it ? 'it-IT' : 'en-GB', {
      timeZone: it ? 'Europe/Rome' : 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(new Date());
    $clock.text((it ? '' : 'UTC ') + t).attr('title', it ? 'Ora di Roma' : 'Tempo coordinato universale');
  }
  tick(); setInterval(tick, 1000);

  $info.html(`
    <h3>Emeroteca OS</h3>
    <p>Archivio di giornali, libri e appunti... Cerca con <kbd>⌘K</kbd> o tramite il pulsante di ricerca nel Dock, apri quanti documenti vuoi, ognuno nella sua finestra, oppure chiedi all'Overview Archivista con l'icona luminosa.</p>
    <p class="mi-count"><span id="mi-docs">0</span> documenti</p>
    <div class="mi-actions">
      <button type="button" id="mi-reopen">Riapri le finestre</button>
      <button type="button" id="mi-classic">Versione classica</button>
    </div>`);
  $('#mb-info').on('click', e => {
    e.stopPropagation();
    $('#mi-docs').text($('#doc-count-total').text());
    const open = $info.prop('hidden');
    $info.prop('hidden', !open); $('#mb-info').attr('aria-expanded', String(open));
  });
  $(document).on('mousedown', e => {
    if (!$(e.target).closest('#os-info, #mb-info').length) { $info.prop('hidden', true); $('#mb-info').attr('aria-expanded', 'false'); }
    if (!$(e.target).closest('#os-island').length) $('#os-island').removeClass('is-open').attr('aria-expanded', 'false');
  });
  $('#mi-classic').on('click', () => window.setUiMode('classic'));
  $('#mi-reopen').on('click', () => { openWin('graph'); openWin('archive'); $info.prop('hidden', true); });

  // ------------------------------------------------------------------ Dynamic Island
  // Per ora mostra cosa sta succedendo; in futuro ospiterà azioni (es. scaricare gli articoli).
  function islandText() {
    const $i = $('#os-island');
    if ($i.hasClass('is-drop') || $i.hasClass('is-flash')) return;
    const busy = $('#ask-panel').hasClass('is-thinking');
    const n = Object.values(wins).filter(w => w.state === 'open' || w.state === 'min').length;
    $i.toggleClass('is-busy', busy);
    $i.find('.di-text').text(busy ? 'L\'Archivista sta lavorando…' : `${n} ${n === 1 ? 'finestra aperta' : 'finestre aperte'} · azioni in arrivo`);
  }
  $('#os-island').on('click', function () {
    const open = !$(this).hasClass('is-open');
    islandText(); $(this).toggleClass('is-open', open).attr('aria-expanded', String(open));
  }).on('mouseenter', islandText);
  new MutationObserver(islandText).observe(document.getElementById('ask-panel'), { attributes: true, attributeFilter: ['class'] });

  // ------------------------------------------------------------------ finestre
  const deskSize = () => ({ w: window.innerWidth, h: window.innerHeight - MENU_H });
  const openKeys = () => Object.keys(wins).filter(k => wins[k].state === 'open').sort((a, b) => wins[a].el.style.zIndex - wins[b].el.style.zIndex);
  const frontKey = () => openKeys().pop();

  function titlebar(key, name) {
    const $t = $(`
      <div class="os-title">
        <span class="os-lights">
          <button type="button" class="os-light close" aria-label="Chiudi"></button>
          <button type="button" class="os-light min" aria-label="Riduci nel dock"></button>
          <button type="button" class="os-light max" aria-label="Schermo intero"></button>
        </span>
        <span class="os-name"></span>
      </div>`);
    $t.find('.os-name').text(name);
    $t.find('.close').on('click', e => { e.stopPropagation(); closeWin(key); });
    $t.find('.min').on('click', e => { e.stopPropagation(); minWin(key); });
    $t.find('.max').on('click', e => { e.stopPropagation(); maxWin(key); });
    $t.on('dblclick', e => { if (!$(e.target).closest('.os-light').length) maxWin(key); });
    return $t;
  }

  function register(key, el, name, opts) {
    const w = Object.assign({ el, name, label: name, icon: ICONS.doc, state: 'closed', max: false, prev: null, item: null, placed: false }, opts);
    wins[key] = w;
    $(el).addClass('os-win').attr('data-win', key).appendTo($desk).css('display', 'none');
    $(el).prepend(titlebar(key, name));
    $(el).on('pointerdown', () => focusWin(key));
    $(el).find('> .os-title').on('pointerdown', e => {
      if ($(e.target).closest('.os-light').length || e.button !== 0) return;
      const r = el.getBoundingClientRect(), dy = e.clientY - r.top;
      let dx = e.clientX - r.left, width = r.width, moved = false, zone = null;
      el.setPointerCapture(e.pointerId);
      const move = ev => {
        if (!moved) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
          moved = true; $(el).addClass('is-dragging'); document.body.classList.add('os-dragging');
          if (w.snap) {                      // staccata dall'ancoraggio: torna alla sua misura, sotto il puntatore
            width = parseFloat(w.prev.w) || width;
            dx = width * Math.min(.9, Math.max(.1, dx / r.width));
            unsnap(w); el.style.width = width + 'px'; el.style.height = w.prev.h;
          }
        }
        const d = deskSize();
        el.style.left = Math.max(-width + 90, Math.min(d.w - 90, ev.clientX - dx)) + 'px';
        el.style.top = Math.max(0, Math.min(d.h - 40, ev.clientY - dy - MENU_H)) + 'px';
        zone = zoneAt(ev.clientX, ev.clientY - MENU_H); showSnap(zone, el);
      };
      const up = () => {
        $(el).removeClass('is-dragging'); document.body.classList.remove('os-dragging');
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        showSnap(null);
        if (zone) snapWin(w, zone, { l: r.left + 'px', t: (r.top - MENU_H) + 'px', w: width + 'px', h: el.style.height });
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
    return w;
  }

  function place(w, rect) {
    if (w.placed) return;
    const r = rect(deskSize());
    Object.assign(w.el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    w.placed = true;
  }

  function focusWin(key) {
    const w = wins[key]; if (!w || w.state !== 'open') return;
    $('.os-win').removeClass('is-front');
    $(w.el).addClass('is-front').css('zIndex', ++z);
    $('.dock-item').removeClass('is-front'); if (w.item) w.item.addClass('is-front');
  }

  function shrinkToDock(w) {
    const item = w.item && w.item[0]; if (!item) return;
    const a = w.el.getBoundingClientRect(), b = item.getBoundingClientRect();
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    w.el.style.transform = `translate(${dx}px, ${dy}px) scale(.06)`; w.el.style.opacity = '0';
  }

  function openWin(key) {
    const w = wins[key]; if (!w) return;
    if (w.state === 'open') { focusWin(key); return; }
    const el = w.el, wasMin = w.state === 'min';
    el.style.display = 'flex';
    ensureDockItem(key);
    if (wasMin) {
      el.style.transition = 'none'; shrinkToDock(w);
      void el.offsetWidth;
      el.style.transition = ''; el.style.transform = ''; el.style.opacity = '';
    } else {
      el.classList.add('is-appearing'); setTimeout(() => el.classList.remove('is-appearing'), 280);
    }
    w.state = 'open';
    if (w.item) w.item.removeClass('is-min');
    focusWin(key); refreshDock();
    if (key === 'graph') setTimeout(() => app().resizeGraph(), 60);
  }

  function focusNext() { const k = frontKey(); if (k) focusWin(k); }

  function minWin(key) {
    const w = wins[key]; if (!w || w.state !== 'open') return;
    w.state = 'min'; shrinkToDock(w);
    setTimeout(() => { if (w.state === 'min') w.el.style.display = 'none'; }, 340);
    $(w.el).removeClass('is-front'); if (w.item) w.item.removeClass('is-front').addClass('is-min');
    focusNext(); refreshDock();
  }

  function closeWin(key) {
    const w = wins[key]; if (!w) return;
    if (w.onClose) { w.onClose(); return; }          // Archivista: chiude anche lo stato dell'app
    hideWin(key);
  }
  function hideWin(key) {
    const w = wins[key]; if (!w || w.state === 'closed') return;
    w.state = 'closed'; w.el.style.display = 'none'; w.el.style.transform = ''; w.el.style.opacity = '';
    $(w.el).removeClass('is-front');
    if (w.persistent) { if (w.item) w.item.removeClass('is-min is-front'); }
    else removeDockItem(key);
    if (w.disposable) { $(w.el).remove(); delete wins[key]; }
    refreshDock(); focusNext();
  }

  // ------------------------------------------------------------------ Snap: ancoraggio e affiancamento
  // bordo sinistro/destro → metà, angoli → quarti, bordo in alto → schermo intero
  const $snap = $('<div id="os-snap" hidden></div>').appendTo($desk);
  function zoneRect(z) {
    const d = deskSize(), H = d.h - DOCK_H + 14, hw = Math.round(d.w / 2), hh = Math.round(H / 2);
    return {
      full: [0, 0, d.w, H], left: [0, 0, hw, H], right: [hw, 0, d.w - hw, H],
      tl: [0, 0, hw, hh], tr: [hw, 0, d.w - hw, hh], bl: [0, hh, hw, H - hh], br: [hw, hh, d.w - hw, H - hh]
    }[z];
  }
  function zoneAt(x, y) {
    const d = deskSize(), E = 14, C = 110;
    if (x <= E) return y < C ? 'tl' : y > d.h - C ? 'bl' : 'left';
    if (x >= d.w - E) return y < C ? 'tr' : y > d.h - C ? 'br' : 'right';
    if (y <= 2) return x < C ? 'tl' : x > d.w - C ? 'tr' : 'full';
    return null;
  }
  const applyRect = (el, [l, t, w, h]) => Object.assign(el.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
  function showSnap(zone, el) {
    $snap.prop('hidden', !zone);
    if (!zone) return;
    applyRect($snap[0], zoneRect(zone)); $snap[0].style.zIndex = el.style.zIndex - 1;
  }
  function morph(el) { el.classList.add('is-morphing'); setTimeout(() => el.classList.remove('is-morphing'), 300); }
  function snapWin(w, zone, from) {
    if (!w.snap) w.prev = from;
    w.snap = zone; w.max = zone === 'full';
    $(w.el).addClass('is-snapped').toggleClass('is-max', w.max);
    morph(w.el); applyRect(w.el, zoneRect(zone));
    setTimeout(() => app().resizeGraph(), 280);
  }
  function unsnap(w) { w.snap = null; w.max = false; $(w.el).removeClass('is-snapped is-max'); }

  function maxWin(key) {
    const w = wins[key]; if (!w || w.state !== 'open') return;
    const el = w.el;
    if (!w.max) { snapWin(w, 'full', { l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height }); return; }
    morph(el); unsnap(w);
    Object.assign(el.style, { left: w.prev.l, top: w.prev.t, width: w.prev.w, height: w.prev.h });
    setTimeout(() => app().resizeGraph(), 280);
  }

  // ------------------------------------------------------------------ dock
  const $dock = $('<nav id="os-dock" class="notranslate" translate="no" aria-label="Dock"><div class="dock-main"></div><span class="dock-sep" hidden></span><div class="dock-extra"></div></nav>').appendTo('body');

  function dockButton(key, label, icon) {
    const $i = $(`<button type="button" class="dock-item" data-k="${key}"><span class="dock-ico">${icon}</span><span class="dock-dot"></span><span class="dock-tip"></span></button>`);
    $i.attr('aria-label', label).find('.dock-tip').text(label);
    return $i;
  }
  dockButton('spotlight', 'Spotlight', LENS).appendTo($dock.find('.dock-main')).on('click', () => openSpotlight());

  function ensureDockItem(key) {
    const w = wins[key];
    if (w.item) return;
    const $i = dockButton(key, w.label, w.icon);
    $i.on('click', () => {
      if (w.state === 'open') focusWin(key);
      else if (w.state === 'min') openWin(key);
      else if (key === 'ask') $('#ask-open').trigger('click');
      else if (w.persistent) openWin(key);
    });
    w.item = $i; (w.persistent ? $dock.find('.dock-main') : $dock.find('.dock-extra')).append($i);
    refreshDock();
  }
  function removeDockItem(key) { const w = wins[key]; if (w.item) { w.item.remove(); w.item = null; } }
  function refreshDock() {
    $dock.find('.dock-sep').prop('hidden', !$dock.find('.dock-extra').children().length);
    Object.values(wins).forEach(w => { if (w.item) w.item.toggleClass('is-open', w.state === 'open' || w.state === 'min'); });
    // con tante finestre le icone si rimpiccioliscono per stare nello schermo
    const n = $dock.find('.dock-item').length;
    $dock[0].style.setProperty('--dock-item', Math.max(24, Math.min(52, Math.floor((window.innerWidth - 90) / n) - 10)) + 'px');
  }

  // ------------------------------------------------------------------ un documento = una finestra
  function openDoc(docId, query = '', paraTarget) {
    const doc = app().get(docId); if (!doc) return;
    const key = 'doc:' + doc.id;
    const paraIndex = typeof paraTarget === 'number' ? paraTarget
      : typeof paraTarget === 'string' ? doc.content.findIndex(p => p.id === paraTarget) : -1;
    let w = wins[key];
    if (w && w.query !== (query || '')) renderDoc(w, doc, query);
    if (!w) {
      const el = $('<div class="doc-win"><div class="os-body"><div class="doc-tools"></div><div class="reader-scroll"><div class="reader-head"></div><article class="reader-body"></article></div></div></div>')[0];
      w = register(key, el, doc.title, { disposable: true, label: doc.title, icon: doc.type === 'libro' ? ICONS.libro : ICONS.doc });
      renderDoc(w, doc, query);
      const n = cascade++ % 7;
      place(w, d => {
        const width = Math.min(720, Math.round(d.w * 0.48)), height = d.h - DOCK_H - 70;
        return { x: Math.max(20, d.w - width - 150 - n * 34), y: 18 + n * 28, w: width, h: height };
      });
    }
    openWin(key);
    history.replaceState(null, '', location.pathname + location.search + '#doc:' + encodeURIComponent(doc.id));
    setTimeout(() => {
      if (w.hits.length) {
        const i = w.hits.findIndex(m => +$(m).closest('.para').data('index') === paraIndex);
        goToHit(w, Math.max(0, i));
      } else if (paraIndex >= 0) goToPara(w, paraIndex);
    }, 340);
  }

  function renderDoc(w, doc, query) {
    const { escapeHtml: h, highlight, docDate, TYPE_LABEL } = app().util;
    const $el = $(w.el);
    w.query = query || '';
    $el.find('.reader-head').html(`
      ${doc.kicker ? `<p class="reader-kicker">${h(doc.kicker)}</p>` : ''}
      <h1 class="reader-title">${h(doc.title)}</h1>
      <div class="reader-sub">
        <span>${h(TYPE_LABEL[doc.type] || '')}</span>
        ${doc.source ? `<span>${h(doc.source)}</span>` : ''}
        ${doc.author ? `<span class="reader-author">${h(doc.author)}</span>` : ''}
        <span>${h(docDate(doc))}</span>
      </div>
      <div class="reader-tags">${doc.tags.map(t => `<button type="button" class="tag" data-tag="${h(t)}">${h(t)}</button>`).join('')}</div>`);
    let page = null;
    $el.find('.reader-body').html(doc.content.map((p, i) => {
      const isNew = p.page !== page; page = p.page;
      return `${isNew ? `<div class="page-break" aria-hidden="true">Pagina ${h(p.page)}</div>` : ''}
        <section class="para" data-index="${i}"><span class="para-ref">p.${h(p.page)} · §${i + 1}</span><p>${highlight(p.text, w.query)}</p></section>`;
    }).join(''));
    w.hits = $el.find('.reader-body mark').toArray(); w.hit = 0;
    $el.find('.doc-tools').html(`
      <button type="button" class="doc-save notranslate" translate="no" title="Metti il PDF sulla scrivania">↓ Scarica</button>
      <span class="doc-query">${w.hits.length ? `«${h(w.query)}»` : ''}</span>
      <span class="doc-match"${w.hits.length ? '' : ' hidden'}>
      <button type="button" class="icon-btn" data-step="-1" aria-label="Occorrenza precedente">↑</button>
      <span class="match-counter"></span>
      <button type="button" class="icon-btn" data-step="1" aria-label="Occorrenza successiva">↓</button></span>`)
      .off('click').on('click', '.doc-save', () => window.EmerotecaDesk.add(doc)).on('click', '[data-step]', function () { goToHit(w, w.hit + +this.dataset.step); });
    $el.find('.reader-head').off('click').on('click', '.tag', function () { openWin('archive'); app().filterTag(this.dataset.tag); });
    $el.find('.reader-body').off('click').on('click', '.para', function () { $el.find('.para').removeClass('is-current'); $(this).addClass('is-current'); });
  }

  // scorre solo il contenuto della finestra (scrollIntoView sposterebbe anche la scrivania)
  function scrollWithin(w, node) {
    const sc = w.el.querySelector('.reader-scroll');
    const a = node.getBoundingClientRect(), b = sc.getBoundingClientRect();
    sc.scrollTo({ top: sc.scrollTop + a.top - b.top - sc.clientHeight / 3, behavior: 'smooth' });
  }
  function goToPara(w, i) {
    const p = $(w.el).find('.para').removeClass('is-current').eq(i).addClass('is-current')[0];
    if (p) scrollWithin(w, p);
  }
  function goToHit(w, n) {
    if (!w.hits.length) return;
    w.hit = (n + w.hits.length) % w.hits.length;
    $(w.hits).removeClass('is-current-hit');
    const m = $(w.hits[w.hit]).addClass('is-current-hit');
    $(w.el).find('.para').removeClass('is-current'); m.closest('.para').addClass('is-current');
    $(w.el).find('.match-counter').text(`${w.hit + 1} / ${w.hits.length}`);
    scrollWithin(w, m[0]);
  }
  app().openOverride = openDoc;

  // ------------------------------------------------------------------ finestra Palette
  function openPalette() {
    if (!wins.palette) {
      const current = document.documentElement.dataset.theme;
      const el = $(`<div class="palette-win"><div class="os-body"><div class="pal-grid">${window.PALETTES.map(p => `
        <button type="button" class="pal" data-id="${p.id}" aria-pressed="${p.id === current}">
          <span class="pal-preview">${p.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>
          <span class="pal-name">${p.name}</span>
        </button>`).join('')}</div></div></div>`)[0];
      const w = register('palette', el, 'Palette colori', { disposable: true, label: 'Palette', icon: PALETTE_ICON });
      $(el).on('click', '.pal', function () {
        app().setTheme(this.dataset.id);
        $(el).find('.pal').attr('aria-pressed', 'false'); $(this).attr('aria-pressed', 'true');
      });
      place(w, d => ({ x: Math.round((d.w - 540) / 2), y: 40, w: 540, h: Math.min(520, d.h - DOCK_H - 60) }));
    }
    openWin('palette');
  }
  $palBtn.on('click', openPalette);

  // ------------------------------------------------------------------ Spotlight
  const $spot = $(`
    <div id="spot" hidden>
      <div class="spot-box" role="dialog" aria-modal="true" aria-label="Spotlight">
        <div class="spot-field">${LENS}<input type="text" id="spot-input" placeholder="Cerca nell'emeroteca…" autocomplete="off" spellcheck="false" aria-label="Cerca"></div>
        <div class="spot-list" role="listbox"></div>
      </div>
    </div>`).appendTo('body');
  const $in = $spot.find('#spot-input'), $list = $spot.find('.spot-list');
  let sel = 0;

  function openSpotlight() { $spot.prop('hidden', false); $in.val('').trigger('focus'); renderSpot(); }
  function closeSpotlight() { $spot.prop('hidden', true); }
  function select(i) {
    const $rows = $list.find('.spot-row');
    if (!$rows.length) return;
    sel = (i + $rows.length) % $rows.length;
    $rows.removeClass('is-sel').attr('aria-selected', 'false').eq(sel).addClass('is-sel').attr('aria-selected', 'true')[0].scrollIntoView({ block: 'nearest' });
  }
  function renderSpot() {
    const q = $in.val().trim();
    if (!q) { $list.empty(); return; }
    const { escapeHtml: h, highlight, docDate, TYPE_LABEL } = app().util;
    const res = app().search(q);
    $list.html(`
      <button type="button" class="spot-row spot-ask" data-act="ask" role="option">
        <span class="dock-orb"></span>
        <span class="spot-main"><strong>Chiedi all'Overview</strong><small>«${h(q)}» — risponde l'Archivista</small></span>
        <kbd>↵</kbd>
      </button>
      ${res.length ? '<div class="spot-group">Documenti</div>' : '<div class="spot-group">Nessun documento trovato</div>'}
      ${res.map(r => {
        const p = r.doc.content[r.paraIndex >= 0 ? r.paraIndex : 0];
        return `<button type="button" class="spot-row" data-act="doc" data-id="${h(r.doc.id)}" data-para="${r.paraIndex}" role="option">
          <span class="spot-ico">${r.doc.type === 'libro' ? ICONS.libro : ICONS.doc}</span>
          <span class="spot-main"><strong>${highlight(r.doc.title, q)}</strong><small>${h(TYPE_LABEL[r.doc.type] || '')} · ${h(r.doc.source || '')} · ${h(docDate(r.doc))}</small><small>${highlight((p ? p.text : '').slice(0, 110), q)}…</small></span>
        </button>`;
      }).join('')}
      <button type="button" class="spot-row spot-all" data-act="all" role="option">
        <span class="spot-ico">${ICONS.archive}</span><span class="spot-main"><strong>Mostra tutti i risultati in Archivio e Graph View</strong></span>
      </button>`);
    select(0);
  }
  $in.on('input', renderSpot);
  $in.on('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); select(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); select(sel - 1); }
    else if (e.key === 'Enter' && !e.originalEvent.isComposing) { e.preventDefault(); $list.find('.spot-row').eq(sel).trigger('click'); }
  });
  $list.on('click', '.spot-row', function () {
    const q = $in.val().trim(), act = this.dataset.act;
    closeSpotlight();
    if (act === 'ask') window.EmerotecaAsk(q);
    else if (act === 'doc') openDoc(this.dataset.id, q, +this.dataset.para);
    else { openWin('archive'); openWin('graph'); app().filter(q); }
  });
  $spot.on('mousedown', e => { if (e.target === $spot[0]) closeSpotlight(); });
  $lens.on('click', openSpotlight);

  // ------------------------------------------------------------------ tastiera (prima dei comandi dell'app)
  window.addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (mod && k === 'k') { stop(); $spot.prop('hidden') ? openSpotlight() : closeSpotlight(); return; }
    if (!$spot.prop('hidden')) { if (e.key === 'Escape') { stop(); closeSpotlight(); } return; }
    const front = wins[frontKey()];
    if (!front || !front.disposable) return;
    if (e.key === 'Escape') { stop(); hideWin(frontKey()); }
    else if (mod && k === 'g' && front.hits) { stop(); goToHit(front, front.hit + (e.shiftKey ? -1 : 1)); }
  }, true);

  // ------------------------------------------------------------------ costruzione
  $(function () {
    const left = d => Math.round(d.w * 0.54);

    const gEl = $('<div></div>')[0];
    const gw = register('graph', gEl, 'Graph View', { persistent: true, icon: ICONS.graph });
    $('<div class="os-body"></div>').appendTo(gEl).append($('.graph'));

    const aEl = $('<div></div>')[0];
    const aw = register('archive', aEl, 'Archivio', { persistent: true, icon: ICONS.archive });
    $('<div class="os-body"></div>').appendTo(aEl).append($('nav.filters'), $('.results'));

    const kw = register('ask', $('.agent-sheet')[0], 'Archivista', { icon: ICONS.ask, onClose: () => $('#ask-close').trigger('click') });

    ensureDockItem('graph'); ensureDockItem('archive');
    place(gw, d => ({ x: 14, y: 14, w: left(d) - 14, h: d.h - DOCK_H - 22 }));
    place(aw, d => ({ x: left(d) + 14, y: 14, w: Math.max(340, d.w - left(d) - 146), h: d.h - DOCK_H - 22 }));
    openWin('graph'); openWin('archive'); focusWin('graph');

    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => app().resizeGraph(), 80); }).observe(gEl);

    // l'app apre/chiude l'Archivista cambiando "hidden" sul contenitore: lo seguo
    const box = document.querySelector('#ask-panel');
    const sync = () => {
      if (!box.hidden) {
        place(kw, d => ({ x: Math.round((d.w - 560) / 2), y: 18, w: 560, h: Math.min(780, d.h - DOCK_H - 26) }));
        if (kw.state === 'open') focusWin('ask'); else openWin('ask');
      } else hideWin('ask');
    };
    new MutationObserver(sync).observe(box, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  });

  $(window).on('resize', () => {
    const d = deskSize();
    refreshDock();
    Object.values(wins).forEach(w => {
      if (w.state === 'closed') return;
      if (w.snap) { applyRect(w.el, zoneRect(w.snap)); return; }
      const r = w.el.getBoundingClientRect();
      if (r.left > d.w - 90) w.el.style.left = Math.max(0, d.w - r.width) + 'px';
      if (r.top - MENU_H > d.h - 40) w.el.style.top = Math.max(0, d.h - 80) + 'px';
    });
  });
})(jQuery);
