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

import { validaRichiesta, RichiestaNonValidaError } from '../src/api/parametri.js';

test('valida: richiesta corretta → path e query', () => {
  const r = validaRichiesta('timbrature', { fromDate: '2026-11-01', toDate: '2026-11-30', companyCode: '999999' });
  assert.equal(r.path, '/stamping');
  assert.deepEqual(r.query, { fromDate: '2026-11-01', toDate: '2026-11-30', companyCode: '999999' });
});

test('valida: endpoint sconosciuto, parametro sconosciuto, obbligatorio mancante, valore fuori elenco', () => {
  assert.throws(() => validaRichiesta('cancella_tutto', {}), RichiestaNonValidaError);
  assert.throws(() => validaRichiesta('aziende', { foo: 'x' }), /parametro "foo"/);
  assert.throws(() => validaRichiesta('timbrature', { fromDate: '2026-11-01' }), /toDate/);
  assert.throws(() => validaRichiesta('rapporti', { type: 'salary' }), /type/);
});

test('valida: date nel formato AAAA-MM-GG, numeri interi, valori solo stringa/numero/booleano', () => {
  assert.throws(() => validaRichiesta('turni', { fromDate: '01/11/2026', toDate: '2026-11-30' }), /fromDate/);
  assert.throws(() => validaRichiesta('organigramma_struttura', { modelCompanyCode: '1', modelCode: '1', referenceDate: 'ieri' }), /referenceDate/);
  assert.throws(() => validaRichiesta('aziende', { companyCode: { $ne: 1 } }), /companyCode/);
  const r = validaRichiesta('organigramma_responsabile', {
    modelCompanyCode: 'A', modelCode: 'M', subjectCompanyCode: 'A', subjectCode: 'S', indirectEmployees: true, maximumHierarchyLevel: 2,
  });
  assert.equal(r.query.indirectEmployees, 'true');
  assert.equal(r.query.maximumHierarchyLevel, '2');
});
