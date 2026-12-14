# Exportar a CSV

[← Volver al README](../../README.md)

- **Todos los gastos**: Ajustes → Exportar todos los gastos a CSV.
- **Un evento**: botón Exportar CSV en la pantalla del [evento](eventos.md).

El archivo se comparte con el menú del sistema (móvil) o se descarga (web). Usa UTF-8 con BOM y saltos de línea
CRLF, para que Excel lo abra bien con acentos.

## Columnas

`fecha`, `hora`, `nombre`, `importe`, `moneda`, `tipo_cambio`, `importe_base`, `moneda_base`, `categoria`,
`comercio`, `evento`, `pais`, `ciudad`, `latitud`, `longitud`, `nota`, `etiquetas`, `repartir_dias`, `fuera_del_promedio`,
`origen`, `grupo`, `pagado_por`, `mi_parte_base`, `id`.

- `etiquetas`: separadas por espacios, sin `#`. Ver [Etiquetas](etiquetas.md).
- `repartir_dias` y `fuera_del_promedio`: ver [Registro de gastos](registro-de-gastos.md).
- `grupo`, `pagado_por` y `mi_parte_base`: ver [Grupos](grupos.md). En los gastos personales, `mi_parte_base` es
  el importe en la moneda principal.

## Código

- `src/lib/csv.ts`, `src/lib/exportFile.ts`
