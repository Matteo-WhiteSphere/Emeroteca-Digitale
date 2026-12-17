/* Versione Desktop: finestre in stile macOS, barra dei menu e dock.
   Si attiva solo se <html data-ui="desktop"> (vedi modes.js). Riusa gli stessi elementi del sito
   classico: li sposta dentro finestre, non li duplica. */
(function ($) {
  'use strict';
  if (document.documentElement.dataset.ui !== 'desktop') return;

  const MENU_H = 30, DOCK_H = 96;
  const en = () => localStorage.getItem('emeroteca-lang') === 'en';
  const ICONS = {
    graph: '<svg viewBox="0 0 48 48"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M14 30L24 14M24 14L36 28M14 30L36 28M14 30L22 38M36 28L22 38"/></g><g fill="currentColor"><circle cx="24" cy="14" r="4.5"/><circle cx="14" cy="30" r="4"/><circle cx="36" cy="28" r="4.5"/><circle cx="22" cy="38" r="3.2"/></g></svg>',
    archive: '<svg viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="9" width="28" height="30" rx="4"/><path d="M16 18h16M16 25h16M16 32h9"/></g></svg>',
    reader: '<svg viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M24 14c-4-3-10-4-15-3v26c5-1 11 0 15 3 4-3 10-4 15-3V11c-5-1-11 0-15 3zM24 14v26"/></g></svg>',
    ask: '<span class="dock-orb"></span>'
  };
  const LABEL = { graph: 'Graph View', archive: 'Archivio', reader: 'Lettore', ask: 'Archivista' };
  const wins = {};         // chiave -> { el, name, persistent, state, max, prev, item }
  let z = 100;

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
        <strong class="mb-title">Emeroteca Digitale</strong>
      </div>
      <div class="mb-center"></div>
      <div class="mb-right"></div>
    </header>`);
  $('body').append($bar, $info);

  $bar.find('.mb-center').append($('.search'));
  const $clock = $('<span id="mb-clock" class="mb-clock" aria-label="Ora"></span>');
  $bar.find('.mb-right').append($('#ask-open'), $('#lang-toggle'), $('.theme-switch'), $clock);

  function tick() {
    const it = !en();
    const t = new Intl.DateTimeFormat(it ? 'it-IT' : 'en-GB', {
      timeZone: it ? 'Europe/Rome' : 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).format(new Date());
    $clock.text((it ? '' : 'UTC ') + t).attr('title', it ? 'Ora di Roma' : 'Tempo coordinato universale');
  }
  tick(); setInterval(tick, 1000);

  $info.html(`
    <h3>Emeroteca Digitale</h3>
    <p>Archivio di giornali, libri e appunti, ricercabile da te e dalle AI. Cerca con <kbd>⌘K</kbd>, apri un risultato per leggerlo e arrivare al paragrafo esatto, oppure chiedi all'Archivista con l'icona luminosa.</p>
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
  });
  $('#mi-classic').on('click', () => window.setUiMode('classic'));
  $('#mi-reopen').on('click', () => { openWin('graph'); openWin('archive'); $info.prop('hidden', true); });

  // ------------------------------------------------------------------ finestre
  const deskSize = () => ({ w: window.innerWidth, h: window.innerHeight - MENU_H });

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
    const w = Object.assign({ el, name, state: 'closed', max: false, prev: null, item: null, placed: false }, opts);
    wins[key] = w;
    $(el).addClass('os-win').attr('data-win', key).appendTo($desk).css('display', 'none');
    $(el).prepend(titlebar(key, name));
    $(el).on('pointerdown', () => focusWin(key));
    // trascinamento dalla barra del titolo
    $(el).find('> .os-title').on('pointerdown', e => {
      if ($(e.target).closest('.os-light').length || w.max || e.button !== 0) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      el.setPointerCapture(e.pointerId); $(el).addClass('is-dragging');
      const move = ev => {
        const d = deskSize();
        el.style.left = Math.max(-r.width + 90, Math.min(d.w - 90, ev.clientX - dx)) + 'px';
        el.style.top = Math.max(0, Math.min(d.h - 40, ev.clientY - dy - MENU_H)) + 'px';
      };
      const up = () => { $(el).removeClass('is-dragging'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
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
    if (wasMin) {                                   // ripristino dal dock
      el.style.transition = 'none'; shrinkToDock(w);
      void el.offsetWidth;
      el.style.transition = ''; el.style.transform = ''; el.style.opacity = '';
    } else {
      el.classList.add('is-appearing'); setTimeout(() => el.classList.remove('is-appearing'), 280);
    }
    w.state = 'open';
    if (w.item) w.item.removeClass('is-min');
    focusWin(key); refreshDock();
    if (key === 'graph') setTimeout(() => window.Emeroteca && window.Emeroteca.resizeGraph(), 60);
  }

  function minWin(key) {
    const w = wins[key]; if (!w || w.state !== 'open') return;
    w.state = 'min'; shrinkToDock(w);
    setTimeout(() => { if (w.state === 'min') w.el.style.display = 'none'; }, 340);
    $(w.el).removeClass('is-front'); if (w.item) w.item.removeClass('is-front').addClass('is-min');
    const open = Object.keys(wins).filter(k => wins[k].state === 'open');
    if (open.length) focusWin(open[open.length - 1]);
    refreshDock();
  }

  function closeWin(key) {
    const w = wins[key]; if (!w) return;
    if (w.onClose) { w.onClose(); return; }         // reader / Archivista: chiude anche lo stato dell'app
    hideWin(key);
  }
  function hideWin(key) {
    const w = wins[key]; if (!w || w.state === 'closed') return;
    w.state = 'closed'; w.el.style.display = 'none'; w.el.style.transform = ''; w.el.style.opacity = '';
    $(w.el).removeClass('is-front');
    if (w.persistent) { if (w.item) w.item.removeClass('is-min is-front'); } else removeDockItem(key);
    refreshDock();
  }

  function maxWin(key) {
    const w = wins[key]; if (!w || w.state !== 'open') return;
    const el = w.el;
    if (!w.max) {
      w.prev = { l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height };
      const d = deskSize();
      Object.assign(el.style, { left: '0px', top: '0px', width: d.w + 'px', height: (d.h - DOCK_H + 14) + 'px' });
      w.max = true; $(el).addClass('is-max');
    } else {
      Object.assign(el.style, { left: w.prev.l, top: w.prev.t, width: w.prev.w, height: w.prev.h });
      w.max = false; $(el).removeClass('is-max');
    }
    el.classList.add('is-morphing'); setTimeout(() => el.classList.remove('is-morphing'), 300);
    setTimeout(() => window.Emeroteca && window.Emeroteca.resizeGraph(), 280);
  }

  // ------------------------------------------------------------------ dock
  const $dock = $('<nav id="os-dock" class="notranslate" translate="no" aria-label="Dock"><div class="dock-main"></div><span class="dock-sep" hidden></span><div class="dock-extra"></div></nav>').appendTo('body');

  function ensureDockItem(key) {
    const w = wins[key];
    if (w.item) return;
    const $i = $(`<button type="button" class="dock-item" data-k="${key}" aria-label="${LABEL[key]}"><span class="dock-ico">${ICONS[key]}</span><span class="dock-dot"></span><span class="dock-tip">${LABEL[key]}</span></button>`);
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
    Object.keys(wins).forEach(k => { const w = wins[k]; if (w.item) w.item.toggleClass('is-open', w.state === 'open' || w.state === 'min'); });
  }

  // ------------------------------------------------------------------ costruzione
  $(function () {
    const left = d => Math.round(d.w * 0.6);

    const gEl = $('<div></div>')[0];
    const gw = register('graph', gEl, 'Graph View', { persistent: true });
    $('<div class="os-body"></div>').appendTo(gEl).append($('.graph'));

    const aEl = $('<div></div>')[0];
    const aw = register('archive', aEl, 'Archivio', { persistent: true });
    $('<div class="os-body"></div>').appendTo(aEl).append($('nav.filters'), $('.results'));

    // il lettore e l'Archivista sono i pannelli dell'app, trasformati in finestre
    register('reader', $('.reader-sheet')[0], 'Lettore', { onClose: () => $('#reader-close').trigger('click') });
    register('ask', $('.agent-sheet')[0], 'Archivista', { onClose: () => $('#ask-close').trigger('click') });

    ensureDockItem('graph'); ensureDockItem('archive');
    place(gw, d => ({ x: 14, y: 14, w: left(d) - 14, h: d.h - DOCK_H - 22 }));
    place(aw, d => ({ x: left(d) + 14, y: 14, w: d.w - left(d) - 28, h: d.h - DOCK_H - 22 }));
    openWin('graph'); openWin('archive'); focusWin('graph');

    // il grafo si adatta quando la finestra cambia dimensione
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => window.Emeroteca && window.Emeroteca.resizeGraph(), 80); }).observe(gEl);

    function setReaderTitle() {
      const title = $('#reader-head .reader-title').text();
      $(wins.reader.el).find('> .os-title .os-name').text(title ? 'Lettore — ' + title : 'Lettore');
    }
    new MutationObserver(setReaderTitle).observe(document.getElementById('reader-head'), { childList: true, subtree: true });

    // l'app apre/chiude il lettore e l'Archivista cambiando "hidden" sui contenitori: li seguo
    const follow = (sel, key, rect) => {
      const box = document.querySelector(sel), w = wins[key];
      const sync = () => {
        if (!box.hidden) { place(w, rect); if (w.state === 'open') focusWin(key); else openWin(key); if (key === 'reader') setReaderTitle(); }
        else hideWin(key);
      };
      new MutationObserver(sync).observe(box, { attributes: true, attributeFilter: ['hidden'] });
      sync();
    };
    follow('#reader-modal', 'reader', d => { const w = Math.min(760, Math.round(d.w * 0.5)); return { x: d.w - w - 24, y: 14, w, h: d.h - DOCK_H - 22 }; });
    follow('#ask-panel', 'ask', d => ({ x: Math.round((d.w - 560) / 2), y: 18, w: 560, h: Math.min(780, d.h - DOCK_H - 26) }));
  });

  // se la finestra del browser si rimpicciolisce le finestre restano raggiungibili
  $(window).on('resize', () => {
    const d = deskSize();
    Object.values(wins).forEach(w => {
      if (w.state === 'closed') return;
      if (w.max) { w.el.style.width = d.w + 'px'; w.el.style.height = (d.h - DOCK_H + 14) + 'px'; return; }
      const r = w.el.getBoundingClientRect();
      if (r.left > d.w - 90) w.el.style.left = Math.max(0, d.w - r.width) + 'px';
      if (r.top - MENU_H > d.h - 40) w.el.style.top = Math.max(0, d.h - 80) + 'px';
    });
  });
})(jQuery);
