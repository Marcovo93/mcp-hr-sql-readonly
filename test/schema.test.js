import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqlCercaTabelle, sqlCercaColonne, ordinaTabelle, sqlDescriviTabella, sqlEsempi, compatta } from '../src/schema.js';
import { verificaSoloLettura } from '../src/guard.js';

const SS = { nome: 'a', db: 'sqlserver', cpazi: '001' };
const PG = { nome: 'p', db: 'postgresql', cpazi: '001' };

test('cerca colonne: nome colonna con le parole, sola lettura', () => {
  const q = sqlCercaColonne(SS, 'orari');
  assert.match(q, /^SELECT TOP 300 TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA\.COLUMNS WHERE LOWER\(COLUMN_NAME\) LIKE '%orari%'/);
  assert.doesNotThrow(() => verificaSoloLettura(q));
});

test('ordinaTabelle: via gli altri ambienti dati, prima i nomi che iniziano con la parola e i più corti', () => {
  const nomi = ['ba_idp_company_mapping', 'coda_001company00', 'coda_005company00', 'xxxx_001company', 'abcd_001mycompanyzz', 'senza_codice_company'];
  assert.deepEqual(ordinaTabelle(nomi, SS, 'company'),
    ['xxxx_001company', 'coda_001company00', 'abcd_001mycompanyzz', 'senza_codice_company', 'ba_idp_company_mapping']);
  assert.deepEqual(ordinaTabelle(['coda_005company00', 'coda_001company00'], { ...SS, cpazi: '005' }, 'company'), ['coda_005company00']);
});

test('cerca_tabelle: SQL Server con TOP, _ letterale con ESCAPE, più parole in AND', () => {
  const q = sqlCercaTabelle(SS, 'hatg count_day', 30);
  assert.match(q, /^SELECT TOP 30 TABLE_NAME FROM INFORMATION_SCHEMA\.TABLES/);
  assert.match(q, /LOWER\(TABLE_NAME\) LIKE '%hatg%' ESCAPE '!'/);
  assert.match(q, /AND LOWER\(TABLE_NAME\) LIKE '%count!_day%' ESCAPE '!'/);
  assert.doesNotThrow(() => verificaSoloLettura(q));
});

test('cerca_tabelle: PostgreSQL con LIMIT', () => {
  const q = sqlCercaTabelle(PG, 'company', 10);
  assert.match(q, /LIMIT 10$/);
  assert.doesNotMatch(q, /TOP/);
});

test('cerca_tabelle: rifiuta parole con caratteri non ammessi', () => {
  for (const p of ["x'; --", 'a%b', '', 'a b c d e f g']) assert.throws(() => sqlCercaTabelle(SS, p, 10));
});

test('descrivi_tabella: colonne in ordine, nome validato', () => {
  const q = sqlDescriviTabella(SS, 'hrdd_001employee00');
  assert.match(q, /FROM INFORMATION_SCHEMA\.COLUMNS WHERE LOWER\(TABLE_NAME\) = 'hrdd_001employee00' ORDER BY ORDINAL_POSITION/);
  assert.doesNotThrow(() => verificaSoloLettura(q));
  for (const t of ["x'--", 'a b', 'a.b;']) assert.throws(() => sqlDescriviTabella(SS, t));
});

test('esempi: solo con azienda a 6 cifre, tra apici, TOP/LIMIT', () => {
  assert.equal(sqlEsempi(SS, 'hrdd_001employee00', '123456', 3), "SELECT TOP 3 * FROM hrdd_001employee00 WHERE IDCOMPANY = '123456'");
  assert.equal(sqlEsempi(PG, 't', '123456', 2), "SELECT * FROM t WHERE IDCOMPANY = '123456' LIMIT 2");
  assert.throws(() => sqlEsempi(SS, 't', '10434', 3), /6 cifre/);
  assert.throws(() => sqlEsempi(SS, 't', "123456' OR '1'='1", 3));
});

test('compatta: spazi finali tolti, colonne sempre vuote omesse, righe come array', () => {
  const r = compatta(['A', 'B', 'C'], [{ A: 'x  ', B: ' ', C: '1' }, { A: 'y', B: '', C: '2 ' }], { maxRighe: 10, maxCaratteri: 10000 });
  assert.deepEqual(r.colonne, ['A', 'C']);
  assert.deepEqual(r.righe, [['x', '1'], ['y', '2']]);
  assert.deepEqual(r.colonne_vuote_omesse, ['B']);
  assert.equal(r.totale_righe, 2);
  assert.equal(r.troncato, false);
});

test('compatta: taglia per righe e per caratteri, e lo dice', () => {
  const righe = Array.from({ length: 100 }, (_, i) => ({ A: 'valore'.repeat(10) + i }));
  const r = compatta(['A'], righe, { maxRighe: 50, maxCaratteri: 1000 });
  assert.equal(r.troncato, true);
  assert.ok(r.righe.length < 50);
  assert.ok(JSON.stringify(r.righe).length <= 1000);
  assert.equal(r.totale_righe, 100);
});
