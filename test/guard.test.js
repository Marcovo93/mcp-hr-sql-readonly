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

test('revisione 30/11: apostrofo dentro un identificatore tra virgolette o parentesi non nasconde altro', () => {
  rifiuta('SELECT 1 AS "x\'"; DELETE FROM t WHERE c = \'\'\'\'', /punto e virgola|DELETE/);
  rifiuta("SELECT 1 AS [x']; DELETE FROM t WHERE c = ''''", /punto e virgola|DELETE/);
  rifiuta('SELECT "a\'" FROM t; DELETE FROM t WHERE "b\'" = 1', /punto e virgola|DELETE/);
  passa('SELECT "DELETE" , [INSERT] FROM t');
  passa('SELECT [col]]x] FROM t WHERE a = \'x\'');
  rifiuta('SELECT "x FROM t', /chius/);
  rifiuta('SELECT [x FROM t', /chius/);
});

test('revisione 30/11: stringhe PostgreSQL ambigue rifiutate', () => {
  rifiuta("SELECT E'\\'' ; DELETE FROM t", /E'|punto e virgola/);
  rifiuta("SELECT e'x' FROM t", /E'/);
  rifiuta('SELECT $$x$$ FROM t', /\$/);
  rifiuta("SELECT 'a\\' FROM t WHERE b = '; DELETE FROM t'", /barra/i);
});

test('revisione 30/11: funzioni che scrivono o eseguono SQL rifiutate', () => {
  for (const f of ['query_to_xml', 'dblink', 'dblink_exec', 'setval', 'nextval', 'set_config', 'pg_terminate_backend',
    'pg_cancel_backend', 'pg_read_file', 'pg_ls_dir', 'lo_import', 'lo_export', 'pg_sleep', 'pg_advisory_lock', 'pg_reload_conf']) {
    rifiuta(`SELECT ${f}('x') FROM t`, /Funzione/);
    rifiuta(`SELECT ${f.toUpperCase()} ('x')`, /Funzione/);
  }
  rifiuta('SELECT NEXT VALUE FOR seq', /NEXT VALUE/);
  passa("SELECT * FROM t WHERE DS = 'setval(1)'");
  passa('SELECT nextval_col FROM t');
});

test('senzaStringhe sostituisce il contenuto tra apici', () => {
  assert.equal(senzaStringhe("a = 'x;y' AND b = 'l''a'"), "a = '' AND b = ''");
});
