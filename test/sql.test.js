import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifica, leggiTabella } from '../src/sql.js';
import { ambiente, controllaTabelle } from '../src/ambienti.js';

test('classifica le risposte del servlet', () => {
  assert.equal(classifica('<DIV>None rows are selected</DIV>').tipo, 'vuota');
  assert.equal(classifica('<input name="m_cUserName">').tipo, 'scaduta');
  assert.equal(classifica("<script>window.open('../index.htm')</script>").tipo, 'scaduta');
  assert.equal(classifica('<html>nulla</html>').tipo, 'scaduta');
  const e = classifica('<b>DBException</b> Invalid column name');
  assert.equal(e.tipo, 'errore');
  assert.match(e.messaggio, /Invalid column name/);
  assert.equal(classifica('<TABLE><TR><TD>A</TD></TR></TABLE>').tipo, 'righe');
});

test('errori: entità HTML decodificate e suggerimento per nomi inesistenti', () => {
  const t = classifica("<b>DBException</b> Invalid object name &#39;hrdd_01company02&#39;.");
  assert.match(t.messaggio, /Invalid object name 'hrdd_01company02'/);
  assert.match(t.messaggio, /INFORMATION_SCHEMA\.TABLES/);
  const c = classifica("<b>DBException</b> Invalid column name &#39;PIPPO&#39;.");
  assert.match(c.messaggio, /INFORMATION_SCHEMA\.COLUMNS/);
  const n = classifica('<b>DBException</b> Conversion failed when converting the varchar value');
  assert.match(n.messaggio, /tra apici/);
});

test('legge la tabella HTML', () => {
  const html = '<TABLE><TR><TD>ID</TD><TD>DS</TD></TR><TR><TD>1</TD><TD>a &lt;&gt; b</TD></TR><TR><TD>2</TD><TD>&nbsp;</TD></TR></TABLE>';
  assert.deepEqual(leggiTabella(html), {
    colonne: ['ID', 'DS'],
    righe: [{ ID: '1', DS: 'a <> b' }, { ID: '2', DS: '' }],
  });
});

const registro = {
  default: 'prova',
  ambienti: {
    prova: { url_hr: 'https://esempio.invalid/app' },
    dati002: { url_hr: 'https://esempio.invalid/app/', cpazi: '002' },
  },
};

test('ambiente: default, slash finale, nome sconosciuto', () => {
  const a = ambiente('', registro);
  assert.equal(a.nome, 'prova');
  assert.equal(a.url_hr, 'https://esempio.invalid/app/');
  assert.equal(a.cpazi, '001');
  assert.throws(() => ambiente('Prova', registro), /non registrato/);
});

test('controllaTabelle: sul 002 un nome _001 fuori dagli apici ferma la query', () => {
  const a = ambiente('dati002', registro);
  assert.equal(controllaTabelle("SELECT * FROM haop_002mes WHERE X = 'haop_001mes'", a), "SELECT * FROM haop_002mes WHERE X = 'haop_001mes'");
  assert.throws(() => controllaTabelle('SELECT * FROM haop_001mes', a), /altro ambiente/);
  assert.equal(controllaTabelle('SELECT * FROM haop_002mes', ambiente('prova', registro)), 'SELECT * FROM haop_002mes');
});
