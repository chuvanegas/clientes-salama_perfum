# Clientes y Cumpleaños — Perfumería Salma: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app (phone + PC) to register customers (name, phone, birthday) and show in-app who has a birthday today / this week / this month, with a WhatsApp greeting button.

**Architecture:** Node.js API + SQLite on the owner's VPS (Docker, isolated project), HTTPS via Caddy on `207-180-243-127.sslip.io` or via the VPS's existing proxy. Static front-end (no build step) deployed to Vercel, also served by the VPS. Token auth with one shared password.

**Tech Stack:** Node 22 (`node:sqlite`, `node:test`), Express 5, supertest; vanilla HTML/CSS/JS ES modules, PWA; Docker Compose, Caddy 2; Vercel static hosting; Playwright for a UI smoke check.

**Spec:** `docs/superpowers/specs/2026-12-19-clientes-cumpleanos-design.md`

## Global Constraints

- All user-facing text in Spanish.
- Must not touch other apps on the VPS: everything lives in `/opt/clientes-salama`, compose project `clientes-salama`; never stop/restart/remove other containers, never `docker system prune`, never restart the Docker daemon.
- App container port bound only to `127.0.0.1:${APP_PORT:-3210}`.
- Default WhatsApp country code `57`; phones with ≤10 digits get it prefixed.
- Token lifetime 30 days; login limit 10 failed attempts per IP per 15 min → 429.
- Backups: daily `VACUUM INTO /data/backups/clientes-YYYY-MM-DD.db`, keep 14.
- No secrets committed; `.env` is git-ignored.

## Review Focus

1. Phone typed with spaces, dashes or `+57` → stored as digits; the same number typed differently is a duplicate (409). (Task 1 test `normaliza telefono y detecta duplicado con formato distinto`.)
2. Birthday on Dec 31 / Jan 1 boundary and Feb 29 in a non-leap year → appears in the right list. (Task 3 tests.)
3. Expired or tampered token → 401 and the UI returns to login, not a blank screen. (Task 2 test `token alterado o vencido da 401`; Task 4 UI handles 401.)
4. CSV opened in Spanish Excel → `;` separator, UTF-8 BOM, accents intact, formula injection neutralized. (Task 2 test `export csv`.)
5. Ports 80/443 already in use by another app → installer does not start Caddy and changes nothing outside its folder. (Task 5 `bash -n` + `--revisar` dry run reviewed manually.)

---

### Task 1: Data layer and validation

**Files:**
- Create: `server/package.json`, `server/src/db.js`, `server/src/clientes.js`, `server/test/clientes.test.js`, `.gitignore`

**Interfaces:**
- Produces: `abrirDb(ruta: string) -> DatabaseSync` (creates table `clientes(id, nombre, telefono UNIQUE, dia, mes, anio NULL, notas, creado, actualizado)`).
- Produces: `validarCliente(input) -> { ok: true, valor } | { ok: false, error: string }` — nombre trimmed 1–100; telefono = digits only, 7–15; mes 1–12; dia valid for month (Feb allows 29); anio null or 1900..current year; notas ≤500 (default '').
- Produces: `repo(db)` with `listar()`, `obtener(id)`, `crear(valor)`, `actualizar(id, valor)`, `borrar(id)`; duplicate telefono throws `Error` with `code = 'DUPLICADO'`.

- [ ] Write tests: valid client passes; each invalid field returns its Spanish error; `normaliza telefono y detecta duplicado con formato distinto` (`"300 123-4567"` then `"3001234567"` → DUPLICADO); `29/02` valid, `31/04` invalid; listar ordered by nombre.
- [ ] Run `cd server && npm test` → FAIL.
- [ ] Implement `db.js` and `clientes.js`.
- [ ] Run `npm test` → PASS. Commit.

### Task 2: API (auth, CRUD, CSV, backup)

**Files:**
- Create: `server/src/auth.js`, `server/src/app.js`, `server/src/backup.js`, `server/src/index.js`, `server/test/api.test.js`, `server/test/backup.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces: `crearApp({ db, password, secret, origenes: string[], webDir?: string }) -> express.App`.
  - `POST /api/login {password}` → `200 {token}` / `401 {error}` / `429`.
  - `GET /api/clientes`, `POST /api/clientes`, `PUT /api/clientes/:id`, `DELETE /api/clientes/:id` (Bearer token) → 200/201/204, 400 `{error}`, 404, 409 `{error:"Ya existe un cliente con ese teléfono"}`, 401.
  - `GET /api/clientes/export.csv` → `text/csv`, BOM, `;`, header `Nombre;Teléfono;Cumpleaños;Año;Notas`, cumpleaños `dd/mm`; cells starting with `= + - @` prefixed with `'`.
  - `GET /api/salud` → `{ok:true}` (no auth).
  - CORS: allow origins in `origenes`; entries may contain `*` wildcard (e.g. `https://*.vercel.app`).
