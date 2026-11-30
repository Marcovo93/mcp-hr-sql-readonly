#!/usr/bin/env node
// Server MCP «mcp-hr-api-readonly»: legge i dati HR dalle Zucchetti HR API, in SOLA LETTURA (solo GET).
// stdout è riservato al protocollo MCP: ogni messaggio diagnostico va su stderr.
import fs from 'node:fs';
import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { leggiRegistro, ambiente, percorsoEnv, aiutoEnv } from './ambienti.js';
import { CATALOGO, VERSIONE_SPEC } from './api/catalogo.js';
import { validaRichiesta } from './api/parametri.js';
import { apiGet, credenzialiApi } from './api/client.js';

dotenv.config({ path: percorsoEnv(), quiet: true });
if (!fs.existsSync(percorsoEnv())) console.error(`[mcp-hr-api-readonly] ${aiutoEnv()}`);

const MAX_ELEMENTI = Number(process.env.MCP_HR_SQL_MAX_RIGHE) || 500;
const testo = obj => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] });
const errore = err => ({ content: [{ type: 'text', text: `Errore: ${err.message}` }], isError: true });

const server = new McpServer({ name: 'mcp-hr-api-readonly', version: '0.1.0-sperimentale' });

server.registerTool('elenco_ambienti', {
  title: 'Ambienti Zucchetti configurati',
  description: 'Elenca gli ambienti del registro locale; il nome va passato ad "api_get".',
  inputSchema: {}, annotations: { readOnlyHint: true },
}, async () => {
  try {
    const r = leggiRegistro();
    return testo({ default: r.default || null, ambienti: Object.entries(r.ambienti).map(([nome, a]) => ({ nome, descrizione: a.descrizione || '' })) });
  } catch (err) { return errore(err); }
});

server.registerTool('elenco_endpoint', {
  title: 'Endpoint API in lettura',
  description: `Elenca gli endpoint in lettura delle Zucchetti HR API (spec ${VERSIONE_SPEC}) con parametri, obbligatori e valori ammessi.`,
  inputSchema: {}, annotations: { readOnlyHint: true },
}, async () => testo({ versione: VERSIONE_SPEC, endpoint: CATALOGO }));

server.registerTool('api_get', {
  title: 'Lettura dalle Zucchetti HR API (sperimentale)',
  description: 'Chiama in GET un endpoint del catalogo (vedi "elenco_endpoint") e restituisce il JSON. '
    + 'Solo lettura: nessuna scrittura è possibile. Le date vanno scritte AAAA-MM-GG. Filtrare sempre per azienda e periodo.',
  inputSchema: {
    ambiente: z.string().optional().describe('Nome dell\'ambiente (vuoto = default del registro)'),
    endpoint: z.enum(Object.keys(CATALOGO)).describe('Nome dell\'endpoint del catalogo'),
    parametri: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('Parametri di query'),
    max_elementi: z.number().int().positive().max(5000).optional().describe(`Elementi restituiti al massimo (default ${MAX_ELEMENTI})`),
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ ambiente: nome, endpoint, parametri, max_elementi }) => {
  try {
    const { path: p, query } = validaRichiesta(endpoint, parametri || {});
    const amb = ambiente(nome);
    const dati = await apiGet(amb, credenzialiApi(amb.nome), p, query);
    const limite = max_elementi || MAX_ELEMENTI;
    if (Array.isArray(dati)) {
      return testo({ ambiente: amb.nome, endpoint, elementi: dati.slice(0, limite), totale: dati.length, troncato: dati.length > limite });
    }
    return testo({ ambiente: amb.nome, endpoint, dati });
  } catch (err) { return errore(err); }
});

await server.connect(new StdioServerTransport());
console.error('[mcp-hr-api-readonly] pronto (stdio, sola lettura, SPERIMENTALE: mai provato contro un ambiente reale)');
