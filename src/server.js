#!/usr/bin/env node
// Server MCP «mcp-hr-sql-readonly»: interroga via SQL, in SOLA LETTURA, gli ambienti Zucchetti Infinity HR.
// stdout è riservato al protocollo MCP: ogni messaggio diagnostico va su stderr.
import fs from 'node:fs';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { leggiRegistro, ambiente, percorsoEnv, aiutoEnv } from './ambienti.js';
import { verificaSoloLettura } from './guard.js';
import { eseguiSelect, sessioneValida } from './sql.js';
import { sqlCercaTabelle, sqlCercaColonne, ordinaTabelle, sqlDescriviTabella, sqlEsempi, compatta, nomeTabella } from './schema.js';
import { leggiTemplate, componiSql, percorsoTemplate, TIPI } from './query_template.js';

// I modelli piccoli ripetono spesso la stessa chiamata: lo si dice nella risposta, invece di lasciarli girare a vuoto.
const giaFatte = new Map();
function ripetizione(strumento, args, out) {
  const k = `${strumento} ${JSON.stringify(args)}`;
  const n = (giaFatte.get(k) || 0) + 1;
  giaFatte.set(k, n);
  if (giaFatte.size > 500) giaFatte.delete(giaFatte.keys().next().value);
  return n > 1
    ? { ...out, nota_ripetizione: `Chiamata identica già fatta ${n - 1} volta/e: il risultato non cambia. `
      + 'Usa i risultati qui sopra (descrivi_tabella su una tabella, poi query) oppure cambia parole.' }
    : out;
}

dotenv.config({ path: percorsoEnv(), quiet: true });
if (!fs.existsSync(percorsoEnv())) console.error(`[mcp-hr-sql-readonly] ${aiutoEnv()}`);

const MAX_RIGHE = Number(process.env.MCP_HR_SQL_MAX_RIGHE) || 500;
// Tetto ai caratteri delle righe restituite: un modello locale ha un contesto piccolo.
const MAX_CARATTERI = Number(process.env.MCP_HR_SQL_MAX_CARATTERI) || 20000;

// JSON senza rientri: a parità di contenuto costa molti meno token.
const testo = obj => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] });
const errore = err => ({ content: [{ type: 'text', text: `Errore: ${err.message}` }], isError: true });

const server = new McpServer({ name: 'mcp-hr-sql-readonly', version: '0.1.0' });

server.registerTool(
  'elenco_ambienti',
  {
    title: 'Ambienti Zucchetti configurati',
    description: 'Elenca gli ambienti (tenant) del registro locale: nome, descrizione, tipo di database, codice ambiente dati. '
      + 'Il nome va passato a "query" e "stato_sessione".',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    try {
      const r = leggiRegistro();
      return testo({
        default: r.default || null,
        ambienti: Object.entries(r.ambienti).map(([nome, a]) => ({
          nome, descrizione: a.descrizione || '', db: a.db || 'sqlserver', cpazi: a.cpazi || '001',
        })),
      });
    } catch (err) { return errore(err); }
  },
);

