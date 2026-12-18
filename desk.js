/* Scrivania della versione Desktop: i documenti scaricati compaiono come file (PDF), si spostano,
   si selezionano in gruppo e si scaricano trascinandoli sulla Dynamic Island. Il Cestino nel dock
   (o il tasto destro) li toglie. La scrivania si azzera a ogni visita. */
(function ($) {
  'use strict';
  if (document.documentElement.dataset.ui !== 'desktop') return;

  const files = new Map();                 // id documento -> { doc, el, x, y }
  const $layer = $('<div id="os-files"></div>').prependTo('#os-desk');
  const $island = $('#os-island');
  $island.append('<span class="di-drop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="di-drop-text">trascina qui per scaricare</span></span>');

  // Cestino in stile Mac: secchio traslucido che prende il colore della palette; quando contiene
  // qualcosa si vedono le carte appallottolate.
  const trashIcon = `<svg class="bin" viewBox="0 0 64 68" aria-hidden="true">
    <defs>
      <linearGradient id="bin-body" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" class="b-edge"/><stop offset=".22" class="b-light"/><stop offset=".62" class="b-mid"/><stop offset="1" class="b-edge"/>
      </linearGradient>
      <linearGradient id="bin-fade" x1="0" x2="0" y1="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
    </defs>
    <ellipse class="b-shadow" cx="32" cy="63" rx="19" ry="3.5"/>
    <ellipse class="b-inside" cx="32" cy="13" rx="24" ry="6.5"/>
    <g class="b-papers">
      <path class="p1" d="M13 15l4-9 8 3 3 8z"/><path class="p2" d="M22 14l5-11 9 4-2 10z"/><path class="p3" d="M32 14l8-10 7 7-5 8z"/>
      <path class="p4" d="M42 16l6-8 5 8-4 4z"/><path class="p5" d="M24 17l7-6 8 5-5 4z"/><path class="p-fold" d="M27 3l3 8 6-4M40 4l-1 8 8-1M17 6l3 7"/>
    </g>
    <path class="b-body" d="M8 13c0 3.6 10.7 6.5 24 6.5S56 16.600 56 13l-6.2 46.500c-.5 3-8.3 5.500-17.800 5.500s-17.300-2.500-17.800-5.500z" fill="url(#bin-body)"/>
    <path d="M8 13c0 3.600 10.700 6.500 24 6.500S56 16.600 56 13l-6.2 46.500c-.5 3-8.300 5.500-17.800 5.500s-17.300-2.500-17.800-5.500z" fill="url(#bin-fade)"/>
    <path class="b-rim" d="M8 13c0-3.6 10.7-6.5 24-6.5S56 9.400 56 13 45.300 19.500 32 19.500 8 16.600 8 13z"/>
  </svg>`;
  const $trash = $(`<button type="button" class="dock-item dock-trash" aria-label="Cestino"><span class="dock-ico">${trashIcon}</span><span class="dock-tip">Cestino</span></button>`).appendTo('#os-dock');
  const trashed = new Map();               // file buttati: si possono rimettere o eliminare del tutto
  const paintTrash = () => $trash.toggleClass('is-full', trashed.size > 0)
    .find('.dock-tip').text(trashed.size ? `Cestino (${trashed.size})` : 'Cestino');

  // ------------------------------------------------------------------ icone
  const fileIcon = '<svg viewBox="0 0 48 60" aria-hidden="true"><path class="f-page" d="M6 3h25l11 11v43H6z"/><path class="f-fold" d="M31 3v11h11z"/><path class="f-lines" d="M12 20h18M12 26h24M12 32h24"/><rect class="f-tag" x="10" y="39" width="28" height="12" rx="2.5"/><text x="24" y="48" text-anchor="middle">PDF</text></svg>';

  function freeSlot() {
    const h = window.innerHeight - 30 - 110, rows = Math.max(1, Math.floor(h / 112));
    for (let i = 0; ; i++) {
      const x = window.innerWidth - 112 - Math.floor(i / rows) * 104, y = 16 + (i % rows) * 112;
      if (![...files.values()].some(f => Math.abs(f.x - x) < 70 && Math.abs(f.y - y) < 80)) return { x, y };
    }
  }
  const put = f => { f.el.style.left = f.x + 'px'; f.el.style.top = f.y + 'px'; };
  const selected = () => [...files.values()].filter(f => f.el.classList.contains('is-sel'));
  const clearSelection = () => files.forEach(f => f.el.classList.remove('is-sel'));

  let flashTimer;
  function flash(text) {
    clearTimeout(flashTimer);
    $island.addClass('is-flash').find('.di-text').text(text);
    flashTimer = setTimeout(() => $island.removeClass('is-flash'), 2400);
  }

  function add(doc) {
    if (trashed.delete(doc.id)) paintTrash();
    let f = files.get(doc.id);
    if (!f) {
      const el = $(`<div class="os-file notranslate" translate="no" tabindex="0" role="button">${fileIcon}<span class="f-name"></span></div>`)[0];
      el.querySelector('.f-name').textContent = doc.title;
      el.title = doc.title + ' — doppio clic per aprire, trascina sulla Dynamic Island per scaricare';
      f = Object.assign({ doc, el }, freeSlot());
      files.set(doc.id, f); $layer.append(el); put(f); bind(f);
    }
    f.el.classList.remove('is-new'); void f.el.offsetWidth; f.el.classList.add('is-new');
    flash('Salvato sulla scrivania');
  }
  function remove(list) {
    list.forEach(f => { f.el.classList.remove('is-sel', 'is-new'); $(f.el).detach(); files.delete(f.doc.id); trashed.set(f.doc.id, f); });
    paintTrash();
  }
  function restore() {
    trashed.forEach(f => { if (!files.has(f.doc.id)) { Object.assign(f, freeSlot()); files.set(f.doc.id, f); $layer.append(f.el); put(f); } });
    trashed.clear(); paintTrash();
  }

  // ------------------------------------------------------------------ trascinamento
  const inside = (e, el, pad) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left - pad && e.clientX <= r.right + pad && e.clientY >= r.top - pad && e.clientY <= r.bottom + pad; };

  function bind(f) {
    const el = f.el;
    el.addEventListener('dblclick', () => window.Emeroteca.openOverride(f.doc.id, ''));
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') window.Emeroteca.openOverride(f.doc.id, '');
      else if (e.key === 'Delete' || e.key === 'Backspace') remove(el.classList.contains('is-sel') ? selected() : [f]);
    });
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (!el.classList.contains('is-sel')) { clearSelection(); el.classList.add('is-sel'); }
      openMenu(e, selected());
    });
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault(); closeMenu(); el.focus({ preventScroll: true });
      if (e.metaKey || e.ctrlKey || e.shiftKey) { el.classList.toggle('is-sel'); return; }
      if (!el.classList.contains('is-sel')) { clearSelection(); el.classList.add('is-sel'); }
      const group = selected(), x0 = e.clientX, y0 = e.clientY;
      let ghost = null;
      const move = ev => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!ghost) {
          if (Math.hypot(dx, dy) < 5) return;
          ghost = $('<div id="os-ghost"></div>').appendTo('body');
          group.forEach(g => { $(g.el).clone().removeClass('is-sel is-new').appendTo(ghost); g.el.classList.add('is-ghosted'); });
          ghost.children().each((i, c) => { c.style.left = group[i].x + 'px'; c.style.top = (group[i].y + 30) + 'px'; });
          $island.removeClass('is-open is-flash').addClass('is-drop');
          $trash.addClass('is-target');
        }
        ghost.css('transform', `translate(${dx}px, ${dy}px)`);
        const onIsland = inside(ev, $island[0], 24), onTrash = inside(ev, $trash[0], 8);
        $island.toggleClass('is-over', onIsland); $trash.toggleClass('is-over', onTrash);
        ghost.toggleClass('is-shrunk', onIsland || onTrash);
      };
      const up = ev => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
        if (!ghost) return;
        ghost.remove(); group.forEach(g => g.el.classList.remove('is-ghosted'));
        const onIsland = ev.type === 'pointerup' && inside(ev, $island[0], 24), onTrash = ev.type === 'pointerup' && inside(ev, $trash[0], 8);
        $island.removeClass('is-drop is-over'); $trash.removeClass('is-target is-over');
        if (onIsland) download(group);
        else if (onTrash) remove(group);
        else if (ev.type === 'pointerup' && ev.clientY > 30) group.forEach(g => {
          g.x = Math.max(4, Math.min(window.innerWidth - 100, g.x + ev.clientX - x0));
          g.y = Math.max(4, Math.min(window.innerHeight - 30 - 104, g.y + ev.clientY - y0));
          put(g);
        });
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  }

  // rettangolo di selezione sullo sfondo della scrivania
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#os-file-menu, .dock-trash')) closeMenu();
    if (e.button !== 0 || (e.target !== document.body && e.target !== document.documentElement)) return;
    if (!(e.metaKey || e.ctrlKey || e.shiftKey)) clearSelection();
    const x0 = e.clientX, y0 = e.clientY, $box = $('<div id="os-band"></div>').appendTo('body');
    const move = ev => {
      const l = Math.min(x0, ev.clientX), t = Math.min(y0, ev.clientY), r = Math.max(x0, ev.clientX), b = Math.max(y0, ev.clientY);
      $box.css({ left: l, top: t, width: r - l, height: b - t });
      files.forEach(f => { const q = f.el.getBoundingClientRect(); if (q.left < r && q.right > l && q.top < b && q.bottom > t) f.el.classList.add('is-sel'); else if (!ev.metaKey) f.el.classList.remove('is-sel'); });
    };
    const up = () => { $box.remove(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });

  // ------------------------------------------------------------------ menu tasto destro e cestino
  const closeMenu = () => $('#os-file-menu').remove();
  function openMenu(e, list) {
    closeMenu();
    const $m = $('<div id="os-file-menu" class="notranslate" translate="no"><button type="button" data-a="open">Apri</button><button type="button" data-a="save">Scarica</button><button type="button" data-a="del">Sposta nel Cestino</button></div>')
      .appendTo('body').css({ left: Math.min(e.clientX, window.innerWidth - 200), top: Math.min(e.clientY, window.innerHeight - 130) });
    $m.on('click', 'button', function () {
      const a = this.dataset.a; closeMenu();
      if (a === 'open') list.forEach(f => window.Emeroteca.openOverride(f.doc.id, ''));
      else if (a === 'save') download(list);
      else remove(list);
    });
  }
  $trash.on('click contextmenu', e => {
    e.preventDefault();
    if (!trashed.size) { flash(selected().length && e.type === 'click' ? 'Trascina qui i file da buttare' : 'Il Cestino è vuoto'); return; }
    closeMenu();
    const r = $trash[0].getBoundingClientRect();
    const $m = $('<div id="os-file-menu" class="notranslate" translate="no"><button type="button" data-a="back">Rimetti sulla scrivania</button><button type="button" data-a="empty">Svuota il Cestino</button></div>')
      .appendTo('body').css({ left: Math.min(r.left - 40, window.innerWidth - 200), top: r.top - 84 });
    $m.on('click', 'button', function () { const a = this.dataset.a; closeMenu(); if (a === 'back') restore(); else { trashed.clear(); paintTrash(); } });
  });

  // ------------------------------------------------------------------ PDF
  let lib;
  function loadPdf() {
    lib = lib || new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
      s.onload = () => ok(window.jspdf.jsPDF);
      s.onerror = () => { lib = null; s.remove(); no(new Error('libreria PDF non raggiungibile')); };
      document.head.appendChild(s);
    });
    return lib;
  }
  // i font standard del PDF coprono l'alfabeto occidentale: gli altri segni perdono l'accento (č -> c)
  const EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const clean = s => Array.from(String(s || '').normalize('NFC')).map(ch => {
    if (ch.charCodeAt(0) < 256 || EXTRA.includes(ch)) return ch;
    const base = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    return base && base.charCodeAt(0) < 256 ? base : ' ';
  }).join('');
  const fileName = t => (t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'documento') + '.pdf';

  function makePdf(JsPDF, doc) {
    const pdf = new JsPDF({ unit: 'pt', format: 'a4' }), W = 595, H = 842, M = 60;
    const { docDate, TYPE_LABEL } = window.Emeroteca.util;
    let y = M;
    const write = (text, font, style, size, gap, color) => {
      pdf.setFont(font, style); pdf.setFontSize(size); pdf.setTextColor(color || 25);
      pdf.splitTextToSize(clean(text), W - M * 2).forEach(line => {
        if (y + size > H - M) { pdf.addPage(); y = M; }
        pdf.text(line, M, y + size); y += size * 1.42;
      });
      y += gap;
    };
    if (doc.kicker) write(doc.kicker, 'times', 'italic', 12, 2, 90);
    write(doc.title, 'times', 'bold', 22, 8);
    write([TYPE_LABEL[doc.type], doc.source, doc.author, docDate(doc)].filter(Boolean).join('  ·  '), 'helvetica', 'normal', 9, 4, 110);
    if (doc.tags.length) write(doc.tags.map(t => '#' + t).join('  '), 'helvetica', 'normal', 9, 14, 140);
    let page = null;
    doc.content.forEach((p, i) => {
      if (p.page !== page) { page = p.page; y += 6; write(`PAGINA ${p.page}`, 'helvetica', 'bold', 8, 6, 140); }
      write(`§ ${i + 1}`, 'helvetica', 'normal', 7, 0, 160);
      write(p.text, 'times', 'normal', 11.5, 9);
    });
    const n = pdf.getNumberOfPages();
    for (let k = 1; k <= n; k++) {
      pdf.setPage(k); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(150);
      pdf.text(`Emeroteca Digitale  —  ${k} / ${n}`, W / 2, H - 28, { align: 'center' });
    }
    return pdf;
  }

  async function download(list) {
    const label = list.length === 1 ? 'il file' : `${list.length} file`;
    clearTimeout(flashTimer); $island.addClass('is-flash').find('.di-text').text(`Scarico ${label}…`);
    try {
      const JsPDF = await loadPdf();
      for (let i = 0; i < list.length; i++) {
        makePdf(JsPDF, list[i].doc).save(fileName(list[i].doc.title));
        if (i < list.length - 1) await new Promise(r => setTimeout(r, 450));   // i browser vogliono un attimo tra un file e l'altro
      }
      flash(list.length === 1 ? 'Scaricato' : `${list.length} file scaricati`);
    } catch (err) {
      console.error('[Scrivania] download:', err);
      flash('Download non riuscito');
    }
  }

  window.EmerotecaDesk = { add };
})(jQuery);
