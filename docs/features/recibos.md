# Captura de recibos

[← Volver al README](../../README.md)

Un gasto se puede crear a partir de la foto de un recibo, de un PDF o de un correo. La app lee los datos y rellena
el formulario; tú los revisas antes de guardar.

## Escanear

- Al crear un gasto, o con el botón de la cámara de la lista, elige cómo traer el recibo: **Escáner** (solo en el
  APK, ver [Escáner de la red](#escáner-de-la-red)), **Cámara** o **Archivo**. Archivo abre el selector del sistema,
  donde también están Fotos y la galería, y la app ve sola si es una foto, un PDF o un correo.
  En un gasto nuevo son una fila de iconos encima del nombre, para que se vean aunque el teclado ocupe media pantalla,
  junto con **Plantilla** si tienes alguna.
- Se leen el **importe**, la **moneda**, la **fecha y hora**, el **comercio**, la **dirección** (calle y código
  postal), la **ciudad** y el **país**, y se sugiere la **categoría**. Si ya tienes un comercio equivalente, se usa el
  tuyo con su categoría.
- La dirección del recibo se guarda con el gasto (cifrada) y se buscan sus coordenadas en OpenStreetMap, para poder
  ver más adelante los gastos en un mapa y para confirmar el comercio (ver [Cómo se lee](#cómo-se-lee)). Solo se
  envía la dirección (y luego sus coordenadas), nunca el importe ni otros datos.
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
- El comercio, por orden: el remitente (correos), el comercio cuya dirección ya conoces (de un recibo anterior), uno
  de tus comercios que salga en el recibo, la letra más grande de la cabecera (el nombre o el logo), la línea que
  coincide con la web impresa (www.…), una cadena conocida y, si no, la primera línea que parece un nombre.
- Si el lector parte una palabra del nombre con un espacio («La Cant ina»), se vuelve a unir: en un nombre con
  mayúsculas iniciales, un trozo de hasta tres letras en minúscula que no es una partícula (de, la, et, y…) va pegado
  a la palabra anterior. Tus comercios también se reconocen así partidos.
- Cuando se encuentran las coordenadas de la dirección, se pregunta a OpenStreetMap (Overpass) qué comercios hay a
  menos de 80 m. Si uno de ellos sale escrito en el recibo, se usa con su nombre bien escrito («CoSTCO» → «Costco»),
  salvo que ya hayas cambiado el comercio. Solo se envían las coordenadas.
- Al guardar un gasto leído de un recibo, su comercio recuerda la dirección del recibo (cifrada, con el comercio).
  La próxima vez, un recibo con esa dirección se reconoce aunque el nombre no se lea.
- Luego unas reglas buscan el total («Total», «Montant», «Importe»…, sin subtotales ni impuestos), la fecha en
  varios formatos, la hora, el comercio (las primeras líneas que no son dirección ni teléfono; en los correos, el
  remitente), la moneda y el país (códigos postales, TPS/TVQ, símbolos), y adivinan la categoría por palabras clave.
- Tesseract corre en una vista web oculta en el móvil (Expo Go) y en un iframe oculto en la web. La primera vez se
  descargan el lector y los idiomas (unos 6 MB, de jsDelivr); después funciona sin conexión.
- Con fotos torcidas, arrugadas o con poca luz puede fallar: revisa los datos antes de guardar.

## Escáner de la red

Con **Escáner**, la app le pide el escaneo directamente a un escáner o impresora multifunción del mismo wifi, sin la
app del fabricante. Funciona con los que hablan **eSCL** (también llamado AirScan o «AirPrint para escanear»), que
traen casi todas las impresoras con wifi desde 2014, por ejemplo la HP OfficeJet 8022e.

- La primera vez busca los escáneres del wifi (unos segundos) y elige solo si hay uno. También se puede escribir la
  dirección IP de la impresora (sale en su pantalla, en los ajustes de red). El escáner elegido se recuerda en el
  dispositivo.
- Se escanea lo que hay en el **cristal** (el papel de los recibos se atasca en el alimentador), en gris y a 300 ppp.
  Si el escáner no tiene cristal, se usa el alimentador.
- La página escaneada pasa por la misma lectura que una foto. Después se recorta al trozo con texto, para que la
  copia guardada con el gasto sea el recibo y no la página entera.
- Solo en el APK y en la app de iOS: en la web, el navegador no deja que una página https hable con la impresora
  (http y sin permiso para peticiones de otros sitios). Por eso el APK permite conexiones http (`usesCleartextTraffic`)
  e iOS pide permiso para la red local.
- Escáneres sin eSCL (por ejemplo, impresoras HP de antes de 2013 que solo escanean con HP Smart o por USB) no
  aparecen en la búsqueda y la dirección escrita da «No encontré un escáner compatible».
- La búsqueda prueba las direcciones de la subred del wifi (como mucho 254) sin descubrimiento mDNS, para no añadir
  módulos nativos.

## Desde un escáner o desde otra app (menú Compartir)

En Android, Gastos aparece en el menú **Compartir** para imágenes y PDF. Sirve para leer recibos escaneados con la
impresora sin configurar nada en Gastos: la app del escáner hace el escaneo y Gastos solo recibe el archivo.

1. Una sola vez: instala la app de tu impresora (HP Smart para las HP OfficeJet, Canon PRINT para la Pixma) y añade
   la impresora estando en la misma wifi.
2. Pon el recibo en el cristal o en el alimentador y escanea desde esa app. Puedes escanear varios seguidos.
3. Toca **Compartir** y elige **Gastos**.
4. Gastos abre un gasto nuevo y lee el recibo igual que una foto: revisa el importe, el comercio, la fecha y la
   categoría. El gasto se guarda solo, con el recibo adjunto.
5. Si compartiste varios, arriba se ve «Recibo compartido 2 de 5» y **Siguiente recibo** pasa al siguiente. Si no
   escribes el importe de uno, ese se salta.

- Un **PDF de varias páginas** se trata como varios recibos, uno por página (lo normal al escanear varios recibos
  con el alimentador). Cada página se guarda como imagen con su gasto. Si en realidad era un recibo largo, **Es un
  solo recibo: leer el PDF entero** lo lee entero, lo adjunta como PDF y quita sus demás páginas de la tanda.
- Un PDF de una sola página se lee y se guarda como PDF, igual que con **Archivo**.
- Si la página del PDF trae texto (PDF con OCR de la impresora, o una factura digital), se usa ese texto; si es
  solo imagen, se lee con el OCR del teléfono.
- Como mucho 30 recibos por vez, contando las páginas.
- Funciona también con la galería, Archivos, el correo o cualquier app que comparta imágenes o PDF.
- Solo en el APK de Android: en la web no existe el menú Compartir, en Expo Go no está el módulo nativo y en iOS
  haría falta una extensión aparte (no incluida). Al ser un cambio nativo, hace falta instalar un APK nuevo.

## Recibos por correo

- Guarda el correo como `.eml` (o el PDF del recibo) y elígelo con **Archivo**.
- La app extrae el texto, el remitente, el asunto, la fecha y los PDF adjuntos. El asunto va a la nota.

## Recibos escaneados en lote

Para pasar muchos recibos de una vez con la impresora, al crear un gasto se toca **Archivo** (el icono del documento) y se eligen
**varios archivos**: la app pasa sola a la pantalla **Recibos escaneados**. También pasa ahí con un solo PDF
**escaneado** de varias páginas (sin texto propio, como los del alimentador automático); un PDF con texto de varias
páginas, como una factura larga recibida por correo, se lee como un solo recibo.

- Se escanean los recibos a una **carpeta** o al **correo** (con el alimentador automático o en el cristal; si van
  varios en una página, separados). En la pantalla del lote se pueden añadir más con **Elegir archivos** o **Elegir carpeta** (en la web de
  un ordenador, toda la carpeta del escáner con sus subcarpetas).
- Valen PDF, JPG y PNG, y correos guardados (`.eml`) con los escaneos adjuntos, que es lo que manda la impresora con
  «Escanear a correo».
- Con **Un recibo por página** (activado por defecto), cada página de un PDF es un recibo. Las páginas en blanco (el
  dorso al escanear a doble cara) se saltan. Cada página se recorta a lo que tiene tinta, así que un recibo pequeño
  escaneado en el cristal no se guarda como una hoja entera. Un PDF de una sola página se guarda tal cual.
- Todo se lee **en el dispositivo**, igual que un recibo suelto: OCR nativo en el APK y Tesseract y pdf.js en la web.
  Nada pasa por un servidor antes de cifrarse.
- La lista muestra cada recibo con su miniatura, el importe, la fecha, el comercio y la categoría, que se pueden
  corregir; al tocar la miniatura se abre el recibo. Se marcan solos los que tienen importe y no parecen repetidos.
- Avisa de los **posibles duplicados** con las mismas reglas de siempre: con gastos ya registrados (por ejemplo, al
  volver a importar la misma carpeta) y dentro del lote (el mismo recibo escaneado dos veces). Esos quedan sin marcar.
- **Crear N gastos** crea un gasto por recibo marcado, con el recibo cifrado adjunto, el comercio (que aprende su
  categoría), el lugar del recibo y el evento si la fecha cae en un viaje. Sin hora en el recibo, se pone a mediodía.
  Los importes en otra moneda se convierten en la siguiente sincronización.

### Preparar la impresora

En la web, donde no está el botón **Escáner**, la pantalla explica cómo dejar la impresora lista para escanear a una
carpeta o al correo (en el APK no sale: ahí se escanea con **Escáner** o desde la app de la impresora con Compartir):

- **HP OfficeJet Pro 8022e**: no tiene «Escanear a carpeta de red» ni «a correo» en el panel. Se crea un atajo
  (*Shortcut*) en la app HP Smart que guarde en Google Drive, Dropbox u OneDrive, o que mande un correo, en PDF, y se
  lanza desde el panel. Desde un ordenador con el programa de HP también sirve «Escanear a ordenador».
- Se pueden poner varios recibos en la misma página, separados: la app los lee por separado. Los pequeños o arrugados
  pueden atascarse en el alimentador: pegados a una hoja o en el cristal.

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
- Escáner de la red: `src/lib/escl.ts` (protocolo eSCL, sin red), `src/lib/networkScanner.ts` (búsqueda y escaneo),
  `src/components/NetworkScannerSheet.tsx` (elegir escáner)
- Lote de escaneos: `src/lib/receiptBatch.ts` (lógica pura: páginas en blanco, duplicados, gasto de cada recibo),
  `src/lib/scanReader.ts` (lectura de cada archivo, página a página), `src/lib/scanBatch.ts` (paso del formulario
  al lote) y `src/app/scans.tsx` (pantalla)
- Pantalla: `src/components/ReceiptCapture.tsx`, `src/app/expense/[id].tsx`
- Menú Compartir: [expo-share-intent](https://github.com/achorein/expo-share-intent) (filtros de Android en
  `app.json`), `src/components/ShareReceiver.tsx` (recibe y abre el formulario), `src/lib/sharedReceipts.ts` (cola
  de la tanda) y `openSharedReceipt` en `src/lib/receiptFiles.ts` (separa los PDF en páginas con `pdfPages` de
  `src/lib/ocrEngine.ts`)
- Pruebas: `src/lib/__tests__/escl.test.ts`, `src/lib/__tests__/receipts.test.ts`, `src/lib/__tests__/receiptBatch.test.ts`, `src/lib/__tests__/receiptText.test.ts`, `src/lib/__tests__/duplicates.test.ts`
