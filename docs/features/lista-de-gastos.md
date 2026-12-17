# Lista de gastos

[← Volver al README](../../README.md)

La pestaña **Gastos** es la pantalla de inicio.

- **Tarjeta de resumen**: lo gastado **este mes** en grande, la comparación con el mes anterior y, debajo, lo de
  **hoy**. Arriba a la derecha, un indicador compacto del estado de la [sincronización](sincronizacion.md).
- Los gastos de cada día (o de cada grupo, evento o categoría, según el orden) van juntos en una **tarjeta**, con la
  cabecera de la sección encima: el día en mayúsculas pequeñas, una flecha para plegarla y el total.
- **Análisis** del mes en curso, debajo del resumen: gráfico circular por categoría, comercio, evento, semana o
  país, con importe y porcentaje (tus gastos y tu parte de los compartidos). Tocar una fila abre su desglose.
  «Este mes» con la flecha la pliega; el estado se guarda en cada dispositivo.
- **Comparación con el mes anterior**: ver [Mes anterior](#mes-anterior).
- Los gastos de los eventos marcados [fuera de los gastos globales](eventos.md#datos-del-evento) no suman en Hoy,
  Este mes ni el análisis; si el evento además los oculta, tampoco salen en la lista.
- **Búsqueda** por nombre, comercio, categoría, evento, ciudad o etiqueta (`#deducible`). La X del buscador borra lo
  escrito; si nada coincide, la lista lo dice y propone quitar el filtro.
- **Filtro por etiqueta** bajo el orden. Ver [Etiquetas](etiquetas.md).
- Gastos agrupados por día (o por grupo, evento, categoría o importe: ver [Ordenar](#ordenar)). Al tocar uno se
  abre para editarlo.
- **Deslizar hacia abajo** sincroniza al momento.
- Botón flotante para añadir un gasto.

## Mes anterior

El resumen y el Análisis comparan el mes en curso con **el mismo tramo del mes anterior**: el 14 de diciembre se
compara del 1 al 14 de diciembre con del 1 al 14 de noviembre (si el mes anterior es más corto, hasta su último día).
Así, a mitad de mes no se compara lo que llevas con un mes entero.

- Bajo «Este mes», la variación del total: «▼ 8% vs. 1–14 nov». Solo aparece si el mes anterior tuvo gastos.
- En el Análisis, cada fila muestra su variación por categoría, comercio, evento o país, y debajo de la leyenda el
  total del mes anterior con su variación. Por semana solo se compara el total, porque las semanas no tienen pareja.
- **▲ en rojo** = gastas más; **▼ en verde** = gastas menos; **=** = menos de un 1 % de diferencia; **nuevo** = no
  había gastos de esa fila en el mes anterior.

Se cuentan igual que los totales: tus gastos personales y tu parte de los compartidos, sin ingresos.

## Seleccionar varios

**Seleccionar** (bajo «Ordenar por») o una pulsación larga sobre un gasto activan el modo selección: cada gasto
muestra una casilla, tocar el encabezado de una sección marca o desmarca todos los suyos y **Todos** marca los que
se ven (respeta la búsqueda). Abajo aparecen las acciones:

- **Añadir a evento**: elige el evento, o **Quitar del evento**. Si el evento es de un [grupo](grupos.md), se
  ofrece repartir también los gastos en ese grupo (activado por defecto, como al crear un gasto en él).
- **Compartir en grupo** (solo si perteneces a alguno): elige el grupo, o **Solo mío** para dejar de compartirlos.
  Se reparten a partes iguales entre todos los miembros; si quien pagó no es miembro, pasa a figurar que pagaste
  tú. El reparto de cada gasto se puede ajustar después. Los recibos se vuelven a cifrar con la clave del grupo.
- **Borrar**: pide un segundo toque («¿Borrar 3 gastos?») y los lleva todos a la [papelera](registro-de-gastos.md#papelera),
  con sus recibos. Un aviso con **Deshacer** los recupera de una vez durante unos segundos; después se pueden
  recuperar uno a uno desde la papelera durante 30 días.

Solo quien creó un gasto puede cambiar su grupo y los pagos para saldar deudas no se mueven: esos se omiten y el
aviso final lo dice («1 gasto sin mover…»). Los importes en la moneda del evento o del grupo que falten se
calculan como siempre, al sincronizar.

## Ordenar

Bajo la búsqueda, **Ordenar por** cambia cómo se agrupa la lista. La elección se sincroniza entre dispositivos.

| Orden | Secciones | Dentro de cada sección |
| --- | --- | --- |
| Fecha (por defecto) | Un día cada una, del más reciente al más antiguo | Del más reciente al más antiguo |
| Grupo | Un grupo cada una, por nombre; al final, **Personales** | Del más reciente al más antiguo |
| Evento | Un evento cada una, del que empezó más tarde al primero; al final, **Sin evento** | Del más reciente al más antiguo |
| Categoría | De la que suma más a la que menos; al final, **Sin categoría** | Del más reciente al más antiguo |
| Importe | Una sola sección | Del mayor importe al menor |

Cada encabezado muestra tu parte del total de la sección. Fuera del orden por fecha, cada gasto muestra su fecha
corta al principio («13 dic») y se omite el dato que ya dice el encabezado (el grupo o el evento).

### Plegar secciones

Tocar el encabezado de una sección la pliega (▸) o la despliega (▾): plegada solo queda el encabezado, con el
número de gastos que esconde y su total, y se ve enseguida la siguiente sección. **Plegar todo** / **Desplegar
todo** (junto a «Seleccionar») lo hace con todas a la vez. Qué secciones están plegadas se recuerda por separado
para cada orden mientras la pantalla está abierta. En modo selección, tocar el encabezado marca la sección y la
flecha sigue plegándola.

Las listas de gastos de un evento, de un grupo y de los desgloses (al tocar una fila de un análisis) tienen
también **Ordenar por** y secciones plegables, con los órdenes que tienen sentido en cada una (por ejemplo, en un
evento no se ordena por evento). Ahí los totales de cada sección son los de esa lista (el del evento en su
moneda, el del grupo en la suya) y la elección de orden no se guarda.

## Datos visibles

En **Ajustes → Lista de gastos** se elige qué datos aparecen bajo el nombre de cada gasto y en qué orden. La misma
lista se aplica a todos los gastos, personales y compartidos. La preferencia se sincroniza entre dispositivos.

| Dato | Se muestra |
| --- | --- |
| Grupo (icono de personas) | Solo en gastos compartidos |
| Quién pagó (icono de tarjeta) | Solo en gastos compartidos («tú» si fuiste tú) |
| Tu parte (icono de persona) | Solo en gastos compartidos |
| Días repartidos (icono de flechas) | Solo si el gasto se reparte en varios días |
| Fuera del promedio diario (círculo tachado) | Solo si no cuenta en el promedio |
| Nota, etiquetas, lugar (con bandera), categoría, comercio, evento, hora, importe en otra moneda | Si el gasto lo tiene |

La descripción que trae el banco en los gastos importados («IDP PURCHASE - 5521 TIM HORTONS #1234») se guarda como
nota, pero en la lista no se muestra: solo se ve en el detalle del gasto. Se reconoce porque va casi toda en
mayúsculas o lleva 4 cifras seguidas o más (números de tienda o de tarjeta); una nota escrita a mano sí sale.

Por defecto se muestra todo menos la hora, con los datos del grupo y los íconos primero. Quien ya había elegido su
lista antes de que los datos del grupo fueran configurables los ve delante de su lista, como antes, hasta que la
cambie. Del mismo modo, quien la eligió antes de que hubiera etiquetas las ve tras la nota.

## Íconos

Los datos que se muestran como íconos se explican al tocarlos: aparece abajo una explicación breve, sin abrir el
gasto. Por ejemplo, el icono de persona con «40,00 $» → «Tu parte: 40,00 $», y el de flechas con «7» → «Repartido en 7 días».

## Totales

Por defecto, Inicio muestra tus gastos personales más **tu parte** de los gastos compartidos. Ver
[Grupos](grupos.md).

Los gastos importados que el banco aún tiene **pendientes** (ver [Bancos y tarjetas](bancos-y-tarjetas.md#movimientos-pendientes-en-camino))
se ven más claros y en cursiva, con **En camino** (y un reloj de arena), y se cuentan aparte: Hoy y Este mes muestran solo lo confirmado
y debajo «12,00 $ en camino»; la cabecera de cada sección, «45,00 $ + 12,00 $» con el reloj de arena. La comparación con el mes
anterior, el análisis y los límites sí los incluyen, porque es dinero que ya salió.

Para ver solo los pendientes, toca **En camino** en la fila **Estado** (sale bajo el orden cuando hay alguno) o
toca «… en camino» en Hoy o Este mes. Debajo se muestra cuántos son y cuánto suman; **Todos** quita el filtro.

## Código

- Pantalla: `src/app/(tabs)/index.tsx`, fila: `src/components/ExpenseRow.tsx`, explicaciones: `src/components/Hint.tsx`
- Campos visibles: `src/lib/listFields.ts`, `src/lib/prefs.ts`
- Orden y secciones: `src/lib/listSort.ts`; secciones plegables y la lista de evento, grupo y desglose: `src/components/ExpenseSections.tsx`
- Selección y asignación: `src/lib/assign.ts`, `src/components/AssignSheet.tsx`; borrado en bloque: `trashExpenses` en `src/lib/trash.ts`
- Comparación con el mes anterior: `src/lib/compare.ts`, `src/components/Analysis.tsx`
