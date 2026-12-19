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
  // Fotos de recibos: se busca el papel (lo claro) en una copia pequeña, se
  // recorta de la foto original a buena resolución para que el fondo no
  // confunda al OCR, y se pasa a grises con el contraste estirado.
  // Devuelve el lienzo y cómo llevar sus puntos a la foto original.
  function enhance(source, width, height) {
    var a = Math.min(1, 1000 / Math.max(width, height));
    var sw = Math.max(1, Math.round(width * a)), sh = Math.max(1, Math.round(height * a));
    var small = document.createElement('canvas');
    small.width = sw; small.height = sh;
    var sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(source, 0, 0, sw, sh);
    var spx = sctx.getImageData(0, 0, sw, sh).data, sn = sw * sh;
    var sgray = new Uint8ClampedArray(sn), hist = new Uint32Array(256), i, j, x, y;
    for (i = 0, j = 0; i < sn; i++, j += 4) {
      sgray[i] = (spx[j] * 299 + spx[j + 1] * 587 + spx[j + 2] * 114) / 1000;
      hist[sgray[i]]++;
    }
    // umbral de Otsu entre papel y fondo
    var sum = 0, sumB = 0, wB = 0, best = 0, thr = 128;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      var wF = sn - wB; if (!wF) break;
      sumB += i * hist[i];
      var d = sumB / wB - (sum - sumB) / wF, between = wB * wF * d * d;
      if (between > best) { best = between; thr = i; }
    }
    // filas y columnas con bastante papel
    var rows = new Uint32Array(sh), cols = new Uint32Array(sw);
    for (y = 0; y < sh; y++) for (x = 0; x < sw; x++) if (sgray[y * sw + x] > thr) { rows[y]++; cols[x]++; }
    function span(arr, len, other) {
      var lo = 0, hi = len - 1, min = other * 0.25;
      while (lo < len && arr[lo] < min) lo++;
      while (hi > lo && arr[hi] < min) hi--;
      return [lo, hi];
    }
    var ry = span(rows, sh, sw), rx = span(cols, sw, sh);
    var x0 = rx[0], x1 = rx[1], y0 = ry[0], y1 = ry[1];
    // solo si el papel es una parte clara de la foto; si no, la foto entera
    if ((x1 - x0) * (y1 - y0) < sn * 0.12) { x0 = 0; y0 = 0; x1 = sw - 1; y1 = sh - 1; }
    var m = Math.round(Math.min(sw, sh) * 0.02);
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
    x1 = Math.min(sw - 1, x1 + m); y1 = Math.min(sh - 1, y1 + 2 * m);
    // el recorte, de la foto original (como mucho 2400 px de lado)
    var X0 = x0 / a, Y0 = y0 / a, CW = Math.min(width - X0, (x1 - x0 + 1) / a), CH = Math.min(height - Y0, (y1 - y0 + 1) / a);
    var k = Math.max(1, Math.max(CW, CH) / 2400);
    var cw = Math.max(1, Math.round(CW / k)), ch = Math.max(1, Math.round(CH / k)), cn = cw * ch;
    var crop = document.createElement('canvas');
    crop.width = cw; crop.height = ch;
    var cctx = crop.getContext('2d', { willReadFrequently: true });
    cctx.drawImage(source, X0, Y0, CW, CH, 0, 0, cw, ch);
    var px = cctx.getImageData(0, 0, cw, ch).data, gray = new Uint8ClampedArray(cn);
    for (i = 0, j = 0; i < cn; i++, j += 4) gray[i] = (px[j] * 299 + px[j + 1] * 587 + px[j + 2] * 114) / 1000;
    // Se divide cada punto por la media de su entorno: quita sombras y pliegues
    // y deja el papel blanco aunque la luz no sea pareja.
    var sat = new Uint32Array((cw + 1) * (ch + 1)), W = cw + 1;
    for (y = 0; y < ch; y++) {
      var rowSum = 0;
      for (x = 0; x < cw; x++) {
        rowSum += gray[y * cw + x];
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
        var f = Math.min(255, (gray[i] * 255) / (mean + 1));
        flat[i] = f; h2[f | 0]++;
      }
    }
    // contraste: el 2 % más oscuro a negro
    var lo = 0, acc = 0;
    while (lo < 254 && (acc += h2[lo]) < cn * 0.02) lo++;
    var range = Math.max(1, 250 - lo);
    var img = cctx.createImageData(cw, ch), op = img.data;
    for (i = 0, j = 0; i < cn; i++, j += 4) {
      op[j] = op[j + 1] = op[j + 2] = ((flat[i] - lo) * 255) / range;
      op[j + 3] = 255;
    }
    cctx.putImageData(img, 0, 0);
    return { canvas: crop, x0: X0, y0: Y0, k: k };
  }
  // Texto de la imagen y cada línea con su sitio (en fracciones de la imagen original).
  async function ocr(id, src) {
    var w = await getWorker(id);
    progress(id, 'ocr');
    var input = src, map = null, W = 0, H = 0;
    try {
      var el = typeof src === 'string' ? await loadImage(src) : src;
      W = el.naturalWidth || el.width; H = el.naturalHeight || el.height;
      map = enhance(el, W, H);
      input = map.canvas;
    } catch (e) { input = src; map = null; }
    var r = await w.recognize(input, {}, { text: true, blocks: true });
    var lines = [], words = [];
    function toBox(bb) {
      return {
        x: (map.x0 + bb.x0 * map.k) / W, y: (map.y0 + bb.y0 * map.k) / H,
        w: ((bb.x1 - bb.x0) * map.k) / W, h: ((bb.y1 - bb.y0) * map.k) / H,
      };
    }
    if (map && W && H) {
      (r.data.blocks || []).forEach(function (b) {
        (b.paragraphs || []).forEach(function (p) {
          (p.lines || []).forEach(function (l) {
            var t = (l.text || '').trim(), bb = l.bbox;
            if (!t || !bb) return;
            lines.push({ text: t, box: toBox(bb) });
            // las palabras sueltas: Tesseract junta en una línea los textos de
            // recibos puestos uno al lado del otro, y por ellas se ven los huecos
            (l.words || []).forEach(function (wd) {
              var wt = (wd.text || '').trim();
              if (wt && wd.bbox && wd.confidence > 30) words.push(toBox(wd.bbox));
            });
          });
        });
      });
    }
    return { text: r.data.text || '', lines: lines, words: words };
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
  // texto de una página
  async function pageText(page) {
    return textOf(await page.getTextContent());
  }
  // una línea por cada altura distinta en la página
  function textOf(tc) {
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
    return text;
  }
  async function pdfText(id, b64) {
    progress(id, 'pdf');
    var lib = await getPdfjs();
    var doc = await lib.getDocument({ data: bytesOf(b64) }).promise;
    var pages = [];
    for (var n = 1; n <= Math.min(doc.numPages, 4); n++) {
      var page = await doc.getPage(n);
      var text = await pageText(page);
      if (text.replace(/\\s+/g, '').length < 20) {
        // PDF escaneado: se dibuja la página y se le pasa el OCR
        var vp = page.getViewport({ scale: 2 });
        var canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, canvas: canvas }).promise;
        text = (await ocr(id, canvas)).text;
      }
      pages.push(text);
    }
    return pages.join('\\n\\n');
  }
  // PDF de un escáner con varios recibos, uno por página (lotes con el
  // alimentador automático): se abre una vez y se pide página a página.
  var docs = {};
  async function pdfOpen(id, b64) {
    progress(id, 'pdf');
    var lib = await getPdfjs();
    var doc = await lib.getDocument({ data: bytesOf(b64) }).promise;
    var key = 'doc' + id;
    docs[key] = doc;
    return { doc: key, count: doc.numPages };
  }
  // Recuadro con tinta de la página (en una copia pequeña): un recibo
  // escaneado en el cristal ocupa solo una parte de la hoja. null si está en blanco.
  function inkBox(canvas) {
    var a = Math.min(1, 600 / Math.max(canvas.width, canvas.height));
    var sw = Math.max(1, Math.round(canvas.width * a)), sh = Math.max(1, Math.round(canvas.height * a));
    var small = document.createElement('canvas');
    small.width = sw; small.height = sh;
    var sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(canvas, 0, 0, sw, sh);
    var px = sctx.getImageData(0, 0, sw, sh).data;
    var rows = new Uint32Array(sh), cols = new Uint32Array(sw), x, y, i;
    for (y = 0, i = 0; y < sh; y++) for (x = 0; x < sw; x++, i += 4) {
      if ((px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000 < 160) { rows[y]++; cols[x]++; }
    }
    // se ignoran las motas sueltas y el borde oscuro que dejan algunos escáneres
    function span(arr, len) {
      var lo = 0, hi = len - 1, min = 2;
      while (lo < len && arr[lo] < min) lo++;
      while (hi > lo && arr[hi] < min) hi--;
      return lo >= hi ? null : [lo, hi];
    }
    var ry = span(rows, sh), rx = span(cols, sw);
    if (!ry || !rx) return null;
    var m = Math.round(Math.max(sw, sh) * 0.02);
    var x0 = Math.max(0, rx[0] - m), y0 = Math.max(0, ry[0] - m);
    var x1 = Math.min(sw, rx[1] + m), y1 = Math.min(sh, ry[1] + m);
    return { x: x0 / a, y: y0 / a, w: (x1 - x0) / a, h: (y1 - y0) / a };
  }
  function jpeg(canvas, box, maxSide, quality) {
    var k = Math.min(1, maxSide / Math.max(box.w, box.h));
    var out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(box.w * k)); out.height = Math.max(1, Math.round(box.h * k));
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    return { canvas: out, base64: out.toDataURL('image/jpeg', quality).split(',')[1] };
  }
  // Una página: su texto (el del PDF o, si es escaneado y msg.ocr, el del OCR),
  // la imagen recortada para leerla (hasta 2400 px) y una copia para guardarla.
  async function pdfPage(id, key, n, withOcr) {
    var doc = docs[key];
    if (!doc) throw new Error('pdf');
    progress(id, 'pdf');
    var page = await doc.getPage(n);
    var text = textOf(await page.getTextContent());
    var base = page.getViewport({ scale: 1 });
    var vp = page.getViewport({ scale: Math.min(4, 3000 / Math.max(base.width, base.height)) });
    var canvas = document.createElement('canvas');
    canvas.width = vp.width; canvas.height = vp.height;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas: canvas }).promise;
    var box = inkBox(canvas);
    if (!box) return { blank: true, text: '' };
    var read = jpeg(canvas, box, 2400, 0.85), stored = jpeg(canvas, box, 1600, 0.75);
    var res = { text: text, image: read.base64, width: read.canvas.width, height: read.canvas.height, stored: stored.base64, scanned: false };
    if (text.replace(/\\s+/g, '').length < 20) {
      res.scanned = true;
      res.text = withOcr ? (await ocr(id, read.canvas)).text : '';
    }
    if (withOcr) res.image = null; // ya leída: no hace falta mandarla
    return res;
  }
  // Cada página por separado (varios recibos escaneados en un PDF): su texto,
  // si el PDF lo trae, y la página dibujada en JPEG para leerla y guardarla.
  async function pdfPages(id, b64, max) {
    progress(id, 'pdf');
    var lib = await getPdfjs();
    var doc = await lib.getDocument({ data: bytesOf(b64) }).promise;
    var out = [];
    for (var n = 1; n <= Math.min(doc.numPages, max || 20); n++) {
      var page = await doc.getPage(n);
      var text = await pageText(page);
      var base = page.getViewport({ scale: 1 });
      // unos 2000 px de lado mayor: letra legible sin pasarse de memoria
      var vp = page.getViewport({ scale: Math.min(3, 2000 / Math.max(base.width, base.height)) });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas: canvas }).promise;
      var jpeg = canvas.toDataURL('image/jpeg', 0.85);
      out.push({ text: text.replace(/\\s+/g, '').length < 20 ? null : text, jpeg: jpeg.slice(jpeg.indexOf(',') + 1), width: canvas.width, height: canvas.height });
    }
    return { pages: out, total: doc.numPages };
  }
  async function handle(msg) {
    if (!msg || !msg.id) return;
    try {
      if (msg.kind === 'pdfPages') send(Object.assign({ id: msg.id }, await pdfPages(msg.id, msg.base64, msg.max)));
      else if (msg.kind === 'pdfOpen') send(Object.assign({ id: msg.id }, await pdfOpen(msg.id, msg.base64)));
      else if (msg.kind === 'pdfPage') send(Object.assign({ id: msg.id }, await pdfPage(msg.id, msg.doc, msg.page, msg.ocr)));
      else if (msg.kind === 'pdfClose') {
        if (docs[msg.doc]) { docs[msg.doc].destroy(); delete docs[msg.doc]; }
        send({ id: msg.id, text: '' });
      }
      else if (msg.kind === 'pdf') send({ id: msg.id, text: await pdfText(msg.id, msg.base64) });
      else {
        var res = await ocr(msg.id, 'data:image/jpeg;base64,' + msg.base64);
        send({ id: msg.id, text: res.text, lines: res.lines, words: res.words });
      }
    } catch (e) {
      send({ id: msg.id, error: String((e && e.message) || e) });
    }
  }
  window.__ocr = handle;
  window.addEventListener('message', function (e) { if (e.data && e.data.__ocr) handle(e.data); });
  send({ ready: true, ok: typeof Tesseract !== 'undefined' });
})();
</script></body></html>`;
