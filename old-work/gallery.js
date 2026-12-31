// Masonry for the old work gallery: the next image always goes to the shortest column, so the order in the HTML reads row by row.
// The columns fill the whole width; there are as many as needed so that no image is shown larger than its own size (630 px), so they can be narrower.
// The size of every image is known from its width / height attributes, so the layout is computed at once, without waiting for the images.
// Without JavaScript the CSS columns of style.css are the fallback.
(() => {
  const grid = document.getElementById('ow-grid');
  if (!grid) return;
  const items = [...grid.children];
  const ratio = (li) => {
    const img = li.querySelector('img');
    return (+img.getAttribute('height')) / (+img.getAttribute('width'));
  };
  const MAX_W = 630;   // the width of the files

  function layout() {
    const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;   // 1rem between the images
    const W = grid.clientWidth;
    const n = Math.max(1, Math.ceil((W + gap) / (MAX_W + gap)));   // the fewest columns that are not wider than the files
    const colW = (W - (n - 1) * gap) / n;
    const tops = new Array(n).fill(0);
    items.forEach((li) => {
      let k = 0;
      for (let i = 1; i < n; i++) if (tops[i] < tops[k]) k = i;
      const h = Math.round(colW * ratio(li));
      li.style.width = colW + 'px';
      li.style.height = h + 'px';
      li.style.left = k * (colW + gap) + 'px';
      li.style.top = tops[k] + 'px';
      tops[k] += h + gap;
    });
    grid.style.height = Math.max(...tops) - gap + 'px';
    grid.classList.add('is-masonry');
  }

  layout();
  let timer;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(layout, 100); });
})();
