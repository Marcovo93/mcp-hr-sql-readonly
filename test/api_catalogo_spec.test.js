// Confronta il catalogo con la specifica OpenAPI ufficiale, se MCP_ZUCCHETTI_API_SPEC punta al file scaricato.
// La specifica è di Zucchetti e non sta nel progetto: senza variabile il test viene saltato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATALOGO, VERSIONE_SPEC } from '../src/api/catalogo.js';

const SPEC = process.env.MCP_ZUCCHETTI_API_SPEC;

test('catalogo allineato alla specifica OpenAPI', t => {
  if (!SPEC || !fs.existsSync(SPEC)) { t.skip('MCP_ZUCCHETTI_API_SPEC non impostata'); return; }
  const d = JSON.parse(fs.readFileSync(SPEC, 'utf8'));
  assert.equal(d.info.version, VERSIONE_SPEC, 'versione della specifica cambiata: rivedere il catalogo');
  const par = x => (x.$ref ? d.components.parameters[x.$ref.split('/').pop()] : x);
  const get = Object.entries(d.paths).filter(([, m]) => m.get);
  assert.deepEqual(Object.values(CATALOGO).map(e => e.path).sort(), get.map(([p]) => p).sort());
  for (const [p, m] of get) {
    const e = Object.values(CATALOGO).find(x => x.path === p);
    const ps = [...(m.parameters || []), ...(m.get.parameters || [])].map(par);
    assert.deepEqual(Object.keys(e.parametri).sort(), ps.map(x => x.name).sort(), p);
    for (const x of ps) {
      assert.equal(e.parametri[x.name].obbligatorio, !!x.required, `${p} ${x.name}: obbligatorio`);
      const en = x.schema?.enum;
      if (en) assert.deepEqual([...e.parametri[x.name].valori].sort(), en.map(String).sort(), `${p} ${x.name}: valori`);
    }
  }
});
