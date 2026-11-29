import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGO, VERSIONE_SPEC } from '../src/api/catalogo.js';

test('catalogo: 13 endpoint GET della specifica 26.03.00', () => {
  assert.equal(VERSIONE_SPEC, '26.03.00');
  assert.equal(Object.keys(CATALOGO).length, 13);
  for (const [nome, e] of Object.entries(CATALOGO)) {
    assert.match(nome, /^[a-z_]+$/);
    assert.match(e.path, /^\//);
    assert.ok(e.descrizione.length > 10, nome);
  }
});
