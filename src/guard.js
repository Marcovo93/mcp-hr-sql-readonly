// Controllo «solo lettura» per costruzione: una query passa solo se è UNA SELECT.
// Il server non si fida del client: qualunque client MCP lo usi, le scritture non partono.
//
// Regole (sul testo fuori dalle stringhe tra apici):
//   - deve iniziare con SELECT
//   - niente punto e virgola (un solo statement)
//   - niente commenti (-- e /* */), che potrebbero nascondere altro testo
//   - niente parole di scrittura, DDL, permessi o esecuzione

const VIETATE = [
  'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'TRUNCATE', 'DROP', 'ALTER', 'CREATE',
  'GRANT', 'REVOKE', 'DENY', 'EXEC', 'EXECUTE', 'INTO', 'OPENROWSET', 'OPENQUERY',
  'OPENDATASOURCE', 'BULK', 'BACKUP', 'RESTORE', 'SHUTDOWN', 'DBCC', 'WAITFOR',
  'COPY', 'CALL', 'DO', 'LOCK', 'VACUUM',
];
const RE_VIETATE = new RegExp(`\\b(${VIETATE.join('|')})\\b`, 'i');
const RE_PROCEDURE = /\b(sp|xp)_\w+/i;
// Funzioni che in una SELECT scrivono, eseguono SQL da una stringa, leggono file del server o bloccano
// (soprattutto PostgreSQL: query_to_xml('delete ...') eseguirebbe qualunque istruzione). Revisione 30/11/2026.
const FUNZIONI_VIETATE = [
  'query_to_xml', 'query_to_xml_and_xmlschema', 'query_to_xmlschema', 'cursor_to_xml', 'dblink', 'dblink_exec',
  'dblink_send_query', 'dblink_open', 'setval', 'nextval', 'set_config', 'pg_terminate_backend', 'pg_cancel_backend',
  'pg_reload_conf', 'pg_rotate_logfile', 'pg_read_file', 'pg_read_binary_file', 'pg_ls_dir', 'pg_stat_file',
  'pg_file_write', 'lo_import', 'lo_export', 'lo_unlink', 'lo_create', 'lo_put', 'lo_from_bytea', 'pg_sleep',
  'pg_sleep_for', 'pg_sleep_until', 'pg_advisory_\\w+', 'pg_try_advisory_\\w+', 'pg_switch_wal', 'pg_create_restore_point',
  'pg_logical_emit_message', 'pg_notify', 'txid_\\w+', 'pg_create_\\w+_slot', 'pg_drop_replication_slot',
];
const RE_FUNZIONI = new RegExp(`\\b(${FUNZIONI_VIETATE.join('|')})\\s*\\(`, 'i');

export class QueryVietataError extends Error {}

/**
 * Toglie dal testo le stringhe tra apici ('...', con '' come apice interno) sostituendole con '', e gli identificatori
 * tra virgolette ("...", "" interno) o parentesi quadre ([...], ]] interno) sostituendoli con "". Un apostrofo dentro
 * un identificatore NON apre una stringa: prima un "a'" faceva perdere il conto e nascondeva un `; DELETE` (30/11/2026).
 * Rifiuta ciò che non si legge in un solo modo: stringhe PostgreSQL E'...' (barra rovesciata come escape), $...$,
 * una barra rovesciata subito prima di un apice dentro una stringa, virgolette o parentesi non chiuse.
 */
export function senzaStringhe(sql) {
  const chiudi = (i, fine, cosa) => {
    let j = i + 1;
    for (;;) {
      if (j >= sql.length) throw new QueryVietataError(`${cosa} non chiuso nella query.`);
      if (sql[j] === fine) {
        if (sql[j + 1] === fine) { j += 2; continue; }
        return j;
      }
      if (fine === "'" && sql[j] === '\\' && sql[j + 1] === "'") {
        throw new QueryVietataError('Barra rovesciata prima di un apice dentro una stringa: lettura ambigua, non ammessa.');
      }
      j++;
    }
  };
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'") {
      if (/[eE]/.test(sql[i - 1] || '') && !/\w/.test(sql[i - 2] || '')) {
        throw new QueryVietataError("Stringhe E'...' (escape con barra rovesciata) non ammesse.");
      }
      i = chiudi(i, "'", 'Apice') + 1;
      out += "''";
    } else if (ch === '"') {
      i = chiudi(i, '"', 'Identificatore tra virgolette') + 1;
      out += '""';
    } else if (ch === '[') {
      i = chiudi(i, ']', 'Identificatore tra parentesi quadre') + 1;
      out += '""';
    } else if (ch === '$') {
      throw new QueryVietataError('Il carattere $ fuori dalle stringhe non è ammesso (stringhe $$...$$ di PostgreSQL).');
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/** Restituisce la query ripulita dagli spazi esterni, o lancia QueryVietataError. */
export function verificaSoloLettura(sql) {
  if (typeof sql !== 'string' || !sql.trim()) throw new QueryVietataError('Query vuota.');
  const query = sql.trim();
  const codice = senzaStringhe(query);
  if (!/^SELECT\b/i.test(codice)) throw new QueryVietataError('Solo query che iniziano con SELECT.');
  if (codice.includes(';')) throw new QueryVietataError('Un solo statement: niente punto e virgola.');
  if (codice.includes('--') || codice.includes('/*')) throw new QueryVietataError('Niente commenti nella query.');
  const parola = RE_VIETATE.exec(codice);
  if (parola) throw new QueryVietataError(`Parola non ammessa in sola lettura: ${parola[1].toUpperCase()}.`);
  const proc = RE_PROCEDURE.exec(codice);
  if (proc) throw new QueryVietataError(`Procedure di sistema non ammesse: ${proc[0]}.`);
  const fun = RE_FUNZIONI.exec(codice);
  if (fun) throw new QueryVietataError(`Funzione non ammessa in sola lettura: ${fun[1]}.`);
  if (/\bNEXT\s+VALUE\s+FOR\b/i.test(codice)) throw new QueryVietataError('NEXT VALUE FOR (avanza una sequenza) non ammesso.');
  return query;
}
