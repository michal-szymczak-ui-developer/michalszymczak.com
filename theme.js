// Dark / light theme switch. The choice is kept in localStorage and applied before first paint
// (load this script in <head>, before the stylesheet is used): <html data-theme="dark|light">.
(() => {
  const root = document.documentElement;
  const KEY = 'theme';
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage unavailable */ }
  const apply = (t) => {
    root.setAttribute('data-theme', t);
    const m = document.querySelector('meta[name="color-scheme"]');
    if (m) m.setAttribute('content', t);
  };
  apply(saved === 'light' ? 'light' : 'dark');   // dark is the default design

  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    const sync = () => {
      const light = root.getAttribute('data-theme') === 'light';
      btn.setAttribute('aria-pressed', String(light));
      btn.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
      btn.querySelector('.theme-label').textContent = light ? 'Light' : 'Dark';
    };
    btn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
      sync();
    });
    sync();
  });
})();
