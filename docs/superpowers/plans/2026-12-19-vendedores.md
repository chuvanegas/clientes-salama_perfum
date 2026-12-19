# Vendedores Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-user logins with roles (admin / vendedor), admin-only seller management, and "registered by" on each client.

**Architecture:** New `usuarios` table in the existing SQLite; token carries the user id and every request reloads the user (active + role). Role checks in Express middleware. UI reads `/api/yo` to show/hide admin features.

**Tech Stack:** unchanged (Node 22 `node:sqlite`, Express 5, vanilla JS, Playwright smoke).

**Spec:** `docs/superpowers/specs/2026-12-19-vendedores-design.md`

## Global Constraints

- Spanish UI and error messages.
- Passwords ≥ 8 chars, hashed with `crypto.scrypt` (`scrypt$<saltHex>$<hashHex>`); never returned by the API.
- `usuario`: lowercase, `^[a-z0-9._-]{3,30}$`, unique.
- Admin bootstrap only when the `usuarios` table is empty: `admin` / `APP_PASSWORD`.
- Existing data must survive: migration adds `clientes.creado_por` and fills it with the admin id.
- 403 message: `Solo el administrador puede hacer esto`.

## Review Focus

1. Deactivated seller with a still-valid token → next request 401. (Task 2 test `vendedor desactivado pierde acceso`.)
2. Existing production DB (clientes without `creado_por`, no usuarios) → migrates, clients show "admin". (Task 1 test `migra base existente`.)
3. Seller calling admin endpoints directly (DELETE, export, usuarios) → 403. (Task 2 test `vendedor no puede acciones de admin`.)
4. Admin trying to deactivate themself → 400 `No puedes desactivar al administrador`. (Task 2.)
5. Username typed with capitals/spaces at login → normalized (trim + lowercase). (Task 2 test.)

---

### Task 1: Users data layer + migration

**Files:** Create `server/src/usuarios.js`, `server/test/usuarios.test.js`; Modify `server/src/db.js`, `server/src/clientes.js`.

**Interfaces:**
- `abrirDb(ruta, { passwordAdmin? })` — creates `usuarios(id, nombre, usuario UNIQUE, hash, rol, activo, creado)`, adds `clientes.creado_por` if missing; if `passwordAdmin` and no users → creates admin (`nombre 'Administrador'`, `usuario 'admin'`) and sets `creado_por` of NULL clients to it.
- `hashPassword(p) -> string`, `verificarPassword(p, hash) -> boolean`.
- `validarUsuarioNuevo(input) -> {ok, valor:{nombre, usuario, password}} | {ok:false, error}`.
- `repoUsuarios(db)`: `listar()` (no hash), `obtener(id)` (no hash), `autenticar(usuario, password) -> usuario|null` (only active), `crear({nombre, usuario, password}) -> usuario` (rol vendedor; dup → code `DUPLICADO`, msg `Ya existe ese usuario`), `actualizar(id, {nombre?, password?, activo?}) -> usuario|null`.
- `repo(db).crear(valor, creadoPor)`; `listar()/obtener()` return `registrado_por` (nombre) via LEFT JOIN.

- [ ] Tests: hash/verify; validation errors; create/duplicate; autenticar ok / wrong / inactive; `migra base existente` (create old-schema table with a row, open with passwordAdmin → admin exists, row creado_por = admin, registrado_por 'Administrador'); bootstrap not repeated on second open.
- [ ] RED → implement → GREEN → commit.

### Task 2: API auth by user and roles

**Files:** Modify `server/src/auth.js`, `server/src/app.js`, `server/src/index.js`, `server/test/api.test.js`.

**Interfaces:**
- `crearToken(secret, ahoraMs, uid)`; `leerToken(token, secret, ahoraMs) -> uid|null` (replaces `verificarToken`).
- `crearApp({ db, secret, origenes, webDir, trustProxy })` (no `password`; `index.js` passes `APP_PASSWORD` to `abrirDb`).
- `POST /api/login {usuario, password}` → `{token, usuario:{id,nombre,usuario,rol}}`; 401 `Usuario o contraseña incorrectos`.
- `GET /api/yo` → current user.
- Admin only (403): `DELETE /api/clientes/:id`, `GET /api/clientes/export.csv` (adds column `Registrado por`), `GET/POST /api/usuarios`, `PUT /api/usuarios/:id`.
- `PUT /api/usuarios/:id` with `activo:false` on an admin → 400 `No puedes desactivar al administrador`.

- [ ] Tests: adapt existing; `vendedor desactivado pierde acceso`; `vendedor no puede acciones de admin`; login normalizes `'  Admin '`; created client has `registrado_por`; usuarios CRUD; CSV header.
- [ ] RED → implement → GREEN → commit.

### Task 3: UI

**Files:** Modify `web/index.html`, `web/js/api.js`, `web/js/app.js`, `web/css/app.css`, `server/test/ui.smoke.mjs`.

- Login form: Usuario + Contraseña; store `usuario` JSON in localStorage.
- Nav tab "Vendedores" (`#vendedores`) only for admin; view lists users (nombre, usuario, rol, estado) with "Agregar vendedor", "Cambiar contraseña", "Desactivar/Reactivar".
- Client row and edit dialog show "Registrado por X"; Borrar button and Excel block only for admin; Ajustes shows "Sesión: Nombre".
- Smoke: admin creates seller `laura`, logs out, logs in as laura, adds client, sees no Vendedores tab / no Borrar / no Excel; admin sees "Registrado por Laura".
- [ ] RED (smoke fails) → implement → GREEN → screenshots → commit.

### Task 4: Ship
- [ ] Push `main`; republish `web/` to Vercel project `clientes-salama-perfum`; verify `config.js` served. User runs `bash /opt/clientes-salama/deploy/install.sh`.
