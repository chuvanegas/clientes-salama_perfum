# Autorización de tratamiento de datos — diseño (corto)

**Intención:** registrar si cada cliente autoriza a Perfumería Salma a guardar sus
datos y enviarle mensajes por WhatsApp (Ley 1581 de 2012, Habeas Data), y no
ofrecer la felicitación por WhatsApp a quien dijo que no.

**Metas:** casilla Sí/No por cliente; quién y cuándo la marcó; Inicio sin botón
de WhatsApp para "No"; columnas en el Excel.
**No-metas:** envío automático desde el WhatsApp de la perfumería (proyecto
aparte, más adelante); historial de cambios.
**Anti-metas:** que un cliente con "No" reciba el botón de WhatsApp; perder la
prueba de quién registró la autorización.

## Enfoques
- **A (elegido):** en cada cliente: respuesta (Sí / No / sin preguntar), fecha y
  usuario que la marcó. Simple y suficiente como prueba.
- B: además un historial de cada cambio. Más completo, innecesario para una
  perfumería.

## Decisiones del dueño
- Opción A.
- Clientes existentes quedan "Sin preguntar" y **siguen mostrando** el botón de
  WhatsApp hasta que se les pregunte.
- Clientes nuevos: la respuesta Sí/No es obligatoria para guardar.
- Vendedores y administrador pueden marcarla.

## Comportamiento
- Texto: "¿Autoriza a Perfumería Salma a guardar sus datos y enviarle mensajes
  por WhatsApp (como felicitaciones de cumpleaños)?" — opciones **Sí** / **No**.
- Base: columnas `autoriza` (NULL = sin preguntar, 1 = Sí, 0 = No),
  `autoriza_fecha` (ISO), `autoriza_por` (id de usuario). Migración para bases
  existentes (todos quedan NULL).
- Al crear: `autoriza` obligatorio (error "Indica si el cliente autoriza el
  tratamiento de datos"). Al editar: puede quedar sin preguntar solo si ya lo
  estaba; si cambia el valor, se guardan fecha y usuario; si no cambia, se
  conservan los anteriores.
- API devuelve `autoriza`, `autoriza_fecha` y `autoriza_por_nombre`.
- Inicio: Sí → botón; sin preguntar → botón + nota "Falta preguntar
  autorización"; No → sin botón, nota "No desea mensajes".
- Lista de clientes: estado "Autoriza" / "No desea mensajes" / "Sin preguntar".
- Diálogo de edición: "Autorizó el 19 de diciembre de 2026 · Laura Gómez" (o
  "No autorizó el …").
- Excel: columnas "Autoriza mensajes" (Sí / No / Sin preguntar) y "Fecha
  autorización" (DD/MM/AAAA o vacío).

## Para quien construye
Estilos y ubicación exacta de las notas en pantalla.
