import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasHastaCumple, edadQueCumple, agrupar, linkWhatsApp, mensajeCumple } from '../../web/js/cumples.js';

const f = (a, m, d, h = 15) => new Date(a, m - 1, d, h);
const c = (nombre, dia, mes, anio = null) => ({ id: nombre, nombre, telefono: '3000000000', dia, mes, anio });

test('dias hasta el cumple: hoy, mañana y ya pasado', () => {
  assert.equal(diasHastaCumple(c('a', 19, 12), f(2026, 12, 19)), 0);
  assert.equal(diasHastaCumple(c('a', 20, 12), f(2026, 12, 19)), 1);
  assert.equal(diasHastaCumple(c('a', 18, 12), f(2026, 12, 19)), 364);
});

test('ventana de 7 dias cruza el fin de año', () => {
  const g = agrupar([c('Ene1', 1, 1), c('Dic31', 31, 12), c('Ene3', 3, 1), c('Ene5', 5, 1)], f(2026, 12, 28));
  assert.deepEqual(g.semana.map((x) => x.nombre), ['Dic31', 'Ene1', 'Ene3']);
  assert.deepEqual(g.semana.map((x) => x.dias), [3, 4, 6]);
  assert.deepEqual(g.mes, []);
});

test('29 de febrero sale el 28 en año no bisiesto y el 29 en bisiesto', () => {
  const p = c('Bisi', 29, 2);
  assert.equal(diasHastaCumple(p, f(2027, 2, 28)), 0);
  assert.equal(diasHastaCumple(p, f(2028, 2, 28)), 1);
  assert.equal(diasHastaCumple(p, f(2028, 2, 29)), 0);
  assert.deepEqual(agrupar([p], f(2027, 2, 28)).hoy.map((x) => x.nombre), ['Bisi']);
});

test('agrupa hoy, semana y resto del mes sin duplicados', () => {
  const lista = [c('Zoe', 10, 3), c('Ana', 10, 3), c('Bea', 12, 3), c('Caro', 20, 3), c('Dani', 31, 3), c('Eva', 2, 4), c('Fer', 9, 3)];
  const g = agrupar(lista, f(2026, 3, 10, 23));
  assert.deepEqual(g.hoy.map((x) => x.nombre), ['Ana', 'Zoe']);
  assert.deepEqual(g.semana.map((x) => x.nombre), ['Bea']);
  assert.deepEqual(g.mes.map((x) => x.nombre), ['Caro', 'Dani']);
});

test('edad que cumple', () => {
  assert.equal(edadQueCumple(c('a', 19, 12, 1990), f(2026, 12, 19)), 36);
  assert.equal(edadQueCumple(c('a', 1, 1, 1990), f(2026, 12, 19)), 37);
  assert.equal(edadQueCumple(c('a', 1, 1), f(2026, 12, 19)), null);
  const g = agrupar([c('a', 19, 12, 2000)], f(2026, 12, 19));
  assert.equal(g.hoy[0].edad, 26);
});

test('link de whatsapp con codigo de pais', () => {
  assert.equal(linkWhatsApp('3001234567', '57', 'Hola Ana'), 'https://wa.me/573001234567?text=Hola%20Ana');
  assert.equal(linkWhatsApp('573001234567', '57', 'Hola'), 'https://wa.me/573001234567?text=Hola');
  assert.equal(linkWhatsApp('300 123 4567', '+57', '¡Feliz!'), 'https://wa.me/573001234567?text=%C2%A1Feliz!');
});

test('mensaje de cumpleaños reemplaza el nombre', () => {
  assert.equal(mensajeCumple('¡Feliz cumpleaños, {nombre}! {nombre}', 'Ana'), '¡Feliz cumpleaños, Ana! Ana');
});
