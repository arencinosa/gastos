# Lista de gastos

[← Volver al README](../../README.md)

La pestaña **Gastos** es la pantalla de inicio.

- **Tarjeta de resumen** con los totales del periodo y un indicador compacto del estado de la
  [sincronización](sincronizacion.md).
- **Búsqueda** por nombre, comercio, categoría, evento o ciudad.
- Gastos agrupados por día. Al tocar uno se abre para editarlo.
- **Deslizar hacia abajo** sincroniza al momento.
- Botón flotante para añadir un gasto.

## Datos visibles

En **Ajustes → Lista de gastos** se elige qué datos aparecen bajo el nombre de cada gasto y en qué orden: nota,
lugar (con bandera), categoría, comercio, evento, hora e importe en otra moneda. Por defecto se muestran nota,
lugar y categoría primero, y la hora queda oculta. La preferencia se sincroniza entre dispositivos.

## Íconos

Algunos datos se muestran como íconos para ahorrar espacio. Al tocar uno aparece abajo una explicación breve,
sin abrir el gasto:

| Ícono | Significado |
| --- | --- |
| 👥 Grupo | Gasto compartido en ese grupo |
| 💳 Nombre | Quién pagó («Pagaste tú» si fuiste tú) |
| 👤 Importe | Tu parte del gasto compartido |
| ↔ 7 | Repartido en 7 días |
| ⊘ | No cuenta en el promedio diario |

## Totales

Por defecto, Inicio muestra tus gastos personales más **tu parte** de los gastos compartidos. Ver
[Grupos](grupos.md).

## Código

- Pantalla: `src/app/(tabs)/index.tsx`, fila: `src/components/ExpenseRow.tsx`, explicaciones: `src/components/Hint.tsx`
- Campos visibles: `src/lib/listFields.ts`, `src/lib/prefs.ts`
