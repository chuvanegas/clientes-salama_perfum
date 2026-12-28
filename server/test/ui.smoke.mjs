// Prueba de humo de la interfaz: levanta el servidor con la web y la recorre en celular y PC.
// Uso: node test/ui.smoke.mjs [carpeta-capturas]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const aqui = path.dirname(new URL(import.meta.url).pathname);
const capturas = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'capturas-'));
fs.mkdirSync(capturas, { recursive: true });
const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-'));
const hoy = new Date();
const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pasado = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 2);
const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);

// Cliente de antes de existir la casilla: queda "sin preguntar".
{
  const { abrirDb } = await import('../src/db.js');
  const { repo } = await import('../src/clientes.js');
  const db = abrirDb(path.join(datos, 'clientes.db'), { passwordAdmin: 'clave-salma' });
  repo(db).crear({ nombre: 'Carla Ruiz', telefono: '3205551111', dia: manana.getDate(), mes: manana.getMonth() + 1, anio: null, notas: '' });
  db.close();
}

const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(aqui, '../src/index.js')], {
  env: { ...process.env, APP_PASSWORD: 'clave-salma', APP_SECRET: 'x'.repeat(64), DATA_DIR: datos, PORT: String(PORT), WEB_DIR: path.join(aqui, '../../web') },
  stdio: 'inherit',
});
await new Promise((r) => setTimeout(r, 800));

async function entrar(page, usuario, password) {
  await page.getByLabel('Usuario').fill(usuario);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByRole('heading', { name: /^Hoy, / }).waitFor();
}
async function salir(page) {
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByLabel('Usuario').waitFor();
}