- Produces: `crearToken(secret, ahoraMs) -> string`, `verificarToken(token, secret, ahoraMs) -> boolean` (HMAC-SHA256, 30 days).
- Produces: `hacerRespaldo(db, dir, fecha: Date) -> string` (path) and `rotarRespaldos(dir, mantener = 14)`.
- `index.js` reads env `APP_PASSWORD`, `APP_SECRET`, `ALLOWED_ORIGINS`, `DATA_DIR=/data`, `PORT=3000`, `WEB_DIR`; schedules backup at start and every 24 h.

- [ ] Write tests: login ok/bad; 11th bad attempt → 429; `token alterado o vencido da 401`; CRUD happy path; 409 duplicate; 400 invalid; 404 unknown id; `export csv` (BOM, `;`, `Ñandú`, `=cmd` → `'=cmd`); CORS header for `https://x.vercel.app` with `https://*.vercel.app`, absent for `https://evil.com`; backup creates file and rotation keeps 14.
- [ ] Run → FAIL. Implement. Run → PASS. Commit.

### Task 3: Birthday logic (shared front-end module)

**Files:**
- Create: `web/js/cumples.js`, `server/test/cumples.test.js`

**Interfaces:**
- Produces (ES module, no DOM): `diasHastaCumple(c: {dia, mes}, hoy: Date) -> 0..365`; `edadQueCumple(c, hoy) -> number|null`; `agrupar(clientes, hoy) -> { hoy: [], semana: [], mes: [] }` — hoy = 0 days, semana = 1–7 days, mes = rest of the current calendar month not already in semana; each list sorted by days then nombre; `linkWhatsApp(telefono, codigoPais = '57', mensaje) -> string` (`https://wa.me/<num>?text=<encoded>`); `mensajeCumple(plantilla, nombre) -> string` replacing `{nombre}`.

- [ ] Write tests: today; 7-day window crossing Dec 31 → Jan 1; Feb 29 shows on Feb 28 in 2027 and Feb 29 in 2028; "mes" excludes semana duplicates; edad null without year; WhatsApp prefixes 57 for `3001234567`, not for `573001234567`.
- [ ] Run → FAIL. Implement. Run → PASS. Commit.

### Task 4: Web UI (PWA)

**Files:**
- Create: `web/index.html`, `web/css/app.css`, `web/js/app.js`, `web/js/api.js`, `web/js/config.js`, `web/manifest.webmanifest`, `web/sw.js`, `web/icon.svg`, `vercel.json`, `server/test/ui.smoke.mjs`

**Interfaces:**
- Consumes: Task 2 endpoints, Task 3 functions.
- `config.js`: `export const API_URL = location.hostname.endsWith('sslip.io') || location.hostname === 'localhost' ? '' : 'https://207-180-243-127.sslip.io';` (overridable via `localStorage.apiUrl`).
- Views (hash routes): `#login`, `#inicio` (three cards with counters + WhatsApp buttons), `#clientes` (search, list, add/edit form with día/mes selects + optional año + notas, delete with confirm), `#ajustes` (código país, plantilla mensaje stored in localStorage, CSV download, cerrar sesión). Default template: `¡Feliz cumpleaños, {nombre}! 🎉 En Perfumería Salma queremos celebrarte con un regalo especial. Te esperamos.`
- Any 401 → clear token, go to `#login`.
- Mobile-first, bottom tab bar on phone, top nav on ≥768px.
- `vercel.json`: `{ "outputDirectory": "web", "buildCommand": null }` plus security headers.

- [ ] Write Playwright smoke script: start API with `WEB_DIR=web`, log in, add client with today's birthday, see it under "Cumplen hoy", WhatsApp link contains `wa.me/57`, at 390×844 and 1280×800; screenshots.
- [ ] Implement UI. Run smoke → PASS. Commit.

### Task 5: Deployment (respecting other apps)

**Files:**
- Create: `server/Dockerfile`, `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/install.sh`, `deploy/nginx-clientes-salama.conf.example`, `README.md`

**Interfaces:**
- Compose project `clientes-salama`; services `app` (always) and `caddy` (profile `caddy`, only when 80/443 free); volume `clientes-salama-data`; app port `127.0.0.1:${APP_PORT}:3000`.
- `install.sh [--revisar]`: as root; `--revisar` prints listeners on 80/443/APP_PORT (`ss -ltnp`) and `docker ps` and exits without changes. Otherwise: install git/Docker only if missing; clone or `git pull` into `/opt/clientes-salama`; pick APP_PORT (3210, else next free); ask password from `/dev/tty` (twice); write `deploy/.env` (0600) with `openssl rand -hex 32` secret only if absent; if 80 & 443 free → `docker compose --profile caddy up -d --build`; else `up -d --build app` and print the proxy owner and config (nginx: offer to install the example as a new separate site file after `y/N`, run `nginx -t`, remove file if test fails, `systemctl reload nginx` only on success).
- README in Spanish: install command, Vercel setup, backup location, how to update.

- [ ] `bash -n deploy/install.sh` passes; `docker compose -f deploy/docker-compose.yml config` validates.
- [ ] Build image locally if the Docker daemon is available and hit `/api/salud`.
- [ ] Commit.
