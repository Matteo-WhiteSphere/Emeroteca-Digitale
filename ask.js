/* "Chiedi all'Emeroteca": ricerca dei passaggi (BM25, nel browser) + risposta AI via /api/ask */
(function ($) {
  'use strict';
  const STOP = new Set('che chi cosa come con del dei della delle degli dello nel nella nei nelle sul sulla per tra fra una uno gli dice dicono sono era stato quali quale quando dove perche anche piu non the and for what who how does about with from are was that this of in on is'.split(' '));
  const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  // radice grezza: unisce singolare/plurale e maschile/femminile
  const words = s => (norm(s).match(/[a-z0-9]{2,}/g) || []).filter(w => !STOP.has(w)).map(w => w.length > 4 ? w.slice(0, -1) : w);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let index = null, hits = [], busy = false;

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
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 10);
  }

  const ref = h => `${h.doc.title} — ${h.doc.source || ''}, p. ${h.p.page}`;
  const withCitations = text => esc(text).replace(/\[(\d+)\]/g, (m, n) => hits[n - 1] ? `<button type="button" class="cite" data-hit="${n - 1}">${n}</button>` : m);

  function showSources() {
    $('#ask-sources').html(hits.map((h, i) => `
      <button type="button" class="ask-source" data-hit="${i}">
        <span class="ask-ref">[${i + 1}] ${esc(ref(h))}</span>
        <span>${esc(h.p.text.slice(0, 180))}…</span>
      </button>`).join(''));
  }

  async function ask(e) {
    e.preventDefault();
    if (busy) return;
    const question = $('#ask-question').val().trim();
    if (!question) return;
    const $out = $('#ask-answer');
    hits = search(question);
    showSources();
    if (!hits.length) { $out.text('Nei giornali non trovo passaggi su questo. Prova con altre parole.'); return; }
    busy = true; $('#ask-send').prop('disabled', true);
    $out.text('Sto leggendo i passaggi…');
    try {
      const res = await fetch('/api/ask', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, passages: hits.map(h => ({ doc: h.doc.id, p: h.p.id })) })
      });
      if (res.status === 429) throw new Error('Troppe domande, riprova tra un minuto');
      if (!res.ok || !String(res.headers.get('content-type')).includes('event-stream')) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'La risposta AI funziona solo sul sito pubblicato su Netlify');
      }
      const reader = res.body.getReader(), decoder = new TextDecoder();
      let buffer = '', answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n'); buffer = lines.pop();
        lines.forEach(l => {
          if (!l.startsWith('data:') || l.includes('[DONE]')) return;
          try { answer += JSON.parse(l.slice(5)).choices?.[0]?.delta?.content || ''; } catch { /* riga incompleta */ }
        });
        if (answer) $out.html(withCitations(answer.replace(/^\s+/, '')));
      }
      if (!answer) $out.text('Il modello non ha prodotto una risposta. Riprova.');
    } catch (err) {
      $out.text(err.message + '. I passaggi trovati sono qui sotto.');
    } finally {
      busy = false; $('#ask-send').prop('disabled', false);
    }
  }

  const close = () => $('#ask-panel').prop('hidden', true);
  $(function () {
    $('#ask-open').on('click', () => { $('#ask-panel').prop('hidden', false); $('#ask-question').trigger('focus'); });
    $('#ask-close, #ask-backdrop').on('click', close);
    $('#ask-form').on('submit', ask);
    $('#ask-panel').on('click', '[data-hit]', function () {
      const h = hits[this.dataset.hit];
      close();
      window.Emeroteca.open(h.doc.id, '', h.p.id);
    });
    $(document).on('keydown', e => { if (e.key === 'Escape' && !$('#ask-panel').prop('hidden')) close(); });
  });
})(jQuery);
