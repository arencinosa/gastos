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
  async function ocr(id, src) {
    var w = await getWorker(id);
    progress(id, 'ocr');
    var r = await w.recognize(src);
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
