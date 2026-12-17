# Bancos y tarjetas

[← Volver al README](../../README.md)

Importa los extractos que descargas de tu banco para no tener que anotar a mano lo que ya pagaste con tarjeta. La
app concilia cada movimiento con los gastos que ya registraste (a mano o desde un recibo), para no duplicarlos,
crea los que faltan con su categoría y aprende de tus correcciones.

Está en **Ajustes → Bancos y tarjetas**.

## Cuentas y tarjetas

Cada extracto se importa en una cuenta: banco o emisor, tipo (cuenta bancaria o tarjeta de crédito), moneda y,
si se quiere, los últimos 4 dígitos para reconocerla. Bancos previstos:

| Banco | Moneda |
| --- | --- |
| RBC, BNC, MBNA, CIBC, Desjardins, Scotiabank, Wealthsimple | CAD |
| RBC Bank (EE. UU.) | USD |
| Otro banco | CAD o USD |

## Formatos de extracto

- **OFX / QFX / QBO** (el formato «Quicken» o «Money» que ofrecen casi todos los bancos canadienses). Es el más
  fiable: trae un identificador por movimiento y la moneda.
- **CSV**, con o sin cabecera, separado por comas o por punto y coma, en inglés o en francés. La app reconoce las
  columnas de fecha, descripción e importe (una sola columna con signo, débito y crédito por separado, o tipo de
  movimiento más importe), las fechas en formato año-mes-día, mes/día/año o día/mes/año (lo deduce del archivo) y
  los importes con coma o punto decimal. Las pruebas cubren la forma de los CSV de RBC (columnas `CAD$` y `USD$`), CIBC y
  Desjardins (sin cabecera), BNC (en francés, con punto y coma), MBNA y Scotiabank con archivos de ejemplo, y
  Wealthsimple con las primeras líneas de un extracto real (cabeceras como `transaction_date`, tipo, estado y moneda): si el
  extracto real de algún banco no se reconoce, hay que añadir su caso a `src/lib/bankFormats.ts`.
- Cuando el CSV tiene una sola columna de importe, cada banco usa su propio criterio de signo. En una tarjeta, si
  la mayoría de los importes son positivos, se entiende que son compras. En la revisión se pueden **invertir los
  signos** si la app se equivocó.
- Si el CSV trae el estado del movimiento, los rechazados o anulados no se importan. Si trae la categoría del banco
  (Wealthsimple), se usa como pista.
- Los archivos en Windows-1252 (habitual en Desjardins y BNC) se leen con sus acentos.

El extracto se lee y se procesa en el dispositivo: el archivo no se sube a ningún sitio.

## Revisión antes de importar

Nada se guarda hasta confirmar. La pantalla de revisión separa los movimientos en tres grupos:

| Grupo | Qué pasa al confirmar |
| --- | --- |
| **Ya registrados** | El gasto que ya anotaste queda enlazado con el movimiento. No se crea nada nuevo. «No es este gasto» lo pasa a nuevos. |
| **Nuevos** | Se crean como gastos (origen «banco») con el nombre y la categoría propuestos, editables. «Ya lo registré» muestra los gastos parecidos para enlazarlo a mano. |
| **Se ignoran** | Pagos de la tarjeta, traspasos entre cuentas, transferencias Interac, retiradas de efectivo e ingresos en la cuenta (salvo los de una categoría de ingreso). «Importar como gasto» lo pasa a nuevos. |

Los movimientos que ya se importaron o se ignoraron en una importación anterior no se vuelven a proponer, así que
se puede importar un extracto que se solapa con el anterior sin duplicar nada.

### Conciliación

Un movimiento se concilia con un gasto tuyo (o de un grupo, si lo pagaste tú) que aún no esté enlazado cuando:

- el importe coincide al céntimo en la misma moneda, o con un margen del 3 % si el gasto está en otra moneda y se
  compara su conversión;
- o el importe del banco es hasta un 25 % mayor y el comercio coincide (la propina que se añade en el terminal);
- y la fecha del banco está entre 2 días antes y 7 días después de la del gasto (los cargos suelen llegar 1 a 3
  días más tarde).

Si el nombre del comercio o del gasto aparece en la descripción del banco, la coincidencia gana peso. Cada gasto se
enlaza con un solo movimiento, empezando por los pares más claros.

### Posibles duplicados

Antes de crear un movimiento nuevo, la app comprueba si se parece a algo que ya tienes, y si es así lo marca con
**¿Duplicado?** (con un triángulo de aviso) (y avisa arriba de cuántos hay):

- **un gasto ya guardado** que no se concilió: el mismo trayecto (por ejemplo `AIR CANADA YUL-CDG` y un gasto
  «Vuelo YUL → CDG») el mismo día, aunque esté en otra moneda; o el mismo importe y comercio en fechas cercanas,
  también si ese gasto vino del extracto de otra cuenta;
- **otro movimiento del mismo archivo** con el mismo importe y comercio el mismo día (un cargo repetido). Se marca
  solo el segundo.

