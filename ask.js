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
      return { ...r, score };
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
  }

  const ref = h => `${h.doc.title} — ${h.doc.source || ''}, p. ${h.p.page}`;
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
      <span class="src-body"><strong>${esc(h.doc.title)}</strong><small>${esc(h.doc.source || '')} · p. ${esc(h.p.page)}</small><span>${esc(h.p.text.slice(0, 160))}…</span></span>
    </button>`).join('');

  const scroll = () => { const el = document.getElementById('ask-scroll'); el.scrollTop = el.scrollHeight; };
  const nearBottom = () => { const el = document.getElementById('ask-scroll'); return el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
  function setBusy(v) {
    busy = v;
    $('#ask-panel').toggleClass('is-thinking', v);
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
      if (!hits.length) return;
      const nDocs = new Set(hits.map(h => h.doc.id)).size;
      $turn.find('.sources').prop('hidden', false).find('summary').text(`${hits.length} fonti da ${nDocs} ${nDocs === 1 ? 'documento' : 'documenti'}`);
      $turn.find('.sources-list').html(cards(hits));
    }

    setBusy(true); abort = new AbortController();
    say('Penso a cosa cercare…');
    let answer = '';
    try {
      for (let step = 0; step <= 3; step++) {
        answer = '';
        const res = await fetch('/api/ask', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
          body: JSON.stringify({ question, step, queries, passages: hits.map(h => ({ doc: h.doc.id, p: h.p.id })) })
        });
        if (res.status === 429) throw new Error('Troppe domande, riprova tra un minuto');
        if (!res.ok || !String(res.headers.get('content-type')).includes('event-stream')) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'La risposta AI funziona solo sul sito pubblicato su Netlify');
        }
        const reader = res.body.getReader(), decoder = new TextDecoder();
        let buffer = '', raw = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n'); buffer = lines.pop();
          lines.forEach(l => {
            if (!l.startsWith('data:') || l.includes('[DONE]')) return;
            try { raw += JSON.parse(l.slice(5)).choices?.[0]?.delta?.content || ''; } catch { /* riga incompleta */ }
          });
          answer = raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
          // finché può essere una richiesta di ricerca non la mostro
          if (answer && !isSearch(answer)) {
            const follow = nearBottom();
            say('Scrivo la risposta…'); $out.addClass('is-typing').html(format(answer, hits));
            if (follow) scroll();
          }
        }
        const wanted = answer.match(/^\W{0,4}CERCA\s*:\s*(.+)/i);
        if (step === 0 || (wanted && step < 3)) {
          const next = (wanted ? wanted[1].split('|') : [question]).map(q => q.replace(/["*]/g, '').trim()).filter(q => q && !queries.includes(q)).slice(0, 4);
          say(`Cerco: ${next.join(', ')}`);
          collect(next.length ? next : [question]);
          answer = ''; $out.empty().removeClass('is-typing');
          scroll();
          continue;
        }
        break;
      }
      if (!answer || /^\W{0,4}CERCA\s*:/i.test(answer)) throw new Error('Il modello non ha prodotto una risposta');
      say(`Risposta pronta · ${queries.length} ricerche`);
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

  // Sfera animata in stile assistente vocale: macchie di colore fluide dentro una sfera di vetro
  const orbHtml = '<span class="orb-flow" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="orb-glass" aria-hidden="true"></span>';

  const close = () => $('#ask-panel').prop('hidden', true);
  $(function () {
    const $q = $('#ask-question');
    $('.agent-orb').html(orbHtml);
    $('#ask-open').on('click', () => { $('#ask-panel').prop('hidden', false); $q.trigger('focus'); });
    $('#ask-close, #ask-backdrop').on('click', close);
    $('#ask-form').on('submit', ask);
    $q.on('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.originalEvent.isComposing) { e.preventDefault(); if (!busy) ask(); } });
    $q.on('input', function () { this.style.height = 'auto'; this.style.height = Math.min(this.scrollHeight, 140) + 'px'; });
    $('.agent-suggest button').on('click', function () { if (busy) return; $q.val($(this).text()); ask(); });
    $('#ask-new').on('click', () => { abort?.abort(); turns.length = 0; $('#ask-thread').empty(); $('#ask-empty').prop('hidden', false); $q.trigger('focus'); });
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
