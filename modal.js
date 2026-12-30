// Modals built on the native <dialog> element (focus trap, Esc and focus return come for free).
// Open with any element that has data-modal="<dialog id>".
(() => {
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-modal]');
    if (opener) {
      const dialog = document.getElementById(opener.dataset.modal);
      if (!dialog) return;
      dialog.showModal();
      dialog.querySelector('.modal-content')?.scrollTo(0, 0);
      window.lenis?.stop();          // keep the page behind from scrolling
      return;
    }
    const dialog = e.target.closest('dialog.modal');
    if (!dialog) return;
    // close button, or a click on the dark backdrop (outside the panel)
    if (e.target.closest('.modal-close') || e.target === dialog) dialog.close();
  });

  // fires for Esc, the close button and backdrop clicks alike
  document.addEventListener('close', (e) => {
    if (e.target.matches?.('dialog.modal')) window.lenis?.start();
  }, true);

  // Table of contents inside a modal: scroll within the dialog instead of the page
  document.addEventListener('click', (e) => {
    const link = e.target.closest('dialog.modal .toc a[href^="#"]');
    if (!link) return;
    const target = document.getElementById(link.getAttribute('href').slice(1));
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();   // keep smooth-scroll (Lenis anchors) away from it
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }, true);
})();