Cada aviso dice con qué se parece y por qué. **Es este gasto** lo enlaza con el gasto guardado (si aún no viene de
otro extracto) y **Es un duplicado: ignorar** lo descarta sin aprender una regla de ignorar ese comercio. Si no es
un duplicado, basta con importarlo. El resumen final cuenta los duplicados descartados. Las reglas están en
`src/lib/duplicates.ts`.

### Movimientos pendientes («en camino»)

Algunos extractos traen movimientos que el banco aún no ha contabilizado (autorizados o en espera): su importe puede
cambiar (la propina, la gasolinera) o anularse. La app los reconoce por:

- la columna de estado del CSV (`Pending`, `Authorized`, `En attente`, `Pendiente`, `En cours`...);
- una fecha de contabilización vacía, cuando el CSV trae también la fecha de la operación;
- la lista de pendientes del OFX 2 (`<STMTTRNP>`);
- una descripción que empieza por `PENDING` o `EN ATTENTE`.

En la revisión llevan **Pendiente en el banco** (con un reloj de arena). Al importarlos, el gasto queda marcado como pendiente: se ve más
claro y en cursiva en las listas, con **En camino**, y se cuenta aparte de los totales (ver
[Lista de gastos](lista-de-gastos.md#totales)). Si coincide con un gasto que anotaste a mano, ese gasto pasa a pendiente.

Cuando un extracto posterior trae el **cargo definitivo**, se concilia con el pendiente (aunque el banco le dé otra
referencia o el importe haya subido con la propina), el gasto deja de estar pendiente y, si vino del banco, toma el
importe definitivo. La referencia del pendiente queda descartada para no volver a importarlo. También se puede
**Marcar como confirmado** a mano al abrir el gasto. Si el banco anula un pendiente, hay que borrarlo a mano.

### Gastos creados

- Importe en la moneda de la cuenta; la conversión a la moneda principal se completa como en cualquier otro gasto.
- Las compras son gastos; los abonos en una tarjeta que no son pagos se crean como **reembolsos** (importe negativo);
  un ingreso con categoría de ingreso (p. ej. Salario) se crea como ingreso.
- Fecha del movimiento a mediodía (el banco no da la hora). El evento se asigna si la fecha cae dentro de uno.
- La descripción original del banco queda en la nota.

## Categorías automáticas y reglas que aprenden

La categoría propuesta sale de, por orden:

1. **Tus reglas**: si la descripción contiene las palabras de una regla, se aplica su categoría (o se ignora el
   movimiento). Si varias coinciden, gana la más larga.
2. **La categoría aprendida del comercio**, la misma que se usa al registrar a mano.
3. **La categoría que pone el banco** en el extracto, si la trae (Wealthsimple: Restaurants → Restaurantes, «Gas,
   parking, and tolls» → Transporte, Flights → Vuelos…).
4. **Pistas** para comercios frecuentes en Canadá (Tim Hortons → Cafés, IGA/Metro/Provigo → Mercado, SAQ → Bebidas,
   Uber/STM/Opus → Transporte, Netflix → Entretenimiento, depósito de nómina → Salario…).

Las reglas se aprenden solas:

- al cambiar la categoría propuesta de un movimiento;
- al ignorar un movimiento que se iba a importar, o al importar uno que se iba a ignorar;
- al conciliar un movimiento con un gasto que anotaste a mano con su categoría.

En **Bancos y tarjetas → Ver reglas** se pueden revisar, editar, borrar o crear a mano. La regla guarda las palabras
que identifican al comercio, sin números de tienda, ciudades ni prefijos del banco («IDP PURCHASE», «ACHAT»…).

## Conexión directa (más adelante)

La conexión automática con los bancos mediante [Plaid](https://plaid.com) queda para después: necesita una cuenta de
desarrollador de Plaid, confirmar que cubre los bancos de arriba y aceptar su precio. Usará la misma revisión,
conciliación y reglas.

## Datos y privacidad

- Las cuentas (`bank_accounts`) y las reglas (`bank_rules`) son personales y se sincronizan cifradas, como el resto.
- El gasto guarda en `bank_ref` la cuenta y la referencia del movimiento (el FITID del OFX o una huella de la fila
  del CSV); la cuenta guarda la lista de movimientos ignorados.
- Requiere ejecutar la migración `20261215000000_bank_import.sql`. Hasta entonces, la app funciona y sincroniza lo
  demás; las cuentas y las reglas se quedan en el dispositivo hasta que la migración esté aplicada.

## Código

- Pantallas: `src/app/bank/index.tsx` (cuentas), `src/app/bank/review.tsx` (revisión), `src/app/bank/rules.tsx` (reglas)
- Lectura de extractos: `src/lib/bankFormats.ts`; archivo: `src/lib/bankFiles.ts`
- Conciliación e importación: `src/lib/bankImport.ts`
- Categorías y reglas: `src/lib/bankRules.ts`; bancos: `src/lib/banks.ts`
- Pruebas: `src/lib/__tests__/bank.test.ts`
- Migración: `supabase/migrations/20261215000000_bank_import.sql`