server.registerTool(
  'query',
  {
    title: 'Query SQL in sola lettura',
    description: 'Esegue UNA SELECT su un ambiente Zucchetti e restituisce colonne e righe in JSON. '
      + 'Rifiuta tutto ciò che non è una SELECT singola: scritture, DDL, EXEC, SELECT INTO, più statement, commenti. '
      + 'Su un ambiente dati diverso da 001 i nomi delle tabelle vanno scritti con il suo codice (es. hrdd_002employee00). '
      + 'Filtrare sempre per IDCOMPANY e limitare le righe (TOP su SQL Server, LIMIT su PostgreSQL). '
      + 'Non inventare nomi di tabella o colonna: se non li conosci, cercali prima in INFORMATION_SCHEMA.TABLES '
      + 'e INFORMATION_SCHEMA.COLUMNS. I codici (IDCOMPANY, IDEMPLOY...) sono testo: tra apici, con tutti gli zeri '
      + "(es. IDCOMPANY = '000123').",
    inputSchema: {
      ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default del registro)'),
      sql: z.string().describe('Query SQL: una sola SELECT'),
      max_righe: z.number().int().positive().max(5000).optional().describe(`Righe restituite al massimo (default ${MAX_RIGHE})`),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ ambiente: nome, sql, max_righe }) => {
    try {
      const query = verificaSoloLettura(sql);
      const amb = ambiente(nome);
      const { colonne, righe } = await eseguiSelect(amb, query);
      return testo(ripetizione('query', { nome, sql, max_righe },
        { ambiente: amb.nome, ...compatta(colonne, righe, { maxRighe: max_righe || MAX_RIGHE, maxCaratteri: MAX_CARATTERI }) }));
    } catch (err) { return errore(err); }
  },
);

server.registerTool(
  'cerca_tabelle',
  {
    title: 'Cerca tabelle per nome',
    description: 'Trova le tabelle il cui nome contiene tutte le parole date (es. "employee", "company"), e le tabelle '
      + 'che hanno una COLONNA con quelle parole nel nome (es. "orari" trova le colonne TORARI_*). I nomi sono in inglese '
      + 'o abbreviati: prova parole corte. Usalo PRIMA di scrivere una query, poi passa a descrivi_tabella: '
      + 'non ripetere la stessa ricerca.',
    inputSchema: {
      ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default)'),
      parole: z.string().describe('Da 1 a 5 parole separate da spazi: lettere, cifre e _'),
      max: z.number().int().positive().max(100).optional().describe('Tabelle restituite al massimo (default 25)'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ ambiente: nome, parole, max }) => {
    try {
      const amb = ambiente(nome);
      const limite = max || 25;
      const t = await eseguiSelect(amb, sqlCercaTabelle(amb, parole));
      const tutte = ordinaTabelle(t.righe.map(r => String(Object.values(r)[0]).trim()), amb, parole);
      const c = await eseguiSelect(amb, sqlCercaColonne(amb, parole));
      const perTabella = new Map();
      for (const r of c.righe) {
        const [tab, col] = Object.values(r).map(x => String(x).trim());
        if (!perTabella.has(tab)) perTabella.set(tab, []);
        perTabella.get(tab).push(col);
      }
      const conColonne = ordinaTabelle([...perTabella.keys()], amb, parole).slice(0, limite)
        .map(tab => `${tab}: ${perTabella.get(tab).slice(0, 5).join(', ')}`);
      const out = { ambiente: amb.nome, tabelle: tutte.slice(0, limite), totale_tabelle: tutte.length, tabelle_con_colonne: conColonne };
      if (tutte.length > limite) out.nota = `Mostrate ${limite} di ${tutte.length}: aggiungi una seconda parola per restringere.`;
      if (!tutte.length && !conColonne.length) out.nota = 'Niente: prova una parola più corta o in inglese.';
      return testo(ripetizione('cerca_tabelle', { nome, parole, max }, out));
    } catch (err) { return errore(err); }
  },
);

