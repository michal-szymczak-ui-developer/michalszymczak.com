// Smooth, slightly inertial page scrolling (Lenis, vendored in vendor/lenis/).
(() => {
  if (typeof Lenis === 'undefined') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const lenis = new Lenis({
    lerp: 0.08,          // lower = longer glide (more inertia); 1 = no smoothing
    wheelMultiplier: 1,
    smoothWheel: true,
    anchors: true,       // #links scroll smoothly too
  });

  const raf = (time) => {
    lenis.raf(time);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);

  window.lenis = lenis;
})();
