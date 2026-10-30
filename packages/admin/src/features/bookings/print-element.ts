// Prints one element in the browser's print window. The element is copied into a hidden frame together with the app's
// stylesheets, so the dialog around it (its scrolling and transforms) does not affect the printed page.
export function printElement(element: HTMLElement) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }

  doc.open();
  doc.write('<!doctype html><html><head><title>Receipt</title></head><body></body></html>');
  doc.close();
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => doc.head.appendChild(node.cloneNode(true)));
  doc.body.appendChild(element.cloneNode(true));

  // Wait for the logo (and any other image) to load, so it is on the printed page.
  const images = Array.from(doc.images);
  const ready = Promise.all(images.map((img) => (img.complete ? null : new Promise((done) => (img.onload = img.onerror = done)))));
  ready.then(() => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1000);
  });
}
