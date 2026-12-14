# Lista de gastos

[← Volver al README](../../README.md)

La pestaña **Gastos** es la pantalla de inicio.

- **Tarjeta de resumen** con los totales del periodo y un indicador compacto del estado de la
  [sincronización](sincronizacion.md).
- **Análisis** del mes en curso, debajo del resumen: gráfico circular por categoría, comercio, evento, semana o
  país, con importe y porcentaje (tus gastos y tu parte de los compartidos). Tocar una fila abre su desglose.
  «Este mes ▾» la pliega; el estado se guarda en cada dispositivo.
- Los gastos de los eventos marcados [fuera de los gastos globales](eventos.md#datos-del-evento) no suman en Hoy,
  Este mes ni el análisis; si el evento además los oculta, tampoco salen en la lista.
- **Búsqueda** por nombre, comercio, categoría, evento o ciudad.
- Gastos agrupados por día (o por grupo, evento, categoría o importe: ver [Ordenar](#ordenar)). Al tocar uno se
  abre para editarlo.
- **Deslizar hacia abajo** sincroniza al momento.
- Botón flotante para añadir un gasto.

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

## Datos visibles

En **Ajustes → Lista de gastos** se elige qué datos aparecen bajo el nombre de cada gasto y en qué orden. La misma
lista se aplica a todos los gastos, personales y compartidos. La preferencia se sincroniza entre dispositivos.

| Dato | Se muestra |
| --- | --- |
| 👥 Grupo | Solo en gastos compartidos |
| 💳 Quién pagó | Solo en gastos compartidos («tú» si fuiste tú) |
| 👤 Tu parte | Solo en gastos compartidos |
| ↔ Días repartidos | Solo si el gasto se reparte en varios días |
| ⊘ Fuera del promedio diario | Solo si no cuenta en el promedio |
| Nota, lugar (con bandera), categoría, comercio, evento, hora, importe en otra moneda | Si el gasto lo tiene |

Por defecto se muestra todo menos la hora, con los datos del grupo y los íconos primero. Quien ya había elegido su
lista antes de que los datos del grupo fueran configurables los ve delante de su lista, como antes, hasta que la
cambie.

## Íconos

Los datos que se muestran como íconos se explican al tocarlos: aparece abajo una explicación breve, sin abrir el
gasto. Por ejemplo, «👤 40,00 $» → «Tu parte: 40,00 $», y «↔ 7» → «Repartido en 7 días».

## Totales

Por defecto, Inicio muestra tus gastos personales más **tu parte** de los gastos compartidos. Ver
[Grupos](grupos.md).

## Código

- Pantalla: `src/app/(tabs)/index.tsx`, fila: `src/components/ExpenseRow.tsx`, explicaciones: `src/components/Hint.tsx`
- Campos visibles: `src/lib/listFields.ts`, `src/lib/prefs.ts`
- Orden y secciones: `src/lib/listSort.ts`
