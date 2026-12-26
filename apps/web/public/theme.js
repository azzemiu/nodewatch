// Applies the stored theme before the first paint. The application takes over from
// src/features/theme, which uses the same storage key and class.
(function () {
  var stored;
  try {
    stored = localStorage.getItem('nodewatch-theme');
  } catch {
    // Storage is blocked, so the system setting applies.
  }
  var isDark =
    stored === 'dark' || (stored !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', isDark);
})();
