/* Runs before first paint (render-blocking, from <head>): applies the saved appearance so there is no flash of the wrong
   theme or text size. It only replays what features/prefs/prefs.ts stored under "atlas:prefs" (`applied`), so the mapping
   from a preference to an attribute lives in one place. Kept as a separate file because the CSP blocks inline scripts. */
(function () {
  var root = document.documentElement;
  try {
    var raw = localStorage.getItem('atlas:prefs');
    if (raw) {
      var applied = (JSON.parse(raw) || {}).applied || {};
      var attrs = applied.attrs || {};
      var style = applied.style || {};
      for (var a in attrs) {
        if (/^data-[a-z-]+$/.test(a) && typeof attrs[a] === 'string') root.setAttribute(a, attrs[a]);
      }
      for (var s in style) {
        if (/^--[a-z-]+$/.test(s) && typeof style[s] === 'string') root.style.setProperty(s, style[s]);
      }
    } else {
      var t = localStorage.getItem('atlas:theme');
      if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t);
    }
  } catch (e) {
    /* localStorage can be missing or throw inside a sandboxed frame: the system theme applies. */
  }
  // reading mode only applies on lesson pages; the app keeps this attribute up to date on every navigation
  root.setAttribute('data-page', location.pathname.indexOf('/lesson/') === 0 ? 'lesson' : 'other');
})();
