/**
 * Página que hace el OCR de los recibos dentro del dispositivo: en el móvil se
 * carga en una WebView oculta (funciona en Expo Go) y en la web en un iframe
 * oculto. Usa Tesseract (texto de imágenes) y pdf.js (texto de PDF; si el PDF
 * es escaneado, se pasa por Tesseract). Los programas y los idiomas se
 * descargan una vez de jsDelivr y el navegador los guarda; el recibo nunca
 * sale del dispositivo.
 */
export const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
export const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.min.mjs';
export const PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
/** Inglés, francés y español: recibos de Canadá, EE. UU. y viajes. */
export const OCR_LANGS = ['eng', 'fra', 'spa'];

export const OCR_ENGINE_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<script src="${TESSERACT_URL}"></script></head>
<body><script>
(function () {
  var LANGS = ${JSON.stringify(OCR_LANGS)};
  var worker = null;
  function send(m) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m));
    else parent.postMessage(Object.assign({ __ocrReply: true }, m), '*');
  }
  function progress(id, stage) { send({ id: id, progress: stage }); }
  function getWorker(id) {
    if (!worker) {
      progress(id, 'load');
      worker = Tesseract.createWorker(LANGS, 1, {}).catch(function (e) { worker = null; throw e; });
    }
    return worker;
  }
  function bytesOf(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function loadImage(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('image')); };
      img.src = src;
    });
  }
  // Fotos de recibos: se recorta el papel (lo claro) para que el fondo no
  // confunda al OCR, y se pasa a grises con el contraste estirado.
  function enhance(source, width, height) {
    var scale = Math.min(1, 2000 / Math.max(width, height));
    width = Math.round(width * scale); height = Math.round(height * scale);
    var canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, width, height);
    var px = ctx.getImageData(0, 0, width, height).data, n = width * height;
    var gray = new Uint8ClampedArray(n), hist = new Uint32Array(256), i, j, x, y;
    for (i = 0, j = 0; i < n; i++, j += 4) {
      gray[i] = (px[j] * 299 + px[j + 1] * 587 + px[j + 2] * 114) / 1000;
      hist[gray[i]]++;
    }
    // umbral de Otsu entre papel y fondo
    var sum = 0, sumB = 0, wB = 0, best = 0, thr = 128;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = n - wB; if (!wF) break;
      sumB += i * hist[i];
      var d = sumB / wB - (sum - sumB) / wF, between = wB * wF * d * d;
      if (between > best) { best = between; thr = i; }
    }
    // filas y columnas con bastante papel
    var rows = new Uint32Array(height), cols = new Uint32Array(width);
    for (y = 0; y < height; y++) for (x = 0; x < width; x++) if (gray[y * width + x] > thr) { rows[y]++; cols[x]++; }
    function span(a, len, other) {
      var lo = 0, hi = len - 1, min = other * 0.25;
      while (lo < len && a[lo] < min) lo++;
      while (hi > lo && a[hi] < min) hi--;
      return [lo, hi];
    }
    var ry = span(rows, height, width), rx = span(cols, width, height);
    var x0 = rx[0], x1 = rx[1], y0 = ry[0], y1 = ry[1];
    // solo si el papel es una parte clara de la foto; si no, la foto entera
    if ((x1 - x0) * (y1 - y0) < n * 0.12) { x0 = 0; y0 = 0; x1 = width - 1; y1 = height - 1; }
    var m = Math.round(Math.min(width, height) * 0.02);
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
    x1 = Math.min(width - 1, x1 + m); y1 = Math.min(height - 1, y1 + 2 * m);
    var cw = x1 - x0 + 1, ch = y1 - y0 + 1, cn = cw * ch;
    // Se divide cada punto por la media de su entorno: quita sombras y pliegues
    // y deja el papel blanco aunque la luz no sea pareja.
    var sat = new Uint32Array((cw + 1) * (ch + 1)), W = cw + 1;
    for (y = 0; y < ch; y++) {
      var rowSum = 0;
      for (x = 0; x < cw; x++) {
        rowSum += gray[(y + y0) * width + x + x0];
        sat[(y + 1) * W + x + 1] = sat[y * W + x + 1] + rowSum;
      }
    }
    var r = Math.max(8, Math.round(Math.max(cw, ch) / 50));
    var flat = new Float32Array(cn), h2 = new Uint32Array(256);
    for (y = 0, i = 0; y < ch; y++) {
      var ya = Math.max(0, y - r), yb = Math.min(ch, y + r + 1);
      for (x = 0; x < cw; x++, i++) {
        var xa = Math.max(0, x - r), xb = Math.min(cw, x + r + 1);
        var mean = (sat[yb * W + xb] - sat[ya * W + xb] - sat[yb * W + xa] + sat[ya * W + xa]) / ((yb - ya) * (xb - xa));
        var f = Math.min(255, (gray[(y + y0) * width + x + x0] * 255) / (mean + 1));
        flat[i] = f; h2[f | 0]++;
      }
    }
    // contraste: el 2 % más oscuro a negro
    var lo = 0, acc = 0;
    while (lo < 254 && (acc += h2[lo]) < cn * 0.02) lo++;
    var range = Math.max(1, 250 - lo);
    var out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    var octx = out.getContext('2d');
    var img = octx.createImageData(cw, ch), op = img.data;
    for (i = 0, j = 0; i < cn; i++, j += 4) {
      op[j] = op[j + 1] = op[j + 2] = ((flat[i] - lo) * 255) / range;
      op[j + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    return out;
  }
  async function ocr(id, src) {
    var w = await getWorker(id);
    progress(id, 'ocr');
    var input = src;
    try {
      if (typeof src === 'string') {
        var img = await loadImage(src);
        input = enhance(img, img.naturalWidth, img.naturalHeight);
      } else input = enhance(src, src.width, src.height);
    } catch (e) { input = src; }
    var r = await w.recognize(input);
    return r.data.text || '';
  }
  var pdfjsP = null;
  function getPdfjs() {
    if (!pdfjsP) pdfjsP = (async function () {
      var lib = await import('${PDFJS_URL}');
      // un worker de otro origen no se puede crear directamente: se pasa por un blob
      var code = await (await fetch('${PDFJS_WORKER_URL}')).text();
      lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      return lib;
    })().catch(function (e) { pdfjsP = null; throw e; });
    return pdfjsP;
  }
  async function pdfText(id, b64) {
    progress(id, 'pdf');
    var lib = await getPdfjs();
    var doc = await lib.getDocument({ data: bytesOf(b64) }).promise;
    var pages = [];
    for (var n = 1; n <= Math.min(doc.numPages, 4); n++) {
      var page = await doc.getPage(n);
      var tc = await page.getTextContent();
      // una línea por cada altura distinta en la página
      var text = '', lastY = null;
      tc.items.forEach(function (it) {
        if (!('str' in it)) return;
        var y = it.transform ? it.transform[5] : lastY;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && !/\\n$/.test(text)) text += '\\n';
        else if (text && !/[\\s]$/.test(text)) text += ' ';
        text += it.str || '';
        if (it.hasEOL) text += '\\n';
        lastY = y;
      });
      if (text.replace(/\\s+/g, '').length < 20) {
        // PDF escaneado: se dibuja la página y se le pasa el OCR
        var vp = page.getViewport({ scale: 2 });
        var canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, canvas: canvas }).promise;
        text = await ocr(id, canvas);
      }
      pages.push(text);
    }
    return pages.join('\\n\\n');
  }
  async function handle(msg) {
    if (!msg || !msg.id) return;
    try {
      var text = msg.kind === 'pdf' ? await pdfText(msg.id, msg.base64) : await ocr(msg.id, 'data:image/jpeg;base64,' + msg.base64);
      send({ id: msg.id, text: text });
    } catch (e) {
      send({ id: msg.id, error: String((e && e.message) || e) });
    }
  }
  window.__ocr = handle;
  window.addEventListener('message', function (e) { if (e.data && e.data.__ocr) handle(e.data); });
  send({ ready: true, ok: typeof Tesseract !== 'undefined' });
})();
</script></body></html>`;
