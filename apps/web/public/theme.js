// Applies the stored theme and density before the first paint. The application takes over from
// src/features/theme, which uses the same storage keys, class and attribute.
(function () {
  var root = document.documentElement;
  var stored;
  var density;
  try {
    stored = localStorage.getItem('nodewatch-theme');
    density = localStorage.getItem('nodewatch-density');
  } catch {
    // Storage is blocked, so the system setting applies.
  }
  var isDark =
    stored === 'dark' || (stored !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', isDark);
  if (density === 'compact') root.dataset.density = density;
})();
