# Captura de recibos

[← Volver al README](../../README.md)

Un gasto se puede crear a partir de la foto de un recibo, de un PDF o de un correo. La app lee los datos y rellena
el formulario; tú los revisas antes de guardar.

## Escanear

- Al crear un gasto, o con el botón 📷 de la lista, elige **Cámara**, **Galería** o **PDF o correo**.
- Se leen el **importe**, la **moneda**, la **fecha y hora**, el **comercio**, la **ciudad** y el **país**, y se
  sugiere la **categoría**. Si ya tienes un comercio equivalente, se usa el tuyo con su categoría.
- Si no se puede leer, el recibo queda adjuntado igual y los datos se escriben a mano.
- En un gasto ya guardado, escanear solo adjunta el recibo y completa lo que faltaba (comercio, categoría,
  nombre), sin tocar el importe ni la fecha.

## Cómo se lee

Todo se lee **en el dispositivo**, gratis y sin cuentas: el recibo no sale de tu móvil u ordenador.

- El texto de las fotos se saca con OCR ([Tesseract](https://github.com/naptha/tesseract.js), inglés, francés y
  español) y el de los PDF con [pdf.js](https://mozilla.github.io/pdf.js/); si el PDF es escaneado, también con OCR.
- Luego unas reglas buscan el total («Total», «Montant», «Importe»…, sin subtotales ni impuestos), la fecha en
  varios formatos, la hora, el comercio (las primeras líneas que no son dirección ni teléfono; en los correos, el
  remitente), la moneda y el país (códigos postales, TPS/TVQ, símbolos), y adivinan la categoría por palabras clave.
- En el móvil corre en una vista web oculta, así que funciona en Expo Go; en la web, en un iframe oculto.
- La primera vez se descargan el lector y los idiomas (unos 6 MB, de jsDelivr); después funciona sin conexión.
- Con fotos torcidas, arrugadas o con poca luz puede fallar: revisa los datos antes de guardar.

## Recibos por correo

- Guarda el correo como `.eml` (o el PDF del recibo) y elígelo con **PDF o correo**.
- La app extrae el texto, el remitente, el asunto, la fecha y los PDF adjuntos. El asunto va a la nota.

## El recibo se guarda con el gasto

- La foto, el PDF o el texto del correo se guarda **cifrado** con la misma clave que el gasto (la del
  [grupo](grupos.md) si es compartido), en el almacenamiento de fotos. Si el gasto cambia de grupo, se vuelve a
  cifrar. Si el gasto se borra, el recibo se queda con él en la
  [papelera](registro-de-gastos.md#papelera) y se borra cuando el gasto se borra para siempre.
- Se abre con **Ver recibo**. En la [lista](lista-de-gastos.md), los gastos con recibo llevan 🧾.
- Sin conexión se guarda en el dispositivo y se sube en la siguiente [sincronización](sincronizacion.md).
- No necesita migración: los campos nuevos viajan cifrados dentro del gasto.

## Comercios y duplicados

- Los nombres se limpian: «MERCADONA 1234» pasa a «Mercadona», «SQ *CAFE OLIMPICO» a «Cafe Olimpico».
- Al crear un gasto (o al escanear), se avisa con un enlace al existente, y el motivo, si hay otro:
  - con el mismo importe y moneda, fecha cercana (±2 días) y el mismo comercio (o sin comercio);
  - del mismo comercio con menos de una hora de diferencia y un importe parecido (±30 %): dos recibos de Uber del
    mismo viaje, uno con la propina;
  - con el mismo trayecto el mismo día (`YUL-CDG`, «Montreal → París» en el nombre o la nota), en cualquier moneda.
- Las mismas reglas avisan al [importar un extracto](bancos-y-tarjetas.md#posibles-duplicados).

## Código

- Lectura en el dispositivo: `src/lib/ocrEngine.ts` (página con Tesseract y pdf.js), `src/lib/ocr.ts`,
  `src/components/OcrHost.tsx` (WebView oculta) y `src/lib/receiptText.ts` (reglas)
- Validación, comercios y correos: `src/lib/receipts.ts`; duplicados: `src/lib/duplicates.ts`; archivos: `src/lib/receiptFiles.ts`
- Pantalla: `src/components/ReceiptCapture.tsx`, `src/app/expense/[id].tsx`
- Pruebas: `src/lib/__tests__/receipts.test.ts`, `src/lib/__tests__/receiptText.test.ts`, `src/lib/__tests__/duplicates.test.ts`
