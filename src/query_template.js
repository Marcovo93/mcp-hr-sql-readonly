// Query template: strumenti già pronti, definiti dall'utente in un file FUORI dal progetto (default ~/.mcp_hr_sql_readonly/query_template.json).
// Ogni query template è una SELECT con dei segnaposto {parametro}: il modello sceglie lo strumento e mette solo i valori,
// che qui vengono controllati per tipo e scritti tra apici. Il motore è generico; le query (cioè la conoscenza
// di quale tabella risponde a quale domanda) stanno nel file dell'utente.
import fs from 'node:fs';
import path from 'node:path';
import { cartellaUtente } from './ambienti.js';
import { verificaSoloLettura } from './guard.js';

const RISERVATI = new Set(['elenco_ambienti', 'query', 'stato_sessione', 'cerca_tabelle', 'descrivi_tabella']);
const NOME = /^[a-z][a-z0-9_]{2,40}$/;
const SEGNAPOSTO = /\{([a-z][a-z0-9_]*)(?::(inizio))?\}/g;

const errore = (msg) => { throw new Error(msg); };

/** Tipi dei parametri: descrizione per il modello e normalizzazione (che rifiuta ciò che non torna). */
export const TIPI = {
  azienda: {
    descrizione: 'Codice azienda (IDCOMPANY): esattamente 6 cifre, con gli zeri iniziali, es. 000123',
    normalizza: v => (/^\d{6}$/.test(v) ? v : errore(`azienda "${v}": servono esattamente 6 cifre (es. 000123), non la correggo da solo.`)),
  },
  dipendente: {
    descrizione: 'Matricola del dipendente (IDEMPLOY): fino a 7 cifre, es. 3 o 0000003',
    normalizza: v => (/^\d{1,7}$/.test(v) ? v.padStart(7, '0') : errore(`dipendente "${v}": servono da 1 a 7 cifre.`)),
  },
  data: {
    descrizione: 'Data nel formato AAAA-MM-GG, es. 2026-11-30',
    normalizza: v => (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : errore(`data "${v}": formato AAAA-MM-GG.`)),
  },
  mese: {
    descrizione: 'Mese nel formato AAAA-MM, es. 2026-11',
    normalizza: v => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : errore(`mese "${v}": formato AAAA-MM.`)),
  },
  codice: {
    descrizione: 'Codice: lettere, cifre, _ . - (massimo 20 caratteri)',
    normalizza: v => (/^[A-Za-z0-9_.-]{1,20}$/.test(v) ? v.toUpperCase() : errore(`codice "${v}": solo lettere, cifre, _ . - (massimo 20).`)),
  },
  login: {
    descrizione: 'Nome di login di un utente, esattamente com\'è scritto (es. MARIO.ROSSI o mario_rossi)',
    normalizza: v => (/^[A-Za-z0-9_.@-]{1,60}$/.test(v) ? v : errore(`login "${v}": solo lettere, cifre e _ . @ - (massimo 60), senza spazi.`)),
  },
  testo: {
    descrizione: 'Testo breve (es. un cognome): lettere, cifre, spazi, apostrofo, punto, trattino',
    normalizza: v => (/^[\p{L}0-9 '.-]{1,40}$/u.test(v) ? v.toUpperCase() : errore(`testo "${v}": massimo 40 caratteri tra lettere, cifre, spazi, ' . -`)),
  },
};

/** Vero se un segnaposto {x} sta dentro una stringa tra apici (letta davvero, con '' come apice interno). */
export function segnapostoTraApici(sql) {
  let dentro = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "'") {
      if (dentro && sql[i + 1] === "'") { i++; continue; }
      dentro = !dentro;
    } else if (dentro && sql[i] === '{' && /[a-z]/i.test(sql[i + 1] || '')) return true;
  }
  return false;
}

const letterale = s => `'${s.replace(/'/g, "''")}'`;

export function percorsoTemplate() {
  return process.env.MCP_HR_SQL_TEMPLATE || path.join(cartellaUtente(), 'query_template.json');
}

/** Controlla i query template al caricamento: un file sbagliato si scopre subito, non alla prima domanda del modello. */
export function validaTemplate(lista) {
  if (!Array.isArray(lista)) errore('Il file dei query template deve contenere una lista (o { "template": [...] }).');
  const visti = new Set();
  return lista.map((r, i) => {
    const dove = `query template ${i + 1}${r && r.nome ? ` "${r.nome}"` : ''}`;
    if (!r || !NOME.test(r.nome || '')) errore(`${dove}: nome mancante o non valido (minuscole, cifre e _).`);
    if (RISERVATI.has(r.nome)) errore(`${dove}: nome riservato a uno strumento del server.`);
    if (visti.has(r.nome)) errore(`${dove}: nome doppio.`);
    visti.add(r.nome);
    if (!r.descrizione) errore(`${dove}: manca la descrizione (è ciò che il modello legge per scegliere lo strumento).`);
    // un parametro è "tipo" oppure { "tipo": ..., "zeri": n } (un valore di sole cifre più corto viene completato a n con zeri)
    const parametri = {};
    for (const [p, def] of Object.entries(r.parametri || {})) {
      const d = typeof def === 'string' ? { tipo: def } : { ...def };
      if (!TIPI[d.tipo]) errore(`${dove}: parametro "${p}" con tipo sconosciuto "${d.tipo}" (tipi: ${Object.keys(TIPI).join(', ')}).`);
      if (d.zeri !== undefined && !(Number.isInteger(d.zeri) && d.zeri > 0 && d.zeri <= 20)) errore(`${dove}: "zeri" di "${p}" deve essere un intero da 1 a 20.`);
      parametri[p] = d;
    }
    const sql = String(r.sql || '');
    if (segnapostoTraApici(sql)) errore(`${dove}: un segnaposto è tra apici; gli apici li mette il server, scrivi {parametro} e basta.`);
    const usati = new Set([...sql.matchAll(SEGNAPOSTO)].map(m => m[1]));
    for (const u of usati) if (!parametri[u]) errore(`${dove}: il segnaposto {${u}} non è tra i parametri.`);
    for (const p of Object.keys(parametri)) if (!usati.has(p)) errore(`${dove}: il parametro "${p}" non è usato nella SQL.`);
    // la SELECT con valori di prova deve passare lo stesso controllo di sola lettura delle query libere
    verificaSoloLettura(sql.replace(SEGNAPOSTO, "'X'"));
    return { nome: r.nome, descrizione: r.descrizione, parametri, sql };
  });
}

export function leggiTemplate(file = percorsoTemplate()) {
  if (!fs.existsSync(file)) return [];
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  return validaTemplate(Array.isArray(d) ? d : d.template);
}

/** SQL finale: ogni valore normalizzato per tipo e scritto tra apici; `:inizio` aggiunge % per la ricerca per iniziale. */
export function componiSql(template, valori = {}) {
  const pronti = {};
  for (const [p, { tipo, zeri }] of Object.entries(template.parametri)) {
    const v = valori[p];
    if (v === undefined || v === null || String(v).trim() === '') errore(`Manca il parametro "${p}" (${TIPI[tipo].descrizione}).`);
    if (typeof v === 'number' && !Number.isInteger(v)) errore(`Parametro "${p}": ${v} non è un ${tipo}; scrivilo come testo tra virgolette, es. "05".`);
    let s = String(v).trim();
    if (zeri && /^\d+$/.test(s) && s.length < zeri) s = s.padStart(zeri, '0');
    pronti[p] = TIPI[tipo].normalizza(s);
  }
  return template.sql.replace(SEGNAPOSTO, (_, p, mod) => letterale(mod === 'inizio' ? `${pronti[p]}%` : pronti[p]));
}
