# Diseño: App de clientes y cumpleaños — Perfumería Salma

Fecha: 2026-12-19

## Para qué es

La Perfumería Salma quiere registrar a sus clientes (nombre, teléfono y fecha de
cumpleaños) y que la app le muestre quién cumple años, para darle un descuento o
un regalo. El objetivo es fidelizar a los clientes y que nunca se pase un
cumpleaños.

## Objetivos

- Registrar, buscar, editar y borrar clientes desde el celular o el PC.
- Al abrir la app, ver de inmediato quién cumple **hoy**, **esta semana** y
  **este mes**.
- Felicitar con un toque: un botón de WhatsApp con un mensaje de cumpleaños ya
  escrito.
- Los datos quedan guardados en el servidor propio (VPS Contabo
  207.180.243.127).
- El código está en GitHub (`chuvanegas/clientes-salama_perfum`) y la app se ve
  desde Vercel.

## Fuera del alcance

- Avisos fuera de la app (correo, notificaciones push o SMS). Decisión de la
  dueña: las alertas se ven **solo dentro de la app**.
- Ventas, inventario, historial de compras.
- Varios usuarios con permisos distintos.

## Lo que lo haría un fracaso

- Que los datos de los clientes queden expuestos sin contraseña.
- Que la app sea incómoda de usar en el celular.
- Perder la base de datos sin tener un respaldo.

## Opciones consideradas

- **A) Datos en el servidor propio y la app visible en Vercel (ELEGIDA).** La
  base de datos y la parte que guarda y entrega los datos corren en el VPS
  dentro de Docker, con HTTPS. Vercel sirve la página, que consulta al VPS.
  Cumple las tres piezas que pidió la dueña. La contra: si el VPS cae, la app no
  puede mostrar datos.
- B) Todo en Vercel, con una base de datos en la nube (Neon). Es más simple,
  pero los datos quedan fuera del servidor propio.
- C) Todo en el VPS y Vercel solo redirige. Vercel no aportaría nada.

Elegida por la dueña: **A**.

## Cómo se construye

### Servidor (VPS)

- **Node.js + Express + SQLite** (better-sqlite3), en un contenedor Docker. La
  base es un solo archivo, guardado en un volumen persistente.
- **Caddy** como proxy, con HTTPS automático de Let's Encrypt sobre
  `207-180-243-127.sslip.io`, sin comprar dominio. *(Decisión técnica.)* Si
  más adelante hay dominio propio, basta con cambiar una variable.
- **Instalación con un solo comando:** un script `deploy/install.sh` que la
  dueña pega en el VPS. El script instala Docker si falta, pide la contraseña de
  la app, genera el `.env` y levanta todo con `docker compose`. Nadie comparte la
  contraseña de root.
- **Respetar las otras apps del servidor (pedido de la dueña).** El script:
  - instala todo solo en `/opt/clientes-salama` con su propio proyecto de
    Docker Compose (`clientes-salama`) y su propia red;
  - nunca detiene, reinicia, borra ni modifica otros contenedores, ni corre
    `docker system prune`, ni reinicia el servicio de Docker;
  - la app solo escucha en `127.0.0.1` en un puerto libre (por defecto 3210);
  - tiene un modo `--revisar` que solo muestra lo que hay (puertos y
    contenedores) sin cambiar nada;
  - si los puertos 80/443 están libres, levanta su propio Caddy con HTTPS;
  - si están ocupados (nginx, Apache, Traefik, otro Caddy), NO levanta Caddy:
    muestra qué servicio los usa y da el bloque de configuración para ese proxy.
    Con nginx ofrece agregarlo como un archivo nuevo y separado, solo con
    confirmación, valida con `nginx -t` y si falla lo quita sin recargar nada.
- **Respaldo:** copia diaria del archivo SQLite dentro del volumen, con
  rotación de 14 días. Además, en la app, un botón para descargar los clientes en
  CSV (se abre en Excel).
- La misma página también se sirve desde el VPS, como alternativa si Vercel
  falla.

### API

- `POST /api/login` recibe la contraseña y devuelve un token firmado (HMAC) que
  vence en 30 días. El login tiene límite de intentos.
- `GET /api/clientes`, `POST /api/clientes`, `PUT /api/clientes/:id` y
  `DELETE /api/clientes/:id` exigen token.
- `GET /api/clientes/export.csv` exige token.
- CORS solo permite el dominio de Vercel y el del propio VPS.

### Datos del cliente

| Campo | Regla |
|---|---|
| nombre | obligatorio |
| teléfono | obligatorio; se guarda solo con dígitos; no se puede repetir |
| día y mes de cumpleaños | obligatorios |
| año de nacimiento | opcional (*decisión técnica*: muchas clientas no dan el año). Si lo hay, se muestra la edad que cumple |
| notas | opcional (por ejemplo, perfume favorito) |

Quien cumple el 29 de febrero aparece el 28 de febrero en los años no
bisiestos. El "hoy" se calcula con la hora del celular o PC de la dueña.

### Página (Vercel)

- HTML, CSS y JavaScript sin compilación. Se puede instalar en el celular como
  app (PWA, con ícono en la pantalla de inicio).
- **Inicio de sesión** con la contraseña.
- **Inicio:** tarjetas "🎂 Cumplen hoy", "Esta semana (próximos 7 días)" y
  "Este mes", con un contador visible. Cada cliente tiene un botón de WhatsApp
  (`wa.me`) con este mensaje editable: "¡Feliz cumpleaños, {nombre}! 🎉 En
  Perfumería Salma queremos celebrarte con un regalo especial. Te esperamos."
- **Clientes:** buscador por nombre o teléfono, lista ordenada, y opciones para
  agregar, editar y borrar (con confirmación).
- **Ajustes:** el código de país para WhatsApp, el texto del mensaje de
  cumpleaños y la descarga en CSV.
- La dirección del servidor (API) se configura en un archivo `config.js`.

### Pruebas

- Pruebas automáticas de la API: login, crear, validar, evitar duplicados,
  editar, borrar y exportar.
- Pruebas del cálculo de cumpleaños: hoy, próximos 7 días, fin de mes y de año,
  y 29 de febrero.
- Prueba en navegador (Playwright) de la página en tamaño celular y PC.

## Lo que queda pendiente de la dueña

- **Subir a GitHub:** instalar la app de Claude en GitHub para que yo pueda
  subir el código. Hoy la subida está rechazada.
- **Servidor:** pegar el comando de instalación en el VPS. Yo no me conecto a
  él.
- **Vercel:** conectar el repositorio. Si el conector de Vercel lo permite, lo
  hago yo.
- **Código de país para WhatsApp:** Colombia, 57 (confirmado). Los teléfonos de
  10 dígitos o menos reciben el prefijo 57; los más largos se usan tal cual.
