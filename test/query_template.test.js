import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validaTemplate, componiSql, TIPI, segnapostoTraApici } from '../src/query_template.js';

const R = (x = {}) => ({
  nome: 'elenco_righe', descrizione: 'Righe di un\'azienda',
  parametri: { azienda: 'azienda' },
  sql: 'SELECT A, B FROM tabella_x WHERE IDCOMPANY = {azienda} ORDER BY A', ...x,
});

test('query template valido: compone la SELECT con valori tra apici', () => {
  const [r] = validaTemplate([R()]);
  assert.equal(componiSql(r, { azienda: '123456' }), "SELECT A, B FROM tabella_x WHERE IDCOMPANY = '123456' ORDER BY A");
});

test('tipi: azienda 6 cifre senza correzioni, dipendente riempito di zeri, testo con apice raddoppiato', () => {
  const [r] = validaTemplate([R({ parametri: { azienda: 'azienda', dipendente: 'dipendente', cognome: 'testo' },
    sql: 'SELECT A FROM t WHERE IDCOMPANY = {azienda} AND IDEMPLOY = {dipendente} AND C = {cognome}' })]);
  assert.equal(componiSql(r, { azienda: '123456', dipendente: '3', cognome: "D'ANGELO" }),
    "SELECT A FROM t WHERE IDCOMPANY = '123456' AND IDEMPLOY = '0000003' AND C = 'D''ANGELO'");
  assert.throws(() => componiSql(r, { azienda: '12345', dipendente: '3', cognome: 'X' }), /6 cifre/);
  assert.throws(() => componiSql(r, { azienda: '123456', dipendente: '12345678', cognome: 'X' }), /dipendente/);
  assert.throws(() => componiSql(r, { azienda: '123456', dipendente: '3' }), /cognome/);
});

test('modificatore :inizio per le ricerche per iniziale', () => {
  const [r] = validaTemplate([R({ parametri: { azienda: 'azienda', cognome: 'testo' },
    sql: 'SELECT A FROM t WHERE IDCOMPANY = {azienda} AND C LIKE {cognome:inizio}' })]);
  assert.equal(componiSql(r, { azienda: '123456', cognome: 'ros' }), "SELECT A FROM t WHERE IDCOMPANY = '123456' AND C LIKE 'ROS%'");
});

test('parametro con zeri: un codice numerico perso dal modello (3 invece di "03") torna alla sua lunghezza', () => {
  const [r] = validaTemplate([R({ parametri: { azienda: 'azienda', codice: { tipo: 'codice', zeri: 2 } },
    sql: 'SELECT A FROM t WHERE IDCOMPANY = {azienda} AND C = {codice}' })]);
  assert.equal(componiSql(r, { azienda: '123456', codice: 3 }), "SELECT A FROM t WHERE IDCOMPANY = '123456' AND C = '03'");
  assert.equal(componiSql(r, { azienda: '123456', codice: '03' }), "SELECT A FROM t WHERE IDCOMPANY = '123456' AND C = '03'");
  assert.equal(componiSql(r, { azienda: '123456', codice: 'AB' }), "SELECT A FROM t WHERE IDCOMPANY = '123456' AND C = 'AB'");
  assert.throws(() => componiSql(r, { azienda: '123456', codice: 0.5 }), /codice/);
  assert.throws(() => validaTemplate([R({ parametri: { azienda: { tipo: 'azienda', zeri: 'x' } } })]), /zeri/);
});

test('data e mese', () => {
  assert.equal(TIPI.data.normalizza('2026-11-30'), '2026-11-30');
  assert.throws(() => TIPI.data.normalizza('30/11/2026'));
  assert.equal(TIPI.mese.normalizza('2026-11'), '2026-11');
  assert.throws(() => TIPI.mese.normalizza('2026-13'));
});

test('query template sbagliati: rifiutati al caricamento con il motivo', () => {
  assert.throws(() => validaTemplate([R({ nome: 'query' })]), /riservato/);
  assert.throws(() => validaTemplate([R({ nome: 'Nome Brutto' })]), /nome/);
  assert.throws(() => validaTemplate([R({ parametri: { azienda: 'sconosciuto' } })]), /tipo/);
  assert.throws(() => validaTemplate([R({ sql: 'SELECT A FROM t WHERE IDCOMPANY = {azienda} AND B = {altro}' })]), /altro/);
  assert.throws(() => validaTemplate([R({ parametri: { azienda: 'azienda', mai: 'codice' } })]), /mai/);
  assert.throws(() => validaTemplate([R({ sql: 'DELETE FROM t WHERE IDCOMPANY = {azienda}' })]), /SELECT|lettura|vietat/i);
  assert.throws(() => validaTemplate([R(), R()]), /doppio/);
  assert.throws(() => validaTemplate([R({ sql: "SELECT A FROM t WHERE IDCOMPANY = '{azienda}'" })]), /apici/);
});

test('tipo login: tiene maiuscole e minuscole, rifiuta spazi e apici', () => {
  assert.equal(TIPI.login.normalizza('mario_rossi.1'), 'mario_rossi.1');
  assert.throws(() => TIPI.login.normalizza("a' OR 1=1"), /login/);
  assert.throws(() => TIPI.login.normalizza('a b'), /login/);
});

test('segnaposto tra apici: riconosciuto solo se davvero dentro una stringa', () => {
  assert.equal(segnapostoTraApici("WHERE A = '{x}'"), true);
  assert.equal(segnapostoTraApici("WHERE A = 'l''{x}'"), true);
  assert.equal(segnapostoTraApici("WHERE A = SUBSTRING({m}, 6, 2) + '-' + LEFT({m}, 4)"), false);
  assert.equal(segnapostoTraApici("WHERE A = REPLACE({g}, '-', '') AND B = {x}"), false);
});
