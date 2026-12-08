// Chargé dans <head>, avant la feuille de style : applique le thème clair/sombre
// avant le premier affichage pour éviter un « flash » de la mauvaise couleur.
// Par défaut le site suit le réglage de l'appareil ; le bouton lune/soleil le remplace.
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* navigation privée */ }

  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function apply() {
    var theme = saved === 'dark' || saved === 'light' ? saved : (mq && mq.matches ? 'dark' : 'light');
    root.setAttribute('data-theme', theme);
  }

  apply();
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', function () { if (!saved) apply(); });
  }

  window.setSiteTheme = function (theme) {
    saved = theme;
    try { localStorage.setItem('theme', theme); } catch (e) { /* navigation privée */ }
    apply();
  };
})();