server.registerTool(
  'descrivi_tabella',
  {
    title: 'Colonne di una tabella',
    description: 'Restituisce le colonne di una tabella (nome, tipo, lunghezza, null ammesso). '
      + 'Con "azienda" (6 cifre, es. 000123) aggiunge alcune righe di esempio di quell\'azienda.',
    inputSchema: {
      ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default)'),
      tabella: z.string().describe('Nome esatto della tabella (vedi "cerca_tabelle")'),
      azienda: z.string().optional().describe('IDCOMPANY a 6 cifre per le righe di esempio'),
      esempi: z.number().int().min(1).max(10).optional().describe('Righe di esempio (default 3, solo con azienda)'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ ambiente: nome, tabella, azienda, esempi }) => {
    try {
      const amb = ambiente(nome);
      const t = nomeTabella(tabella);
      const { righe } = await eseguiSelect(amb, sqlDescriviTabella(amb, t));
      if (!righe.length) return testo({ ambiente: amb.nome, tabella: t, nota: 'Tabella non trovata: cercala con "cerca_tabelle".' });
      const colonne = righe.map(r => {
        const v = Object.values(r).map(x => String(x).trim());
        const lung = /^-?\d+(\.0+)?$/.test(v[2]) ? `(${parseInt(v[2], 10) === -1 ? 'max' : parseInt(v[2], 10)})` : '';
        return `${v[0]} ${v[1]}${lung}${v[3] === 'NO' ? ' obbligatoria' : ''}`;
      });
      const out = { ambiente: amb.nome, tabella: t, colonne };
      if (azienda) {
        if (!colonne.some(c => /^IDCOMPANY /i.test(c))) {
          out.nota = 'La tabella non ha IDCOMPANY: niente righe di esempio per azienda.';
        } else {
          const e = await eseguiSelect(amb, sqlEsempi(amb, t, azienda, esempi));
          out.esempi = compatta(e.colonne, e.righe, { maxRighe: 10, maxCaratteri: MAX_CARATTERI / 2 });
        }
      }
      return testo(ripetizione('descrivi_tabella', { nome, tabella, azienda, esempi }, out));
    } catch (err) { return errore(err); }
  },
);

server.registerTool(
  'stato_sessione',
  {
    title: 'Stato della sessione',
    description: 'Dice se la sessione salvata per un ambiente è ancora valida, senza eseguire query. '
      + 'Se non lo è, la prossima "query" rifà il login da sola.',
    inputSchema: { ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default)') },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ ambiente: nome }) => {
    try {
      const amb = ambiente(nome);
      return testo({ ambiente: amb.nome, ...(await sessioneValida(amb)) });
    } catch (err) { return errore(err); }
  },
);

// Query template dell'utente (~/.mcp_hr_sql_readonly/query_template.json): uno strumento per template, il modello mette solo i valori.
let templates = [];
try {
  templates = leggiTemplate();
} catch (err) {
  console.error(`[mcp-hr-sql-readonly] query template non caricati (${percorsoTemplate()}): ${err.message}`);
}
for (const r of templates) {
  const schema = { ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default)') };
  for (const [p, { tipo, zeri }] of Object.entries(r.parametri)) {
    // i codici sono testo: come numero perderebbero gli zeri iniziali ("03" -> 3)
    const base = ['codice', 'testo', 'data', 'mese', 'login'].includes(tipo) ? z.string() : z.union([z.string(), z.number()]);
    schema[p] = base.describe(`${TIPI[tipo].descrizione}${zeri ? `; ${zeri} caratteri, es. "${'1'.padStart(zeri, '0')}"` : ''}. Scrivilo come testo tra virgolette.`);
  }
  server.registerTool(r.nome, {
    title: r.nome,
    description: `${r.descrizione} (strumento pronto: preferiscilo a "query" quando risponde alla domanda).`,
    inputSchema: schema,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ ambiente: nome, ...valori }) => {
    try {
      const amb = ambiente(nome);
      const { colonne, righe } = await eseguiSelect(amb, componiSql(r, valori));
      const out = { ambiente: amb.nome, ...compatta(colonne, righe, { maxRighe: MAX_RIGHE, maxCaratteri: MAX_CARATTERI }) };
      if (!righe.length) out.nota = 'Nessuna riga: controlla i valori (azienda a 6 cifre, codici esatti).';
      return testo(ripetizione(r.nome, { nome, valori }, out));
    } catch (err) { return errore(err); }
  });
}
if (templates.length) console.error(`[mcp-hr-sql-readonly] ${templates.length} strumenti pronti da ${percorsoTemplate()}`);

await server.connect(new StdioServerTransport());
console.error('[mcp-hr-sql-readonly] pronto (sola lettura)');
