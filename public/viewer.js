import * as pdfjs from '/pdfjs/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';

for (const box of document.querySelectorAll('.pdf')) {
  try {
    const r = await fetch(`/file/${box.dataset.file}`, { headers: { 'X-Viewer': '1' } });
    if (!r.ok) throw new Error();
    const doc = await pdfjs.getDocument({ data: await r.arrayBuffer(), isEvalSupported: false }).promise;
    box.textContent = '';
    // One set of names per page, so long documents stay marked to the end.
    const mark = box.nextElementSibling;
    const names = [...mark.children].slice(0, 30);
    for (let i = 2; i <= doc.numPages; i++) mark.append(...names.map((n) => n.cloneNode(true)));
    const draw = async (canvas) => {
      const p = await doc.getPage(Number(canvas.dataset.page));
      const wide = p.getViewport({ scale: 1 }).width;
      const view = p.getViewport({ scale: (box.clientWidth * Math.min(devicePixelRatio, 2)) / wide });
      canvas.width = view.width; canvas.height = view.height; canvas.style.aspectRatio = `${view.width}/${view.height}`;
      await p.render({ canvas, viewport: view }).promise;
    };
    const seen = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e) => { seen.unobserve(e.target); draw(e.target); }), { rootMargin: '600px' });
    for (let i = 1; i <= doc.numPages; i++) {
      const c = document.createElement('canvas');
      c.dataset.page = i; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Page ${i} of ${doc.numPages}`);
      box.append(c); seen.observe(c);
    }
    box.addEventListener('contextmenu', (e) => e.preventDefault());
  } catch { box.innerHTML = '<p>The document could not be loaded. Refresh the page to try again.</p>'; }
}
