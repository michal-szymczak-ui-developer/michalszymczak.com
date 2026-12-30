// Testimonials slider: native scroll-snap (swipe on touch, drag/trackpad, keyboard) plus Previous / Next.
// No library needed; the number of visible items (3 / 2 / 1) comes from CSS.
// Auto-advances every AUTOPLAY_MS; a small progress ring shows the time left until the next move.
// It pauses while the mouse is over the slider, while focus is inside it, when it is off-screen
// or the tab is hidden, and it is off entirely for visitors who prefer reduced motion.
(() => {
  const AUTOPLAY_MS = 8000;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('[data-slider]').forEach((root) => {
    const track = root.querySelector('.slider-track');
    const items = [...track.children];
    const prev = root.querySelector('.slider-prev');
    const next = root.querySelector('.slider-next');
    const progress = root.querySelector('.slider-progress');
    const bar = progress?.querySelector('.ring-value');
    const RING = 2 * Math.PI * 10;   // circumference of the r=10 ring
    if (!items.length) return;

    const step = () => items[0].getBoundingClientRect().width +
      parseFloat(getComputedStyle(track).columnGap || 0);
    const perPage = () => Math.max(1, Math.round(track.clientWidth / step()));
    const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;

    function update() {
      prev.disabled = track.scrollLeft <= 1;
      next.disabled = atEnd();
    }
    const behavior = () => (reduceMotion ? 'auto' : 'smooth');
    const go = (dir) => track.scrollBy({ left: dir * step() * perPage(), behavior: behavior() });

    // ---- autoplay -------------------------------------------------------------------------
    let elapsed = 0;          // ms since the last move
    let last = 0;             // timestamp of the previous frame
    let hovered = false, focused = false, visible = false;
    const paused = () => hovered || focused || !visible || document.hidden;

    function tick(now) {
      const dt = now - last;
      last = now;
      if (!paused()) elapsed += dt;
      if (elapsed >= AUTOPLAY_MS) {
        elapsed = 0;
        atEnd() ? track.scrollTo({ left: 0, behavior: behavior() }) : go(1);
      }
      if (bar) bar.style.strokeDashoffset = RING * (1 - Math.min(elapsed / AUTOPLAY_MS, 1));
      progress?.classList.toggle('is-paused', paused());
      requestAnimationFrame(tick);
    }
    const restart = () => { elapsed = 0; };

    prev.addEventListener('click', () => { restart(); go(-1); });
    next.addEventListener('click', () => { restart(); go(1); });
    track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    track.addEventListener('pointerdown', restart);   // the visitor is in control now
    addEventListener('resize', update);
    update();

    if (reduceMotion) { progress?.setAttribute('hidden', ''); return; }

    root.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hovered = true; });
    root.addEventListener('pointerleave', () => { hovered = false; });
    root.addEventListener('focusin', () => { focused = true; });
    root.addEventListener('focusout', () => { focused = false; });
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0.4 }).observe(root);
    requestAnimationFrame((t) => { last = t; tick(t); });
  });
})();
