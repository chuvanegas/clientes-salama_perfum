# Autorización de datos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-client data-processing / WhatsApp consent (Sí / No / sin preguntar) with who and when, hiding the WhatsApp greeting for "No".

**Architecture:** Three new columns on `clientes` (migrated in `abrirDb`). `validarCliente` normalizes the answer; the POST route requires it; the repository stamps date and user only when the answer changes. The UI adds a Sí/No radio group to the client dialog and reads the new fields in Inicio, the client list and the dialog.

**Tech Stack:** unchanged (Node 22 `node:sqlite`, Express 5, vanilla JS, Playwright smoke).

**Spec:** `docs/superpowers/specs/2026-12-19-autorizacion-datos-design.md`

## Global Constraints

- Spanish UI and messages; question text exactly: `¿Autoriza a Perfumería Salma a guardar sus datos y enviarle mensajes por WhatsApp (como felicitaciones de cumpleaños)?`
- Storage: `autoriza` INTEGER NULL (NULL sin preguntar, 1 Sí, 0 No), `autoriza_fecha` TEXT (ISO), `autoriza_por` INTEGER (usuario id). Existing rows stay NULL.
- New client without an answer → 400 `Indica si el cliente autoriza el tratamiento de datos`.
- Existing clients without answer keep the WhatsApp button (owner's decision).
- A client with `autoriza = 0` never gets a WhatsApp link anywhere in the UI.

## Review Focus

1. Editing an old client (NULL) without touching the radio → stays NULL, no 400. (Task 1 test `editar sin respuesta conserva el estado`.)
2. Editing with the same answer → date and user unchanged. (Task 1 test `la fecha solo cambia si cambia la respuesta`.)
3. A seller changes Sí → No → `autoriza_por` is the seller. (Task 1 same test.)
4. Production DB from the vendedores release (no `autoriza` columns) → migrates. (Task 1 test `migra columnas de autorizacion`.)
5. Inicio for a "No" client whose birthday is today → no WhatsApp link, shows `No desea mensajes`. (Task 2 smoke.)

---

### Task 1: Data, API and Excel

**Files:** Modify `server/src/db.js`, `server/src/clientes.js`, `server/src/app.js`, `server/src/csv.js`; Test `server/test/clientes.test.js`, `server/test/usuarios.test.js`, `server/test/api.test.js`.

**Interfaces:**
- Produces: `validarCliente(input)` → `valor` gains `autoriza: true | false | null`. Accepts `'si'`, `'no'`, `true`, `false`, `1`, `0`; anything else (missing, `''`) → `null`.
- Produces: `repo.crear(valor, creadoPor)` stores `autoriza` (1/0/NULL); when not null sets `autoriza_fecha = now`, `autoriza_por = creadoPor`.
- Produces: `repo.actualizar(id, valor, usuarioId = null)`: `valor.autoriza === null` → keep stored answer, date and user; same answer as stored → keep date and user; different answer → store it with `now` and `usuarioId`.
- Produces: rows from `listar/obtener` include `autoriza` (1/0/null), `autoriza_fecha`, `autoriza_por_nombre` (LEFT JOIN usuarios on `autoriza_por`).
- Produces: CSV header `Nombre;Teléfono;Cumpleaños;Año;Notas;Registrado por;Autoriza mensajes;Fecha autorización`; values `Sí` / `No` / `Sin preguntar` and `DD/MM/AAAA` (from `autoriza_fecha`, UTC date part) or empty.

- [ ] **Step 1: Write the failing tests**
  - clientes.test `autorizacion se normaliza`: `validarCliente({...base, autoriza: 'si'}).valor.autoriza === true`; `'no'` → `false`; missing → `null`; existing deepEqual tests get `autoriza: null` added.
  - clientes.test `la fecha solo cambia si cambia la respuesta`: create with `autoriza: true` by user A → fecha set, por A; update same answer by B → fecha/por unchanged; update to `false` by B → `autoriza 0`, por B, `autoriza_por_nombre` B's name.
  - clientes.test `editar sin respuesta conserva el estado`: client created with `autoriza: false`; update with `autoriza: null` → still 0. Client created with null; update null → still null, `autoriza_fecha` null.
  - usuarios.test `migra columnas de autorizacion`: DB file with the vendedores-era `clientes` table (with `creado_por`, no autoriza columns) + one row → `abrirDb` → row has `autoriza === null`.
  - api.test `cliente nuevo exige autorizacion`: POST without `autoriza` → 400 with the exact message; with `autoriza: 'si'` → 201, `autoriza 1`, `autoriza_por_nombre 'Administrador'`. Existing api tests that POST clients add `autoriza: 'si'`.
  - api.test `export csv`: header and a row ending `;Sí;DD/MM/AAAA` (today, UTC).
- [ ] **Step 2: Run** `cd server && npm test` — Expected: the new tests FAIL (missing field / columns / 400 not returned).
- [ ] **Step 3: Implement** the interfaces above; migration adds each missing column with `ALTER TABLE` (same pattern as `creado_por`); POST route returns the 400 when `v.valor.autoriza === null`; PUT passes `req.usuario.id`.
- [ ] **Step 4: Run** `cd server && npm test` — Expected: all pass.
- [ ] **Step 5: Commit** `git add server && git commit -m "Autorización de datos: base, API y Excel"`

### Task 2: UI

**Files:** Modify `web/index.html`, `web/js/app.js`, `web/css/app.css`, `server/test/ui.smoke.mjs`, `README.md`.

**Interfaces:**
- Consumes: client fields `autoriza`, `autoriza_fecha`, `autoriza_por_nombre`; form field `autoriza` with values `si` / `no`.

- [ ] **Step 1: Extend the smoke test first**
  - Laura adds Ana (today) choosing **Sí** and Beatriz (+2 days) choosing **No**; saving a client with no answer shows `Indica si el cliente autoriza el tratamiento de datos`.
  - Inicio: Ana has the WhatsApp link with 57; Beatriz's row has no WhatsApp link and shows `No desea mensajes`.
  - Clients list shows `Autoriza` for Ana and `No desea mensajes` for Beatriz.
  - Reopening Ana's dialog shows the Sí radio checked and text starting `Autorizó el` and containing `Laura Gómez`.
  - A client inserted straight into the DB without answer (seed before the run) shows `Sin preguntar` in the list, keeps its WhatsApp link in Inicio and shows `Falta preguntar autorización`.
- [ ] **Step 2: Run** `cd server && npm run test:ui` — Expected: FAIL (radio not found).
- [ ] **Step 3: Implement**
  - `index.html`: in `#form-cliente`, before Notas, a `fieldset.autorizacion` with legend = the exact question, radios `name="autoriza"` values `si` (label `Sí`) and `no` (label `No`), and `<p class="autoriza-dialogo" hidden>`.
  - `app.js`: dialog sets the radio from `c.autoriza` (1 → si, 0 → no, null → none) and shows `Autorizó el {d} de {mes} de {aaaa} · {nombre}` / `No autorizó el …`; `botonWhatsApp` callers skip clients with `autoriza === 0` and show `No desea mensajes`; null shows the button plus `Falta preguntar autorización`; client list adds a state chip `Autoriza` / `No desea mensajes` / `Sin preguntar`.
  - `app.css`: radios inline, chip colours (reuse `.estado` look).
  - `README.md`: one bullet under "Uso diario" for the autorización.
- [ ] **Step 4: Run** `bash -c "cd server && npm test && npm run test:ui"` — Expected: all pass, `UI OK`. Look at the phone and PC screenshots.
- [ ] **Step 5: Commit** `git add web server/test/ui.smoke.mjs README.md docs/capturas && git commit -m "Pantallas: casilla de autorización de datos"`

### Task 3: Ship

- [ ] Merge to `main` (with the owner's choice), push; owner runs `bash /opt/clientes-salama/deploy/install.sh`; then republish `web/` to Vercel project `clientes-salama-perfum` and check file hashes with `list_deployment_files`.
