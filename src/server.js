#!/usr/bin/env node
// Server MCP «mcp-zucchetti»: interroga via SQL, in SOLA LETTURA, gli ambienti Zucchetti Infinity HR.
// stdout è riservato al protocollo MCP: ogni messaggio diagnostico va su stderr.
import fs from 'node:fs';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { leggiRegistro, ambiente, percorsoEnv, aiutoEnv } from './ambienti.js';
import { verificaSoloLettura } from './guard.js';
import { eseguiSelect, sessioneValida } from './sql.js';
import { sqlCercaTabelle, sqlDescriviTabella, sqlEsempi, compatta, nomeTabella } from './schema.js';

dotenv.config({ path: percorsoEnv(), quiet: true });
if (!fs.existsSync(percorsoEnv())) console.error(`[mcp-zucchetti] ${aiutoEnv()}`);

const MAX_RIGHE = Number(process.env.MCP_ZUCCHETTI_MAX_RIGHE) || 500;
// Tetto ai caratteri delle righe restituite: un modello locale ha un contesto piccolo.
const MAX_CARATTERI = Number(process.env.MCP_ZUCCHETTI_MAX_CARATTERI) || 20000;

// JSON senza rientri: a parità di contenuto costa molti meno token.
const testo = obj => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] });
const errore = err => ({ content: [{ type: 'text', text: `Errore: ${err.message}` }], isError: true });

const server = new McpServer({ name: 'mcp-zucchetti', version: '0.1.0' });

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
      return testo({ ambiente: amb.nome, ...compatta(colonne, righe, { maxRighe: max_righe || MAX_RIGHE, maxCaratteri: MAX_CARATTERI }) });
    } catch (err) { return errore(err); }
  },
);

server.registerTool(
  'cerca_tabelle',
  {
    title: 'Cerca tabelle per nome',
    description: 'Trova le tabelle il cui nome contiene tutte le parole date (es. "employee", "hatg count"). '
      + 'Usalo PRIMA di scrivere una query, invece di indovinare i nomi.',
    inputSchema: {
      ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default)'),
      parole: z.string().describe('Da 1 a 5 parole separate da spazi: lettere, cifre e _'),
      max: z.number().int().positive().max(200).optional().describe('Tabelle restituite al massimo (default 50)'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ ambiente: nome, parole, max }) => {
    try {
      const amb = ambiente(nome);
      const { righe } = await eseguiSelect(amb, sqlCercaTabelle(amb, parole, max));
      const tabelle = righe.map(r => Object.values(r)[0]);
      return testo({ ambiente: amb.nome, tabelle, ...(tabelle.length ? {} : { nota: 'Nessuna tabella: prova una parola più corta.' }) });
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
      return testo(out);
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

await server.connect(new StdioServerTransport());
console.error('[mcp-zucchetti] pronto (sola lettura)');
