// Registro degli ambienti (tenant) Zucchetti: un file JSON dell'utente, FUORI dal progetto,
// così nel repository non finisce mai un ambiente o un cliente reale.
// Percorso: MCP_ZUCCHETTI_CONFIG, altrimenti <cartella utente>/ambienti.json (default ~/.mcp_zucchetti).
// Credenziali NON nel registro: nel .env della stessa cartella come ZUCCHETTI_USER_<NOME> / ZUCCHETTI_PASS_<NOME>
// (e ZUCCHETTI_DITTA_<NOME> per il codice ditta del login), <NOME> = nome ambiente in maiuscolo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Cartella dei dati dell'utente: registro, .env e sessioni. */
export function cartellaUtente() {
  return process.env.MCP_ZUCCHETTI_HOME || path.join(os.homedir(), '.mcp_zucchetti');
}

/** File .env delle credenziali: MCP_ZUCCHETTI_ENV_FILE, altrimenti <cartella utente>/.env. */
export function percorsoEnv() {
  return process.env.MCP_ZUCCHETTI_ENV_FILE || path.join(cartellaUtente(), '.env');
}

/** Da aggiungere agli errori di credenziali: quale file si cerca e, se manca, come crearlo. */
export function aiutoEnv() {
  const f = percorsoEnv();
  return fs.existsSync(f)
    ? `File letto: ${f}.`
    : `Il file ${f} non esiste: copialo da .env.example (cp .env.example ${f} && chmod 600 ${f}), compilalo e riavvia il server.`;
}

export function percorsoRegistro() {
  return process.env.MCP_ZUCCHETTI_CONFIG || path.join(cartellaUtente(), 'ambienti.json');
}

export function leggiRegistro(file = percorsoRegistro()) {
  let testo;
  try {
    testo = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Error(`Registro ambienti non trovato: ${file}. Copialo da config/ambienti.example.json e compilalo.`);
  }
  const r = JSON.parse(testo);
  if (!r.ambienti || typeof r.ambienti !== 'object') throw new Error(`Registro ${file}: manca la chiave "ambienti".`);
  return r;
}

/** Ambiente per nome (vuoto = default del registro). Un nome non registrato ferma la richiesta. */
export function ambiente(nome, registro = leggiRegistro()) {
  const n = nome || registro.default;
  if (!n || !Object.prototype.hasOwnProperty.call(registro.ambienti, n)) {
    throw new Error(`Ambiente "${n}" non registrato (registrati: ${Object.keys(registro.ambienti).join(', ')}).`);
  }
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(n)) {
    throw new Error(`Ambiente "${n}": nome non valido (solo lettere, cifre, _ e -; diventa un nome di file e di variabile).`);
  }
  const a = registro.ambienti[n];
  if (!a.url_hr) throw new Error(`Ambiente "${n}": manca url_hr nel registro.`);
  for (const campo of ['url_hr', 'url_api']) {
    if (a[campo] && !/^https:\/\//i.test(a[campo])) {
      throw new Error(`Ambiente "${n}": ${campo} deve iniziare con https:// (credenziali e sessione non viaggiano in chiaro).`);
    }
  }
  const urlHr = a.url_hr.endsWith('/') ? a.url_hr : `${a.url_hr}/`;
  return { nome: n, ...a, url_hr: urlHr, cpazi: a.cpazi || '001' };
}

export function credenziali(nome) {
  const k = nome.toUpperCase();
  const utente = process.env[`ZUCCHETTI_USER_${k}`] || process.env.ZUCCHETTI_USER || '';
  const password = process.env[`ZUCCHETTI_PASS_${k}`] || process.env.ZUCCHETTI_PASS || '';
  const ditta = process.env[`ZUCCHETTI_DITTA_${k}`] || '';
  if (!utente || !password) {
    throw new Error(`Credenziali mancanti per "${nome}": ZUCCHETTI_USER_${k} / ZUCCHETTI_PASS_${k} nel .env. ${aiutoEnv()}`);
  }
  return { utente, password, ditta };
}

/** Ambiente dati diverso da 001 (es. 002): la query deve nominare le tabelle con il suo codice, in chiaro.
 *  Un nome con un altro codice fuori dagli apici viene rifiutato prima di partire (non si traduce). */
export function controllaTabelle(sql, amb) {
  if (amb.cpazi === '001') return sql;
  const altri = new Set();
  String(sql).split(/('(?:[^']|'')*')/).forEach((pezzo, i) => {
    if (i % 2 === 1) return;
    for (const m of pezzo.matchAll(/\b[a-z][a-z0-9]*_(\d{3})[a-z][a-z0-9_]*\b/gi)) if (m[1] !== amb.cpazi) altri.add(m[0]);
  });
  if (altri.size) {
    throw new Error(`Ambiente ${amb.nome} (dati ${amb.cpazi}): la query nomina tabelle di un altro ambiente `
      + `(${[...altri].join(', ')}). Scrivi i nomi con _${amb.cpazi}.`);
  }
  return sql;
}
