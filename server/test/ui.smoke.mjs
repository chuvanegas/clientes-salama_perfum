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
const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-'));

const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(aqui, '../src/index.js')], {
  env: { ...process.env, APP_PASSWORD: 'clave-salma', APP_SECRET: 'x'.repeat(64), DATA_DIR: datos, PORT: String(PORT), WEB_DIR: path.join(aqui, '../../web') },
  stdio: 'inherit',
});
await new Promise((r) => setTimeout(r, 800));

const hoy = new Date();
const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 2);

const browser = await chromium.launch();
try {
  for (const [nombre, viewport] of [['celular', { width: 390, height: 844 }], ['pc', { width: 1280, height: 800 }]]) {
    const page = await browser.newPage({ viewport });
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(`http://localhost:${PORT}/`);
    await page.getByLabel('Contraseña').fill('mala');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByText('Contraseña incorrecta').waitFor();
    await page.getByLabel('Contraseña').fill('clave-salma');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.getByRole('heading', { name: /^Hoy, / }).waitFor();
    if (nombre === 'celular') {
      await page.getByText('Hoy nadie cumple años').waitFor();
      await page.screenshot({ path: path.join(capturas, `${nombre}-0-vacio.png`) });
    }

    if (nombre === 'celular') {
      for (const [n, tel, d] of [['Ana Pérez', '3001234567', hoy], ['Beatriz Gómez', '3109876543', manana]]) {
        await page.getByRole('link', { name: 'Clientes' }).click();
        await page.getByRole('button', { name: 'Agregar cliente' }).click();
        await page.getByLabel('Nombre').fill(n);
        await page.getByLabel('Teléfono').fill(tel);
        await page.getByLabel('Día').selectOption(String(d.getDate()));
        await page.getByLabel('Mes').selectOption(meses[d.getMonth()]);
        if (n === 'Ana Pérez') await page.getByLabel('Año (opcional)').fill('1990');
        await page.getByRole('button', { name: 'Guardar cliente' }).click();
        await page.getByText('Cliente guardado').waitFor();
      }
      // duplicado
      await page.getByRole('button', { name: 'Agregar cliente' }).click();
      await page.getByLabel('Nombre').fill('Copia');
      await page.getByLabel('Teléfono').fill('300 123 4567');
      await page.getByRole('button', { name: 'Guardar cliente' }).click();
      await page.getByText('Ya existe un cliente con ese teléfono').waitFor();
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page.getByLabel('Buscar').fill('beat');
      assert.equal(await page.locator('.cliente').count(), 1);
      await page.screenshot({ path: path.join(capturas, `${nombre}-2-clientes.png`) });
      await page.getByRole('link', { name: 'Inicio' }).click();
    } else {
      await page.reload();
    }
    await page.locator('.hoy').getByText('Ana Pérez').waitFor();
    const href = await page.locator('.hoy a.wa').first().getAttribute('href');
    assert.match(href, /^https:\/\/wa\.me\/573001234567\?text=/);
    assert.match(decodeURIComponent(href), /Ana Pérez/);
    await page.locator('.semana').getByText('Beatriz Gómez').waitFor();
    await page.screenshot({ path: path.join(capturas, `${nombre}-1-inicio.png`), fullPage: true });

    await page.getByRole('link', { name: 'Ajustes' }).click();
    await page.getByRole('button', { name: 'Descargar clientes (Excel)' }).waitFor();
    await page.screenshot({ path: path.join(capturas, `${nombre}-3-ajustes.png`) });
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.getByLabel('Contraseña').waitFor();
    // sesión vencida o alterada: vuelve a pedir la contraseña
    await page.evaluate(() => localStorage.setItem('token', 'token-malo'));
    await page.goto(`http://localhost:${PORT}/#clientes`);
    await page.getByLabel('Contraseña').waitFor();
    await page.getByText('Tu sesión venció. Ingresa de nuevo.').waitFor();
    assert.deepEqual(errores, []);
    await page.close();
  }
  console.log('UI OK. Capturas en', capturas);
} finally {
  await browser.close();
  srv.kill();
}
