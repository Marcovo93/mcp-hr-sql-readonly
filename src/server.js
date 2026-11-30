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

dotenv.config({ path: percorsoEnv(), quiet: true });
if (!fs.existsSync(percorsoEnv())) console.error(`[mcp-zucchetti] ${aiutoEnv()}`);

const MAX_RIGHE = Number(process.env.MCP_ZUCCHETTI_MAX_RIGHE) || 500;

const testo = obj => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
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
      const limite = max_righe || MAX_RIGHE;
      return testo({
        ambiente: amb.nome,
        colonne,
        righe: righe.slice(0, limite),
        totale_righe: righe.length,
        troncato: righe.length > limite,
      });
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
