/* Sceglie la versione del sito prima che la pagina venga disegnata:
   - mobile:  smartphone → interfaccia leggera
   - desktop: PC, solo se scelta dall'utente → finestre in stile macOS
   - classic: PC e tablet (predefinita) */
(function () {
  var d = document.documentElement;
  var mq = function (q) { return window.matchMedia && window.matchMedia(q).matches; };
  var phone = /Android.+Mobile|iPhone|iPod|Windows Phone/i.test(navigator.userAgent) ||
    (mq('(pointer: coarse)') && Math.min(screen.width, screen.height) < 600) || window.innerWidth < 640;
  var canDesktop = !phone && window.innerWidth >= 1000 && mq('(hover: hover) and (pointer: fine)');
  var want = null;
  try { want = localStorage.getItem('emeroteca-ui'); } catch (e) { /* storage bloccato */ }
  d.dataset.ui = phone ? 'mobile' : (canDesktop && want === 'desktop' ? 'desktop' : 'classic');
  d.dataset.canDesktop = canDesktop ? '1' : '0';
  window.setUiMode = function (m) { try { localStorage.setItem('emeroteca-ui', m); } catch (e) { /* ignora */ } location.reload(); };
})();
