/* "Chiedi all'Emeroteca": ricerca dei passaggi (BM25, nel browser) + risposta AI via /api/ask */
(function ($) {
  'use strict';
  const STOP = new Set('che chi cosa come con del dei della delle degli dello nel nella nei nelle sul sulla per tra fra una uno gli dice dicono sono era stato quali quale quando dove perche anche piu non the and for what who how does about with from are was that this of in on is'.split(' '));
  const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  // radice grezza: unisce singolare/plurale e maschile/femminile
  const words = s => (norm(s).match(/[a-z0-9]{2,}/g) || []).filter(w => !STOP.has(w)).map(w => w.length > 4 ? w.slice(0, -1) : w);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let index = null, busy = false;

  function buildIndex() {
    const rows = [];
    window.Emeroteca.docs().forEach(doc => doc.content.forEach(p => {
      if (p.text.length < 80) return;
      const tf = new Map(), list = words(doc.title + ' ' + p.text);
      list.forEach(w => tf.set(w, (tf.get(w) || 0) + 1));
      rows.push({ doc, p, tf, len: list.length });
    }));
    const df = new Map();
    rows.forEach(r => r.tf.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
    return { rows, df, avg: rows.reduce((s, r) => s + r.len, 0) / (rows.length || 1) };
  }

  const RANK = { libro: 1.7, giornale: 1.3, appunti: 1, altro: 0.75 };   // gerarchia: libri > giornali > appunti > altro
  const TIPO = { libro: 'Libro', giornale: 'Giornale', appunti: 'Appunti', altro: 'Altro' };
  function search(question) {
    index = index || buildIndex();
    const terms = [...new Set(words(question))], N = index.rows.length;
    return index.rows.map(r => {
      let score = 0;
      terms.forEach(t => {
        const f = r.tf.get(t); if (!f) return;
        const df = index.df.get(t);
        score += Math.log(1 + (N - df + 0.5) / (df + 0.5)) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * r.len / index.avg));
      });
      return { ...r, score: score * (RANK[r.doc.type] || 1) };
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  }

  const ref = h => `${TIPO[h.doc.type] || ''} — ${h.doc.title} — ${h.doc.source || ''}, p. ${h.p.page}`;
  const turns = [];          // fonti di ogni risposta, per le citazioni cliccabili
  let abort = null;
  const isSearch = t => { const s = t.replace(/^\W{0,4}/, '').toUpperCase(); return 'CERCA:'.startsWith(s) || /^CERCA\s*:/.test(s); };

  // testo del modello -> HTML sicuro: grassetto, elenchi, citazioni [n]
  function format(text, sources) {
    const inline = t => esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[(\d+)\]/g, (m, n) => sources[n - 1] ? `<button type="button" class="cite" data-hit="${n - 1}" title="${esc(ref(sources[n - 1]))}">${n}</button>` : m);
    let html = '', list = '';
    const closeList = () => { if (list) { html += `</${list}>`; list = ''; } };
    text.trim().split('\n').forEach(line => {
      const m = line.match(/^\s*(?:(\d+)[.)]|[-•*])\s+(.*)$/);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (list !== tag) { closeList(); html += m[1] ? `<ol start="${m[1]}">` : '<ul>'; list = tag; }
        html += `<li>${inline(m[2])}</li>`;
      } else if (line.trim()) { closeList(); html += `<p>${inline(line)}</p>`; }
    });
    closeList();
    return html;
  }

  const cards = sources => sources.map((h, i) => `
    <button type="button" class="src" data-hit="${i}">
      <span class="src-n">${i + 1}</span>
      <span class="src-body"><strong>${esc(h.doc.title)}</strong><small>${esc(TIPO[h.doc.type] || '')} · ${esc(h.doc.source || '')} · p. ${esc(h.p.page)}</small><span>${esc(h.p.text.slice(0, 160))}…</span></span>
    </button>`).join('');

  const scroll = () => { const el = document.getElementById('ask-scroll'); el.scrollTop = el.scrollHeight; };
  const nearBottom = () => { const el = document.getElementById('ask-scroll'); return el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
  function setBusy(v) {
    busy = v;
    $('#ask-panel').toggleClass('is-thinking', v);
    setWave(v);
    $('#ask-send').toggleClass('is-busy', v).attr('aria-label', v ? 'Ferma' : 'Invia');
  }

  async function ask(e) {
    if (e) e.preventDefault();
    if (busy) { abort?.abort(); return; }
    const question = $('#ask-question').val().trim();
    if (!question) return;
    const hits = [], seen = new Set(), queries = [], turn = turns.push(hits) - 1;
    $('#ask-question').val('').css('height', '');
    $('#ask-empty').prop('hidden', true);
    const $turn = $(`
      <article class="turn" data-turn="${turn}">
        <div class="msg-user">${esc(question)}</div>
        <div class="msg-agent">
          <div class="step"><span class="step-dot"></span><span class="step-text">Cerco nell'archivio…</span></div>
          <details class="sources" hidden><summary></summary><div class="sources-list"></div></details>
          <div class="answer"></div>
          <div class="msg-actions" hidden><button type="button" class="agent-btn copy">Copia</button></div>
        </div>
      </article>`).appendTo('#ask-thread');
    const $out = $turn.find('.answer'), $step = $turn.find('.step'), say = t => $step.find('.step-text').text(t);
    scroll();

    // aggiunge i risultati nuovi (la numerazione delle fonti già viste non cambia)
    function collect(list) {
      list.forEach(q => {
        queries.push(q);
        search(q).forEach(h => {
          const key = `${h.doc.id}#${h.p.id}`;
          if (!seen.has(key) && hits.length < 20) { seen.add(key); hits.push(h); }
        });
      });
      // ordine di lettura e di numerazione: libri, giornali, appunti, altro; poi per pertinenza
      const ORD = { libro: 0, giornale: 1, appunti: 2, altro: 3 };
      hits.sort((x, y) => (ORD[x.doc.type] ?? 3) - (ORD[y.doc.type] ?? 3) || y.score - x.score);
      if (!hits.length) return;
      const nDocs = new Set(hits.map(h => h.doc.id)).size;
      $turn.find('.sources').prop('hidden', false).find('summary').text(`${hits.length} fonti da ${nDocs} ${nDocs === 1 ? 'documento' : 'documenti'}`);
      $turn.find('.sources-list').html(cards(hits));
    }

    setBusy(true); abort = new AbortController();
    say('Cerco nell\'archivio…');
    let answer = '', cut = '';

    // una chiamata al modello: restituisce il testo (anche parziale) e come è finita
    async function callModel(step, partial) {
      const res = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
        body: JSON.stringify({ question, step, queries, partial, passages: hits.map(h => ({ doc: h.doc.id, p: h.p.id })) })
      });
      if (res.status === 429) throw new Error('Troppe domande, riprova tra un minuto');
      if (!res.ok || !String(res.headers.get('content-type')).includes('event-stream')) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'La risposta AI funziona solo sul sito pubblicato su Netlify');
      }
      const reader = res.body.getReader(), decoder = new TextDecoder();
      let buffer = '', raw = '', finished = false, reason = '', error = '';
      const out = () => raw.replace(/^[\s\S]*<\/think>/, '').trim();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n'); buffer = lines.pop();
          lines.forEach(l => {
            if (!l.startsWith('data:')) return;
            let m; try { m = JSON.parse(l.slice(5)); } catch { return; }
            if (m.t) raw += m.t;
            if (m.done) { finished = true; reason = m.reason; }
            if (m.error) error = m.error;
          });
          const t = out();
          if (t && !isSearch(t)) show((partial ? partial + ' ' : '') + t);
        }
      } catch (e) { if (e.name === 'AbortError') throw e; error = 'connessione interrotta'; }
      return { text: out(), complete: finished && reason !== 'length' && !error, reason, error };
    }
    function show(text) {
      const follow = nearBottom();
      say('Scrivo la risposta…'); $out.addClass('is-typing').html(format(text, hits));
      if (follow) scroll();
    }

    try {
      collect([question]);                       // si parte già con una ricerca sulla domanda
      for (let step = 1; step <= 3; step++) {
        say(step === 1 ? 'Leggo i passaggi…' : 'Leggo i nuovi passaggi…');
        let r = await callModel(step, '');
        const wanted = r.text.match(/^\W{0,4}CERCA\s*:\s*(.+)/i);
        if (wanted && step < 3) {
          const next = wanted[1].split('|').map(q => q.replace(/["*]/g, '').trim()).filter(q => q && !queries.includes(q)).slice(0, 4);
          if (next.length) {
            say(`Cerco: ${next.join(', ')}`);
            collect(next); $out.empty().removeClass('is-typing'); scroll();
            continue;
          }
        }
        answer = r.text;
        // se la risposta si ferma a metà la faccio riprendere, fino a 2 volte
        for (let k = 0; k < 2 && answer && !r.complete && !isSearch(answer); k++) {
          say('Completo la risposta…');
          r = await callModel(3, answer);
          answer = (answer + ' ' + r.text).trim();
        }
        cut = answer && !r.complete ? (r.error || (r.reason === 'length' ? 'la risposta era troppo lunga e si è fermata' : 'la risposta si è interrotta')) : '';
        break;
      }
      $out.removeClass('is-typing').html(format(answer.replace(/^\W{0,4}CERCA\s*:.*/i, ''), hits));
      if (!answer || /^\W{0,4}CERCA\s*:/i.test(answer)) throw new Error('Il modello non ha prodotto una risposta');
      if (cut) { say('Risposta incompleta'); $out.append(`<p class="error">Attenzione: ${esc(cut)}. <button type="button" class="agent-btn retry">Riprova</button></p>`); $turn.data('question', question); }
      else say(`Risposta pronta · ${queries.length} ricerche`);
    } catch (err) {
      if (err.name === 'AbortError') say('Interrotta');
      else { say('Non riuscita'); $out.append(`<p class="error">${esc(err.message)}. Le fonti trovate restano qui sopra.</p>`); $turn.find('.sources').prop('open', true); }
    } finally {
      $step.addClass('done'); $out.removeClass('is-typing');
      $turn.find('.msg-actions').prop('hidden', !answer);
      $turn.data('answer', answer);
      setBusy(false);
    }
  }

  // Sfera animata: macchie di colore fluide dentro una sfera di vetro. In più un nastro SVG nitido
  // (bordo luminoso, gradiente, incroci bianchi) in cui la sfera si trasforma e da cui ritorna.
  let orbCount = 0;
  function orbHtml() {
    const n = ++orbCount;
    return `<span class="orb-flow" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="orb-glass" aria-hidden="true"></span>
    <svg class="orb-wave" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wg${n}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style="stop-color:var(--o4)"/><stop offset=".16" style="stop-color:var(--o3)"/>
          <stop offset=".55" style="stop-color:var(--o2)"/><stop offset="1" style="stop-color:var(--o1)"/>
        </linearGradient>
        <filter id="wb${n}" x="-10%" y="-70%" width="120%" height="240%"><feGaussianBlur stdDeviation="1.4 3"/></filter>
        <filter id="wn${n}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2.2 4"/></filter>
      </defs>
      <path class="w-glow" filter="url(#wb${n})" fill="none" stroke-width="5" vector-effect="non-scaling-stroke"/>
      <path class="w-body" fill="url(#wg${n})" fill-opacity=".82" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      <ellipse class="w-node" rx="4" ry="12" filter="url(#wn${n})"/><ellipse class="w-node" rx="4" ry="12" filter="url(#wn${n})"/><ellipse class="w-node" rx="4" ry="12" filter="url(#wn${n})"/>
    </svg>`;
  }

  // Trasformazione sfera ↔ onda: il bordo passa da cerchio a nastro con due lobi e una goccia
  const wave = { busy: false, big: 0, last: 0, raf: 0, timer: 0 };
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function waveAmp(u, ph) {
    const env = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.2));      // lobo centrale più alto
    const tip = Math.min(1, u * 6);                                         // punta a sinistra
    const round = u > 0.93 ? Math.sqrt(Math.max(0, 1 - ((u - 0.93) / 0.07) ** 2)) : 1;   // goccia a destra
    return 46 * env * tip * round * Math.abs(Math.sin(2.5 * Math.PI * u + ph));
  }
  function outline(m, ph) {
    const N = 70, pts = [];
    for (let i = 0; i <= N; i++) {                   // bordo alto, da sinistra a destra
      const a = Math.PI * (1 - i / N), u = i / N;
      pts.push([lerp(50 + 48 * Math.cos(a), u * 100, m), lerp(50 - 48 * Math.sin(a), 50 - waveAmp(u, ph), m)]);
    }
    for (let i = 1; i < N; i++) {                    // bordo basso, da destra a sinistra
      const a = -Math.PI * i / N, u = 1 - i / N;
      pts.push([lerp(50 + 48 * Math.cos(a), u * 100, m), lerp(50 - 48 * Math.sin(a), 50 + waveAmp(u, ph), m)]);
    }
    return 'M' + pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';
  }
  function waveFrame(t) {
    const dt = wave.last ? Math.min(t - wave.last, 50) / 1000 : 0.016; wave.last = t;
    $('.agent-orb').each(function () {
      const big = this.classList.contains('big');
      if (big && !this.offsetParent) return;
      const base = +this.dataset.base || (this.dataset.base = this.offsetWidth || 34);
      const target = big ? wave.big : (wave.busy ? 1 : 0);
      let m = this._m || 0;
      if (m === 0 && target === 0 && this._rest) return;           // a riposo: non toccare gli stili a ogni fotogramma
      this._rest = m === 0 && target === 0;
      m += (target - m) * Math.min(1, dt * 3.2);
      if (Math.abs(target - m) < 0.002) m = target;
      this._m = m;
      // larghezza massima: non esce dal pannello
      const room = Math.max(base, (this.parentElement.clientWidth || 600) * 0.86);
      const grow = Math.min(1 + 1.9 * (big ? 1.05 : 1) * m, 1 + (room / base - 1) * m);
      this.style.width = m === 0 ? '' : base * grow + 'px';
      this.style.height = m === 0 ? '' : base * (1 - 0.2 * m) + 'px';
      const sph = 1 - smooth(m, 0.08, 0.5), rib = smooth(m, 0.3, 0.8);      // dissolvenza sfera → nastro
      this.style.setProperty('--sph', sph);
      const svg = this.querySelector('.orb-wave'); if (!svg) return;
      svg.style.opacity = m === 0 ? 0 : 1;
      if (m === 0) return;
      const ph = t / 1000 * 2.2, d = outline(m, ph);
      svg.querySelector('.w-glow').setAttribute('d', d);
      svg.querySelector('.w-body').setAttribute('d', d);
      svg.style.setProperty('--rib', rib);
      // incroci bianchi dove il nastro si pizzica
      svg.querySelectorAll('.w-node').forEach((el, i) => {
        const u = ((i + Math.ceil(ph / Math.PI)) * Math.PI - ph) / (2.5 * Math.PI);
        el.setAttribute('cx', (u * 100).toFixed(2)); el.setAttribute('cy', 50);
        el.style.opacity = (u > 0.04 && u < 0.96 ? rib : 0);
      });
    });
    wave.raf = $('#ask-panel').prop('hidden') ? 0 : requestAnimationFrame(waveFrame);
  }
  function startWave() {
    wave.last = 0;
    if (!wave.raf) wave.raf = requestAnimationFrame(waveFrame);
    clearInterval(wave.timer);
    // la sfera grande diventa onda per qualche secondo, poi torna sfera
    let n = 0;
    wave.timer = setInterval(() => { n++; wave.big = (n % 4 === 1 || n % 4 === 2) ? 1 : 0; }, 2500);
    setTimeout(() => { wave.big = 1; }, 900);
  }
  function stopWave() { clearInterval(wave.timer); wave.big = 0; }
  function setWave(on) { wave.busy = on; startWave(); }

  const close = () => { $('#ask-panel').prop('hidden', true); stopWave(); };
  $(function () {
    const $q = $('#ask-question');
    $('.agent-orb').each(function () { this.innerHTML = orbHtml(); });
    $('#ask-open').on('click', () => { $('#ask-panel').prop('hidden', false); $q.trigger('focus'); startWave(); });
    $('#ask-close, #ask-backdrop').on('click', close);
    // usata da Spotlight: apre l'Archivista e gli passa direttamente la domanda
    window.EmerotecaAsk = question => {
      $('#ask-panel').prop('hidden', false); startWave();
      $q.val(question);
      if (!busy) ask(); else $q.trigger('focus');
    };
    $('#ask-form').on('submit', ask);
    $q.on('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.originalEvent.isComposing) { e.preventDefault(); if (!busy) ask(); } });
    $q.on('input', function () { this.style.height = 'auto'; this.style.height = Math.min(this.scrollHeight, 140) + 'px'; });
    $('.agent-suggest button').on('click', function () { if (busy) return; $q.val($(this).text()); ask(); });
    $('#ask-new').on('click', () => { abort?.abort(); turns.length = 0; $('#ask-thread').empty(); $('#ask-empty').prop('hidden', false); $q.trigger('focus'); });
    $('#ask-thread').on('click', '.retry', function () { if (busy) return; $q.val($(this).closest('.turn').data('question')); ask(); });
    $('#ask-thread').on('click', '.copy', function () {
      navigator.clipboard.writeText($(this).closest('.turn').data('answer')).then(() => $(this).text('Copiata'), () => $(this).text('Non riuscito'));
    });
    $('#ask-thread').on('click', '[data-hit]', function () {
      const h = turns[$(this).closest('.turn').data('turn')][this.dataset.hit];
      close();
      window.Emeroteca.open(h.doc.id, '', h.p.id);
    });
    $(document).on('keydown', e => { if (e.key === 'Escape' && !$('#ask-panel').prop('hidden')) close(); });
  });
})(jQuery);
