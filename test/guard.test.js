import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificaSoloLettura, senzaStringhe, QueryVietataError } from '../src/guard.js';

const passa = sql => assert.equal(verificaSoloLettura(sql), sql.trim());
const rifiuta = (sql, re) => assert.throws(() => verificaSoloLettura(sql), e => e instanceof QueryVietataError && re.test(e.message));

test('SELECT semplici passano', () => {
  passa('SELECT TOP 10 * FROM hrdd_001employee00 WHERE IDCOMPANY = \'999999\'');
  passa('  select count(*) from cpusers  ');
  passa('SELECT a.IDEMPLOY FROM hrdd_001employee00 a JOIN hrdd_001employee11 b ON a.IDEMPLOY = b.IDEMPLOY');
});

test('parole vietate dentro una stringa non bloccano', () => {
  passa("SELECT * FROM t WHERE DS = 'INSERT INTO; DROP -- /*'");
  passa("SELECT * FROM t WHERE DS = 'l''apice; DELETE'");
});

test('scritture e DDL rifiutate', () => {
  rifiuta("UPDATE t SET a = 1", /SELECT/);
  rifiuta("DELETE FROM t", /SELECT/);
  rifiuta("SELECT * INTO copia FROM t", /INTO/);
  rifiuta("SELECT * FROM t WHERE 1 = 1 UNION SELECT * FROM OPENROWSET('x')", /OPENROWSET/);
  rifiuta("SELECT 1 EXEC sp_who", /EXEC/);
  rifiuta("SELECT * FROM sys.objects WHERE name = xp_cmdshell", /xp_cmdshell/);
});

test('più statement e commenti rifiutati', () => {
  rifiuta("SELECT 1; DELETE FROM t", /punto e virgola/);
  rifiuta("SELECT 1 -- commento", /commenti/);
  rifiuta("SELECT 1 /* x */", /commenti/);
});

test('apice non chiuso e query vuota rifiutati', () => {
  rifiuta("SELECT * FROM t WHERE a = 'x", /Apice/);
  rifiuta('   ', /vuota/);
});

test('nomi colonna che contengono parole vietate come sottostringa passano', () => {
  passa('SELECT UPDATED_AT, INSERTDATE, DTCREATE FROM t');
});

test('senzaStringhe sostituisce il contenuto tra apici', () => {
  assert.equal(senzaStringhe("a = 'x;y' AND b = 'l''a'"), "a = '' AND b = ''");
});
