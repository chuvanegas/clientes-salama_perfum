import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientesACsv } from '../src/csv.js';

test('fecha de autorizacion en hora de Colombia', () => {
  // 8:00 p. m. del 19 de diciembre en Colombia = 01:00 del 20 en UTC.
  const csv = clientesACsv([{ nombre: 'Ana', telefono: '3001234567', dia: 1, mes: 2, anio: null, notas: '',
    registrado_por: 'Laura', autoriza: 1, autoriza_fecha: '2026-12-20T01:00:00.000Z' }]);
  assert.equal(csv.split('\r\n')[1], 'Ana;3001234567;01/02;;;Laura;Sí;19/12/2026');
});
