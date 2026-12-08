<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Datos personales: nunca en el repositorio

Este repositorio es público. Los datos reales de la usuaria viven solo en la base de datos, nunca en GitHub.

- **Commits, títulos y descripciones de PR** describen el mecanismo: qué hace la aplicación y por qué cambió. No mencionan montos reales (salarios, arriendos, servicios, pagos de campañas), empleadores, marcas o clientes, fechas personales ni cantidades de registros de producción.
  - Mal: "Fija el salario en 1.234.000 COP desde marzo".
  - Bien: "Permite fijar un ingreso mensual con fecha de inicio configurable".
- **Código:** ningún valor personal como constante, valor por defecto, filtro o caso especial (por ejemplo, detectar una marca por su nombre). Todo valor que dependa de la usuaria se configura desde la aplicación y se guarda en la base.
- **Tests, README y ejemplos** usan datos ficticios y genéricos ("Marca", "Empresa", montos redondos).
- **Verificaciones contra producción:** informa el resultado ("se conservan los registros pagados"), no los datos ni los conteos.
- Antes de hacer commit o abrir una PR, revisa el diff y el mensaje buscando montos, nombres o fechas reales. Si aparecen, quítalos antes de subir.