const browser = await chromium.launch();
try {
  // ---------- Celular: admin crea a Laura; Laura registra clientes ----------
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(`${BASE}/`);
  await page.getByLabel('Usuario').fill('admin');
  await page.getByLabel('Contraseña').fill('mala');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('Usuario o contraseña incorrectos').waitFor();
  await page.getByLabel('Contraseña').fill('clave-salma');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('Hoy nadie cumple años').waitFor();
  await page.locator('.semana').getByText('Carla Ruiz').waitFor();
  await page.screenshot({ path: path.join(capturas, 'celular-0-vacio.png') });

  await page.getByRole('link', { name: 'Vendedores' }).click();
  await page.getByRole('button', { name: 'Agregar vendedor' }).click();
  const dv = page.locator('#dialogo-vendedor');
  await dv.getByLabel('Nombre').fill('Laura Gómez');
  await dv.getByLabel('Usuario').fill('laura');
  await dv.getByLabel('Contraseña inicial').fill('corta');
  await dv.getByRole('button', { name: 'Guardar vendedor' }).click();
  await dv.getByText('La contraseña debe tener al menos 8 caracteres').waitFor();
  await dv.getByLabel('Contraseña inicial').fill('laura1234');
  await dv.getByRole('button', { name: 'Guardar vendedor' }).click();
  await page.getByText('Vendedor creado').waitFor();
  await page.locator('.vendedor', { hasText: 'Laura Gómez' }).waitFor();
  await page.screenshot({ path: path.join(capturas, 'celular-4-vendedores.png') });
  await salir(page);

  await entrar(page, 'laura', 'laura1234');
  assert.equal(await page.getByRole('link', { name: 'Vendedores' }).count(), 0);
  const dc = page.locator('#dialogo-cliente');
  for (const [n, tel, d, autoriza] of [['Ana Pérez', '3001234567', hoy, 'Sí'], ['Beatriz Gómez', '3109876543', pasado, 'No']]) {
    await page.getByRole('link', { name: 'Clientes' }).click();
    await page.getByRole('button', { name: 'Agregar cliente' }).click();
    await dc.getByLabel('Nombre').fill(n);
    await dc.getByLabel('Teléfono').fill(tel);
    await dc.getByLabel('Día').selectOption(String(d.getDate()));
    await dc.getByLabel('Mes').selectOption(meses[d.getMonth()]);
    if (n === 'Ana Pérez') await dc.getByLabel('Año (opcional)').fill('1990');
    await dc.getByRole('radio', { name: autoriza, exact: true }).check();
    await dc.getByRole('button', { name: 'Guardar cliente' }).click();
    await page.getByText('Cliente guardado').waitFor();
  }
  await page.getByRole('button', { name: 'Agregar cliente' }).click();
  // Mismo nombre y mismo número (escrito distinto): sigue siendo repetido
  await dc.getByLabel('Nombre').fill('ana perez');
  await dc.getByLabel('Teléfono').fill('300 123 4567');
  await dc.getByRole('button', { name: 'Guardar cliente' }).click();
  await dc.getByText('Indica si el cliente autoriza el tratamiento de datos').waitFor();
  await dc.getByRole('radio', { name: 'Sí', exact: true }).check();
  await dc.getByRole('button', { name: 'Guardar cliente' }).click();
  await dc.getByText('Ya existe un cliente con ese nombre y teléfono').waitFor();
  await dc.getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('.cliente', { hasText: 'Ana Pérez' }).click();
  assert.equal(await dc.getByRole('button', { name: 'Borrar' }).isVisible(), false);
  await dc.getByText('Registrado por Laura Gómez').waitFor();
  assert.equal(await dc.getByRole('radio', { name: 'Sí', exact: true }).isChecked(), true);
  await page.screenshot({ path: path.join(capturas, 'celular-5-autorizacion.png') });
  assert.match(await dc.locator('.autoriza-dialogo').innerText(), /^Autorizó el \d+ de \S+ de \d{4} · Laura Gómez$/);
  await dc.getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('.cliente', { hasText: 'Ana Pérez' }).getByText('Autoriza', { exact: true }).waitFor();
  await page.locator('.cliente', { hasText: 'Beatriz Gómez' }).getByText('No desea mensajes').waitFor();
  await page.locator('.cliente', { hasText: 'Carla Ruiz' }).getByText('Sin preguntar').waitFor();
  await page.getByLabel('Buscar').fill('beat');
  assert.equal(await page.locator('.cliente').count(), 1);
  await page.screenshot({ path: path.join(capturas, 'celular-2-clientes.png') });
  await page.getByRole('link', { name: 'Inicio' }).click();
  await page.locator('.hoy').getByText('Ana Pérez').waitFor();
  const href = await page.locator('.hoy a.wa').first().getAttribute('href');
  assert.match(href, /^https:\/\/wa\.me\/573001234567\?text=/);
  const beatriz = page.locator('.semana li', { hasText: 'Beatriz Gómez' });
  await beatriz.getByText('No desea mensajes').waitFor();
  assert.equal(await beatriz.locator('a.wa').count(), 0);
  const carla = page.locator('.semana li', { hasText: 'Carla Ruiz' });
  await carla.getByText('Falta preguntar autorización').waitFor();
  assert.equal(await carla.locator('a.wa').count(), 1);
  await page.screenshot({ path: path.join(capturas, 'celular-1-inicio.png'), fullPage: true });
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByText('Sesión: Laura Gómez (vendedor)').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Descargar clientes (Excel)' }).count(), 0);
  await page.screenshot({ path: path.join(capturas, 'celular-3-ajustes-vendedor.png') });
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByLabel('Usuario').waitFor();

  // sesión alterada: vuelve a pedir la entrada
  await page.evaluate(() => localStorage.setItem('token', 'token-malo'));
  await page.goto(`${BASE}/#clientes`);
  await page.getByLabel('Usuario').waitFor();
  assert.deepEqual(errores, []);
  await page.close();

  // ---------- PC: el admin ve quién registró y puede borrar ----------
  const pc = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  pc.on('pageerror', (e) => errores.push(e.message));
  pc.on('dialog', (d) => d.accept());
  await pc.goto(`${BASE}/`);
  await entrar(pc, 'admin', 'clave-salma');
  await pc.locator('.hoy').getByText('Ana Pérez').waitFor();
  await pc.screenshot({ path: path.join(capturas, 'pc-1-inicio.png') });
  await pc.getByRole('link', { name: 'Clientes' }).click();
  await pc.locator('.cliente', { hasText: 'Beatriz Gómez' }).getByText('Registrado por Laura Gómez').waitFor();
  await pc.screenshot({ path: path.join(capturas, 'pc-2-clientes.png') });
  await pc.locator('.cliente', { hasText: 'Beatriz Gómez' }).click();
  await pc.locator('#dialogo-cliente').getByRole('button', { name: 'Borrar' }).click();
  await pc.getByText('Cliente borrado').waitFor();
  assert.equal(await pc.locator('.cliente').count(), 2);
  await pc.getByRole('link', { name: 'Vendedores' }).click();
  await pc.locator('.vendedor', { hasText: 'Laura Gómez' }).getByRole('button', { name: 'Desactivar' }).click();
  await pc.locator('.vendedor', { hasText: 'Laura Gómez' }).getByText('Inactivo').waitFor();
  await pc.screenshot({ path: path.join(capturas, 'pc-3-vendedores.png') });
  await pc.getByRole('link', { name: 'Ajustes' }).click();
  await pc.getByRole('button', { name: 'Descargar clientes (Excel)' }).waitFor();
  assert.deepEqual(errores, []);
  console.log('UI OK. Capturas en', capturas);
} catch (e) {
  for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: path.join(capturas, `fallo-${i}.png`) }).catch(() => {});
  throw e;
} finally {
  await browser.close();
  srv.kill();
}
