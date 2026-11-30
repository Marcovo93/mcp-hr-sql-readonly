// Aiuti per chi non conosce lo schema (pensati per i modelli piccoli): query già pronte su INFORMATION_SCHEMA
// e risposte compatte. Solo conoscenza generica del database, nessuna mappa di tabelle o clienti.
// Ogni valore che entra in una query è validato qui: niente apici, niente caratteri liberi.

const PAROLA = /^[A-Za-z0-9_]{2,40}$/;
const TABELLA = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const AZIENDA = /^\d{6}$/;

const pg = amb => amb.db === 'postgresql';
const limita = (amb, sql, n) => (pg(amb) ? `${sql} LIMIT ${n}` : sql.replace(/^SELECT /, `SELECT TOP ${n} `));

function intero(n, min, max, def) {
  const v = Number.isInteger(n) ? n : def;
  return Math.min(Math.max(v, min), max);
}

function paroleValidate(parole) {
  const lista = String(parole || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!lista.length || lista.length > 5) throw new Error('Da 1 a 5 parole da cercare nel nome della tabella.');
  for (const p of lista) {
    if (!PAROLA.test(p)) throw new Error(`Parola non ammessa: "${p}" (solo lettere, cifre e _, da 2 a 40 caratteri).`);
  }
  return lista;
}
const condizione = (campo, lista) => lista.map(p => `LOWER(${campo}) LIKE '%${p.replace(/_/g, '!_')}%' ESCAPE '!'`).join(' AND ');

/** Tabelle il cui nome contiene TUTTE le parole (separate da spazi). `_` cercato come carattere, non jolly.
 *  Se ne prendono molte (500): ordinamento e taglio li fa `ordinaTabelle`, non l'ordine alfabetico. */
export function sqlCercaTabelle(amb, parole, max = 500) {
  const lista = paroleValidate(parole);
  return limita(amb, `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE ${condizione('TABLE_NAME', lista)} ORDER BY TABLE_NAME`,
    intero(max, 1, 500, 500));
}

/** Colonne il cui nome contiene TUTTE le parole: trovano la tabella anche quando il nome della tabella non aiuta. */
export function sqlCercaColonne(amb, parole, max = 300) {
  const lista = paroleValidate(parole);
  return limita(amb, `SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE ${condizione('COLUMN_NAME', lista)} `
    + 'ORDER BY TABLE_NAME, COLUMN_NAME', intero(max, 1, 500, 300));
}

/** Codice ambiente dati nel nome (prefisso_NNNnome, es. hrdd_005employee00), o null se il nome non ne ha. */
export function codiceAmbienteDati(tabella) {
  const m = /^[a-z0-9]+_(\d{3})[a-z]/i.exec(tabella);
  return m ? m[1] : null;
}

/** Tiene le tabelle dell'ambiente dati dell'ambiente (e quelle senza codice), le più corte e vicine alle parole prima. */
export function ordinaTabelle(nomi, amb, parole) {
  const cod = amb.cpazi || '001';
  const lista = String(parole || '').toLowerCase().split(/\s+/).filter(Boolean);
  const voto = t => {
    const n = t.toLowerCase().replace(/^[a-z0-9]+_\d{3}/, '');
    return (lista.some(p => n === p || n.startsWith(p)) ? 0 : 1000) + t.length;
  };
  return [...new Set(nomi)].filter(t => { const c = codiceAmbienteDati(t); return !c || c === cod; })
    .sort((a, b) => voto(a) - voto(b) || a.localeCompare(b));
}

export function nomeTabella(tabella) {
  const t = String(tabella || '').trim();
  if (!TABELLA.test(t)) throw new Error(`Nome di tabella non valido: "${t}" (solo lettere, cifre e _).`);
  return t;
}

/** Colonne di una tabella con tipo, lunghezza e obbligatorietà, nell'ordine della tabella. */
export function sqlDescriviTabella(amb, tabella) {
  const t = nomeTabella(tabella).toLowerCase();
  return 'SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS '
    + `WHERE LOWER(TABLE_NAME) = '${t}' ORDER BY ORDINAL_POSITION`;
}

/** Poche righe di esempio di una tabella, sempre filtrate su un'azienda. */
export function sqlEsempi(amb, tabella, azienda, n = 3) {
  const t = nomeTabella(tabella);
  if (!AZIENDA.test(String(azienda || ''))) throw new Error('Azienda: servono 6 cifre con gli zeri iniziali, es. 000123.');
  return limita(amb, `SELECT * FROM ${t} WHERE IDCOMPANY = '${azienda}'`, intero(n, 1, 10, 3));
}

/**
 * Risultato compatto per un contesto piccolo: valori senza spazi finali (Zucchetti riempie i campi a lunghezza
 * fissa), colonne vuote in tutte le righe omesse, righe come array nell'ordine di `colonne`, taglio per numero di
 * righe e per caratteri. `troncato` dice se manca qualcosa.
 */
export function compatta(colonne, righe, { maxRighe = 500, maxCaratteri = 20000 } = {}) {
  const pulite = righe.map(r => Object.fromEntries(colonne.map(c => [c, String(r[c] ?? '').replace(/\s+$/, '')])));
  const tenute = colonne.filter(c => pulite.some(r => r[c] !== ''));
  const omesse = colonne.filter(c => !tenute.includes(c));
  const out = [];
  let caratteri = 2;
  for (const r of pulite.slice(0, maxRighe)) {
    const riga = tenute.map(c => r[c]);
    const lung = JSON.stringify(riga).length + 1;
    if (caratteri + lung > maxCaratteri) break;
    out.push(riga);
    caratteri += lung;
  }
  return {
    colonne: tenute,
    righe: out,
    totale_righe: righe.length,
    troncato: out.length < righe.length,
    ...(omesse.length ? { colonne_vuote_omesse: omesse } : {}),
  };
}
