/* Palette della versione Desktop. Grigia e Bordeaux sono in styles.css (valgono anche per la
   versione classica); tutte le altre si generano qui da pochi colori di base. */
(function () {
  // id, nome, chiara?, [sfondo, pannello, scheda, scheda2, testo, accento, testo sull'accento], [sfera: 5 colori]
  var P = [
    ['mono', 'Grigia', 0, ['#0D0A0B', '#131112', '#1D1D1D', '#2D2D2D', '#F3F3F3', '#F3F3F3', '#0D0A0B'], ['#1C2233', '#3E4F74', '#7F91B5', '#C9D0DF', '#F5F7FA'], 1],
    ['crimson', 'Bordeaux', 0, ['#130A0B', '#1B0F11', '#28151A', '#3A1C25', '#F6EDEA', '#C8414B', '#FFF4F0'], ['#3A1E2A', '#7C2140', '#B92E2E', '#F8A6C4', '#FFE4F0'], 1],
    ['oceano', 'Oceano', 0, ['#081019', '#0D1724', '#142235', '#1E324C', '#EAF1F8', '#3E86E0', '#FFFFFF'], ['#0D1724', '#1E4C8F', '#3E86E0', '#9CC7FF', '#EAF4FF']],
    ['viola', 'Viola notte', 0, ['#0E0916', '#150E22', '#201633', '#2F2149', '#EFEAF7', '#8B5CD6', '#FFFFFF'], ['#201633', '#4B2A86', '#8B5CD6', '#C3A8F2', '#F3EDFF']],
    ['tramonto', 'Arancio rosso', 0, ['#140B08', '#1D100B', '#2C1811', '#45251A', '#FBEDE4', '#E8602C', '#FFFFFF'], ['#2C1811', '#9E2B1A', '#E8602C', '#FFB37A', '#FFF0E3']],
    ['grafite', 'Nero e grigio', 0, ['#000000', '#0B0B0B', '#161616', '#262626', '#E4E4E4', '#9A9A9A', '#000000'], ['#161616', '#3A3A3A', '#6E6E6E', '#ABABAB', '#E4E4E4']],
    ['bosco', 'Bosco', 0, ['#0A120D', '#101A13', '#18271D', '#243A2B', '#E9F2EA', '#4FA36B', '#06130A'], ['#18271D', '#24603A', '#4FA36B', '#A8DDB8', '#EFFAF1']],
    ['abisso', 'Abisso', 0, ['#061213', '#0B1B1D', '#12292C', '#1B3D42', '#E6F4F3', '#2BB3AD', '#031313'], ['#12292C', '#146A70', '#2BB3AD', '#9FE6E0', '#EAFDFB']],
    ['ambra', 'Ambra', 0, ['#100D07', '#18140B', '#241E10', '#383018', '#F7F0DC', '#D9A520', '#1A1302'], ['#241E10', '#8A5A0B', '#D9A520', '#F5D77E', '#FFF8E1']],
    ['terminale', 'Terminale', 0, ['#050805', '#0A100A', '#101A10', '#1A2B1A', '#D6F5D0', '#5BD94A', '#041004'], ['#101A10', '#1F6B1A', '#5BD94A', '#B6F5A8', '#F0FFEC']],
    ['carta', 'Carta', 1, ['#F1EFE9', '#FAF9F6', '#FFFFFF', '#E3DFD5', '#1B1A17', '#2451C4', '#FFFFFF'], ['#C9D4F0', '#2451C4', '#6F8FE0', '#B9C9F5', '#FFFFFF']],
    ['seppia', 'Seppia', 1, ['#EDE0C6', '#F5EBD5', '#FBF4E4', '#DDC9A3', '#3A2A18', '#9A4A1F', '#FFF6E8'], ['#E1CFAC', '#7A3A17', '#B8692F', '#E8C08A', '#FFF6E8']]
  ];
  var rgb = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); };
  var a = function (h, x) { return 'rgba(' + rgb(h).join(',') + ',' + x + ')'; };
  var mix = function (x, y, k) {
    var p = rgb(x), q = rgb(y);
    return '#' + p.map(function (v, i) { return ('0' + Math.round(v + (q[i] - v) * k).toString(16)).slice(-2); }).join('');
  };
  var css = '';
  window.PALETTES = P.map(function (p) {
    var id = p[0], light = p[2], c = p[3], o = p[4];
    var bg = c[0], text = c[4], acc = c[5];
    var sel = '[data-ui="desktop"][data-theme="' + id + '"]';
    css += sel + '{--ob:' + o[0] + ';--o1:' + o[1] + ';--o2:' + o[2] + ';--o3:' + o[3] + ';--o4:' + o[4] + '}';
    if (!p[5]) {
      css += sel + '{color-scheme:' + (light ? 'light' : 'dark') + ';--bg:' + bg + ';--panel:' + c[1] + ';--raised:' + c[2] + ';--raised-2:' + c[3] +
        ';--line:' + a(text, 0.1) + ';--line-2:' + a(text, 0.2) + ';--text:' + text + ';--text-2:' + a(text, 0.68) + ';--text-3:' + a(text, 0.46) +
        ';--accent:' + acc + ';--accent-ink:' + c[6] + ';--accent-soft:' + a(acc, 0.15) + ';--mark-bg:' + a(acc, 0.26) + ';--mark-line:' + acc + ';--focus:' + a(acc, 0.5) +
        ';--t-giornale:' + acc + ';--t-giornale-border:' + acc + ';--t-libro:' + bg + ';--t-libro-border:' + text + ';--t-appunti:' + text + ';--t-appunti-border:' + text +
        ';--t-altro:' + c[3] + ';--t-altro-border:' + acc + ';--g-edge:' + mix(bg, text, 0.2) + ';--g-edge-link:' + acc + ';--g-cluster:' + c[3] + ';--g-cluster-op:0.3;--g-cluster-bd:' + c[3] +
        ';--g-cluster-bg-css:' + a(c[3], 0.3) + ';--g-dot:' + a(text, 0.07) + ';--g-doc:' + acc + ';--g-topic:' + text + ';--g-tag:' + mix(bg, acc, 0.65) + '}';
    }
    return { id: id, name: p[1], light: !!light, colors: [bg, c[3], acc, text] };
  });
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
})();
