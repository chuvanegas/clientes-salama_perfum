# Diseño: Vendedores (usuarios con rol) — Perfumería Salma

Fecha: 2026-12-19 · Aprobado por la dueña: "Aprobado así".

## Para qué
La dueña (administradora) crea cuentas de vendedores para que cada uno entre
con su propio usuario y guarde clientes, sin compartir la contraseña de la
dueña. Se sabe quién registró a cada cliente.

## Decisiones (aprobadas)
- Entrada con **Usuario + Contraseña**.
- Cuenta `admin` creada sola con la contraseña actual (`APP_PASSWORD`), solo si
  no existe ningún usuario.
- Sección **Vendedores** (solo admin): crear (nombre, usuario, contraseña
  inicial), cambiar contraseña, desactivar/reactivar. Desactivado = no entra;
  sus clientes se conservan.
- Vendedor: ver Inicio y felicitar, agregar y editar clientes, ver **todos** los
  clientes.
- Solo admin: borrar clientes, descargar Excel, administrar vendedores.
- Cada cliente guarda quién lo registró; se ve "Registrado por X" en la lista y
  en la ficha; columna "Registrado por" en el Excel. Clientes existentes →
  registrados por el admin.

## Opciones consideradas
- **Usuarios con rol en la misma SQLite (elegida):** sin servicios nuevos.
- Servicio de login externo (Auth0/Firebase): más piezas y datos fuera del
  servidor. Descartado.

## Decisiones técnicas (del constructor)
- Contraseñas con `crypto.scrypt` + sal aleatoria; mínimo 8 caracteres.
- Usuario: minúsculas, 3–30 caracteres `[a-z0-9._-]`, único.
- El token lleva el id del usuario; en cada pedido se revisa que siga activo, así
  desactivar surte efecto de inmediato. Los tokens viejos dejan de servir (hay
  que volver a entrar una vez).
- No se puede desactivar al admin ni a uno mismo.
- Ajustes del dispositivo (código de país, mensaje) siguen disponibles para
  todos.
