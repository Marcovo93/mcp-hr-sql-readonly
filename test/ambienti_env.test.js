// Messaggi sulle credenziali: devono dire quale .env si cerca e, se manca, come crearlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { percorsoEnv, aiutoEnv, credenziali } from '../src/ambienti.js';

const cartella = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpz-'));

test('percorso del .env: cartella utente, oppure MCP_ZUCCHETTI_ENV_FILE', () => {
  process.env.MCP_ZUCCHETTI_HOME = cartella;
  delete process.env.MCP_ZUCCHETTI_ENV_FILE;
  assert.equal(percorsoEnv(), path.join(cartella, '.env'));
  process.env.MCP_ZUCCHETTI_ENV_FILE = path.join(cartella, 'altro.env');
  assert.equal(percorsoEnv(), path.join(cartella, 'altro.env'));
  delete process.env.MCP_ZUCCHETTI_ENV_FILE;
});

test('.env assente: il messaggio dice il percorso e il comando per crearlo', () => {
  process.env.MCP_ZUCCHETTI_HOME = cartella;
  delete process.env.ZUCCHETTI_USER_PROVA; delete process.env.ZUCCHETTI_USER;
  assert.match(aiutoEnv(), /non esiste/);
  assert.match(aiutoEnv(), /cp \.env\.example/);
  assert.throws(() => credenziali('prova'), e => e.message.includes(path.join(cartella, '.env')) && /non esiste/.test(e.message));
});

test('.env presente ma vuoto: il messaggio dice quale file è stato letto', () => {
  process.env.MCP_ZUCCHETTI_HOME = cartella;
  fs.writeFileSync(path.join(cartella, '.env'), '');
  assert.match(aiutoEnv(), /File letto/);
  fs.rmSync(path.join(cartella, '.env'));
});
