// Primary colour: hue wheel + saturation / lightness / opacity sliders in the "Primary" badge.
// --g-color-primary = hsl(var(--g-color-primary-h) var(--g-color-primary-s) var(--g-color-primary-l) / var(--g-color-primary-a))
// The choice is kept in localStorage, so every page (home, articles) uses the same colour.
// Load this script in <head>: the saved colour is applied at once, the picker is wired up after the DOM is ready.
(() => {
  const root = document.documentElement;
  const KEY = 'primary-colour';
  const PROPS = { h: '--g-color-primary-h', s: '--g-color-primary-s', l: '--g-color-primary-l', o: '--g-color-primary-a' };
  const UNITS = { h: '', s: '%', l: '%', o: '%' };
  const read = (k) => parseFloat(getComputedStyle(root).getPropertyValue(PROPS[k]));

  // 1) defaults come from the CSS; then the saved colour (if any) is applied before first paint
  const defaults = {};
  for (const k in PROPS) defaults[k] = read(k);
  let state = { ...defaults };
  try { Object.assign(state, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* ignore */ }

  function set(k, value) {
    state[k] = k === 'h' ? ((Math.round(value) % 360) + 360) % 360 : Number(value);
    root.style.setProperty(PROPS[k], state[k] + UNITS[k]);
  }
  function save() {
    try {
      const same = Object.keys(defaults).every((k) => state[k] === defaults[k]);
      same ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, JSON.stringify(state));
    } catch { /* storage unavailable */ }
  }
  for (const k in state) set(k, state[k]);

  // 2) the picker (only on pages that have it)
  document.addEventListener('DOMContentLoaded', () => {
    const picker = document.querySelector('.picker');
    if (!picker) return;
    const toggle = picker.querySelector('.picker-toggle');
    const pop = picker.querySelector('.picker-pop');
    const wheel = picker.querySelector('.hue-wheel');
    const ranges = [...picker.querySelectorAll('.picker-range')];

    function showHue() {
      wheel.style.setProperty('--a', `${state.h}deg`);
      wheel.setAttribute('aria-valuenow', state.h);
    }
    const setHue = (v) => { set('h', v); showHue(); save(); };

    // angle of the pointer around the wheel centre: 0 at the top, growing clockwise
    function fromPointer(e) {
      const r = wheel.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      setHue((Math.atan2(dx, -dy) * 180) / Math.PI);
    }
    wheel.addEventListener('pointerdown', (e) => { wheel.setPointerCapture(e.pointerId); fromPointer(e); });
    wheel.addEventListener('pointermove', (e) => { if (wheel.hasPointerCapture(e.pointerId)) fromPointer(e); });
    wheel.addEventListener('keydown', (e) => {
      const big = e.shiftKey ? 10 : 1;
      const moves = { ArrowRight: big, ArrowUp: big, ArrowLeft: -big, ArrowDown: -big, PageUp: 30, PageDown: -30 };
      if (e.key in moves) { e.preventDefault(); setHue(state.h + moves[e.key]); }
      if (e.key === 'Home') { e.preventDefault(); setHue(0); }
      if (e.key === 'End') { e.preventDefault(); setHue(359); }
    });

    ranges.forEach((input) => {
      const k = input.dataset.prop;   // s = saturation, l = lightness, o = opacity
      input.value = state[k];
      input.addEventListener('input', () => { set(k, input.value); save(); });
    });

    picker.querySelector('.picker-reset')?.addEventListener('click', () => {
      for (const k in defaults) set(k, defaults[k]);
      ranges.forEach((input) => { input.value = defaults[input.dataset.prop]; });
      showHue();
      save();
    });

    function open(isOpen) {
      pop.hidden = !isOpen;
      toggle.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) wheel.focus();
    }
    toggle.addEventListener('click', () => open(pop.hidden));
    document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !picker.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !pop.hidden) { open(false); toggle.focus(); }
    });

    showHue();
  });
})();
