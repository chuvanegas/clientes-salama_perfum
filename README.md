# Clientes · Perfumería Salma

App web para celular y PC donde se registran los clientes (nombre, teléfono y
cumpleaños) y se ve quién cumple **hoy**, **esta semana** y **este mes**, con
un botón para felicitarlo por WhatsApp y ofrecerle su descuento o regalo.

![Inicio en el celular](docs/capturas/celular-1-inicio.png)

## Cómo está armada

| Pieza | Dónde vive | Qué hace |
|---|---|---|
| Código | GitHub (`chuvanegas/clientes-salama_perfum`) | Todo el proyecto |
| Datos y API | Servidor Contabo (Docker, `/opt/clientes-salama`) | Guarda los clientes en SQLite, con respaldo diario |
| Página | Vercel (y también el propio servidor) | Lo que se ve en el celular y en el PC |

- `server/`: API en Node.js (Express + SQLite).
- `web/`: la página (HTML/CSS/JS sin compilación), instalable como app.
- `deploy/`: instalador del servidor, Docker Compose y Caddy (HTTPS).

## 1. Instalar en el servidor (VPS)

Conéctate al servidor por SSH como root y ejecuta:

```bash
curl -fsSL https://raw.githubusercontent.com/chuvanegas/clientes-salama_perfum/main/deploy/install.sh -o install.sh
```

Primero **revisa sin cambiar nada** (muestra qué apps y puertos ya usas):

```bash
bash install.sh --revisar
```

Luego instala:

```bash
bash install.sh
```

El instalador:

- pide la contraseña del administrador (usuario `admin`);
- instala todo **solo** en `/opt/clientes-salama`, en su propio proyecto de
  Docker (`clientes-salama`);
- **no detiene, reinicia ni borra tus otras apps o contenedores**;
- si los puertos 80/443 están libres, levanta su propio HTTPS (Caddy) en
  `https://207-180-243-127.sslip.io`;
- si los puertos 80/443 ya los usa otra app (por ejemplo nginx), no los toca:
  te muestra la configuración para conectarla y, solo si confirmas, la agrega
  como un archivo aparte, que valida antes de aplicar.

> Si el repositorio es privado, la descarga con `curl` no funciona. Clona con
> un token de GitHub:
> `REPO_URL=https://USUARIO:TOKEN@github.com/chuvanegas/clientes-salama_perfum.git bash install.sh`

**Para actualizar la app** después de cambios en GitHub, ejecuta de nuevo:

```bash
bash /opt/clientes-salama/deploy/install.sh
```

### Actualización automática (recomendada)

Con esto, cada cambio que llega a `main` en GitHub se prueba y, si las pruebas
pasan, el servidor se actualiza solo (en unos 2 minutos). Se activa una vez:

1. En el servidor, como root:

   ```bash
   bash /opt/clientes-salama/deploy/install.sh --automatico
   ```

   Crea una llave de acceso que **solo** puede actualizar esta app (no puede
   abrir una terminal ni tocar tus otras apps) y te muestra una línea larga
   entre `----- copia desde aquí -----` y `----- hasta aquí -----`.
2. En GitHub: **Settings → Secrets and variables → Actions → New repository
   secret**. Nombre: `DESPLIEGUE_SERVIDOR`. Valor: la línea larga. **Add
   secret**. No la pegues en ningún otro lado: es la llave de tu servidor.

Para ver cómo va: pestaña **Actions** del repositorio. Si volviste a correr
`--automatico`, la llave anterior deja de servir: guarda la nueva en el mismo
secreto. Para desactivarlo, borra el secreto en GitHub y la línea que termina
en `clientes-salama-github` en `/root/.ssh/authorized_keys`.

La página en Vercel no se publica sola con esto. Cuando un cambio pida datos
nuevos al servidor, publica primero la página y después deja que el servidor
se actualice.

## 2. Publicar la página en Vercel

1. En Vercel: **Add New → Project**, importa `chuvanegas/clientes-salama_perfum`.
2. Ponle de nombre `clientes-salama-perfum`. No hay que configurar nada más:
   `vercel.json` ya indica que se publique la carpeta `web`.
3. Al abrir la página desde `*.vercel.app`, la app se conecta sola a
   `https://207-180-243-127.sslip.io`.

Si usas otro nombre de proyecto en Vercel, agrega su dirección en
`ALLOWED_ORIGINS` dentro de `/opt/clientes-salama/deploy/.env` y vuelve a
correr el instalador.

## 3. Uso diario

- **Entrar:** el dueño entra con el usuario **admin** y la contraseña que puso
  en el instalador. Cada vendedor entra con su propio usuario.
- **Inicio:** quién cumple hoy, esta semana y el resto del mes. El botón verde
  abre WhatsApp con el mensaje listo.
- **Clientes:** buscar, agregar y editar. Cada cliente muestra quién lo
  registró. Solo el administrador puede borrar.
- **Autorización de datos:** cada cliente responde si autoriza que la
  perfumería guarde sus datos y le escriba por WhatsApp (Ley 1581 de 2012). Es
  obligatoria para clientes nuevos. Queda la fecha y quién la marcó. Si dice
  **No**, Inicio no muestra el botón de WhatsApp. Los clientes anteriores
  aparecen como "Sin preguntar" y conservan el botón hasta que se les pregunte.
- **Vendedores** (solo el administrador): crear vendedores con usuario y
  contraseña, cambiarles la contraseña o desactivarlos. Un vendedor
  desactivado no puede entrar, pero sus clientes se quedan.
- **Ajustes:** el código de país (57), el texto del mensaje de cumpleaños, la
  descarga en Excel (solo el administrador) y cerrar sesión.

![Vendedores en el celular](docs/capturas/celular-4-vendedores.png)
- En el celular: menú del navegador → **Agregar a la pantalla de inicio** para
  tenerla como app.

## Olvidé la contraseña del administrador

En el servidor, como root:

```bash
bash /opt/clientes-salama/deploy/install.sh --nueva-clave
```

Pide la contraseña nueva dos veces y la aplica al usuario **admin**. No toca a
los vendedores ni a los clientes. (La contraseña de `.env` solo se usa para
crear el administrador la primera vez.)

## Respaldos

- Copia automática diaria de la base de datos; se guardan los últimos 14 días.
  Para verlas: `docker exec clientes-salama-app ls /data/backups`
- Para copiar un respaldo al servidor:
  `docker cp clientes-salama-app:/data/backups/clientes-AAAA-MM-DD.db .`
- Desde la app: **Ajustes → Descargar clientes (Excel)**.

## Desarrollo

```bash
cd server && npm install
```

```bash
npm test
```

```bash
npm run test:ui
```

Para correr la app en tu computador:

```bash
APP_PASSWORD=prueba123 APP_SECRET=$(openssl rand -hex 32) DATA_DIR=. WEB_DIR=../web PORT=3000 npm start
```
