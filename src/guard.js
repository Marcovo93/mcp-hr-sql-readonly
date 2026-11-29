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

export class QueryVietataError extends Error {}

/** Toglie le stringhe tra apici ('...' con '' come apice interno), sostituendole con ''. */
export function senzaStringhe(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= sql.length) throw new QueryVietataError('Apice non chiuso nella query.');
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue; }
          break;
        }
        j++;
      }
      out += "''";
      i = j + 1;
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
  return query;
}
