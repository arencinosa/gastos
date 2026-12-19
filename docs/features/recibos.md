# Captura de recibos

[← Volver al README](../../README.md)

Un gasto se puede crear a partir de la foto de un recibo, de un PDF o de un correo. La app lee los datos y rellena
el formulario; tú los revisas antes de guardar.

## Escanear

- Al crear un gasto, o con el botón de la cámara de la lista, elige **Cámara**, **Galería** o **PDF o correo**.
- Se leen el **importe**, la **moneda**, la **fecha y hora**, el **comercio**, la **dirección** (calle y código
  postal), la **ciudad** y el **país**, y se sugiere la **categoría**. Si ya tienes un comercio equivalente, se usa el
  tuyo con su categoría.
- La dirección del recibo se guarda con el gasto (cifrada) y se buscan sus coordenadas en OpenStreetMap, para poder
  ver más adelante los gastos en un mapa. Solo se envía la dirección, nunca el importe ni otros datos.
- En el APK, **Cámara** abre el escáner de documentos del teléfono: encuentra los bordes del recibo, corrige la
  perspectiva, recorta y quita sombras antes de leerlo (en Expo Go y en la web se usa la cámara normal).
- Si algo no cuadra (por ejemplo, el total no es el subtotal más los impuestos) o no se encuentra la fecha o el
  comercio, el aviso dice qué revisar.
- Con **Elegir el total en la foto** se ve la foto con los importes marcados: tocar uno lo pone como importe.
- Si no se puede leer, el recibo queda adjuntado igual y los datos se escriben a mano.
- En un gasto ya guardado, escanear solo adjunta el recibo y completa lo que faltaba (comercio, categoría,
  nombre), sin tocar el importe ni la fecha.

## Cómo se lee

Todo se lee **en el dispositivo**, gratis y sin cuentas: el recibo no sale de tu móvil u ordenador.

- En el APK, el texto de las fotos se saca con el OCR del teléfono: [ML Kit](https://developers.google.com/ml-kit/vision/text-recognition/v2)
  en Android (el modelo lo descarga Google Play Services al instalar la app, no va dentro del APK) y Apple Vision en
  iOS. Tarda menos de un segundo y no necesita conexión. Si el modelo aún no está, se lee con Tesseract.
- En la web y en Expo Go se usa [Tesseract](https://github.com/naptha/tesseract.js) (inglés, francés y español).
  Los PDF se leen con [pdf.js](https://mozilla.github.io/pdf.js/); si el PDF es escaneado, también con OCR.
- En el APK (y en iOS) la foto se lee dos veces, tal cual y en negativo, para no perder lo que va en blanco sobre
  negro (el total de Costco, por ejemplo). De la segunda lectura solo se añaden las líneas nuevas.
- Cada línea leída lleva su posición en la foto. Con ella se rehacen las filas del recibo (el OCR del teléfono
  suele dar las etiquetas en una columna y los importes en otra) para que cada importe quede junto a su etiqueta.
- La foto se lee a buena resolución (hasta 2400 px de lado) y se guarda una copia más pequeña con el gasto.
- La moneda sale del código (CAD, EUR…) o de símbolos claros (CA$, US$); si no, del país del recibo; un «€» suelto
  solo cuenta si no hay país ni «$» junto a los importes (el OCR a veces lee una «C» o un «$» como «€»).
- La fecha se reconoce en muchos formatos: 2026-12-13, 13/12/2026, 12/13/26, 26/12/13, «13 déc. 2026»,
  «13-Dec-26», «Dec 13, 2026» y también sin año («13 DEC»).
- Luego unas reglas buscan el total («Total», «Montant», «Importe»…, sin subtotales ni impuestos), la fecha en
  varios formatos, la hora, el comercio (las primeras líneas que no son dirección ni teléfono; en los correos, el
  remitente), la moneda y el país (códigos postales, TPS/TVQ, símbolos), y adivinan la categoría por palabras clave.
- Tesseract corre en una vista web oculta en el móvil (Expo Go) y en un iframe oculto en la web. La primera vez se
  descargan el lector y los idiomas (unos 6 MB, de jsDelivr); después funciona sin conexión.
- Con fotos torcidas, arrugadas o con poca luz puede fallar: revisa los datos antes de guardar.

## Recibos por correo

- Guarda el correo como `.eml` (o el PDF del recibo) y elígelo con **PDF o correo**.
- La app extrae el texto, el remitente, el asunto, la fecha y los PDF adjuntos. El asunto va a la nota.

## El recibo se guarda con el gasto

- La foto, el PDF o el texto del correo se guarda **cifrado** con la misma clave que el gasto (la del
  [grupo](grupos.md) si es compartido), en el almacenamiento de fotos. Si el gasto cambia de grupo, se vuelve a
  cifrar. Si el gasto se borra, el recibo se queda con él en la
  [papelera](registro-de-gastos.md#papelera) y se borra cuando el gasto se borra para siempre.
- Se abre con **Ver recibo**. En la [lista](lista-de-gastos.md), los gastos con recibo llevan el icono del recibo.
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

- Lectura en el dispositivo: `src/lib/ocr.ts` (elige el lector), `modules/receipt-ocr` (módulo nativo: ML Kit en
  `android/src/main/java/expo/modules/receiptocr/ReceiptOcrModule.kt`, Apple Vision en `ios/ReceiptOcrModule.swift`;
  el `.gitignore` solo ignora las carpetas `android/` e `ios/` de la raíz, que genera `expo prebuild`), `src/lib/nativeOcr.ts` (OCR y escáner nativos), `src/lib/ocrEngine.ts` (página con
  Tesseract y pdf.js), `src/components/OcrHost.tsx` (WebView oculta), `src/lib/receiptLayout.ts` (filas e importes
  por posición) y `src/lib/receiptText.ts` (reglas y datos dudosos)
- Validación, comercios y correos: `src/lib/receipts.ts`; duplicados: `src/lib/duplicates.ts`; archivos: `src/lib/receiptFiles.ts`
- Pantalla: `src/components/ReceiptCapture.tsx`, `src/app/expense/[id].tsx`
- Pruebas: `src/lib/__tests__/receipts.test.ts`, `src/lib/__tests__/receiptText.test.ts`, `src/lib/__tests__/duplicates.test.ts`
