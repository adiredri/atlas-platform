/* Runs before first paint: applies a saved theme choice so there is no light/dark flash.
   Kept as a separate file because inline scripts are blocked by the artifact CSP. */
(function () {
  try {
    var t = localStorage.getItem('atlas:theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    /* localStorage can be missing or throw inside the sandboxed frame: system theme applies. */
  }
})();
