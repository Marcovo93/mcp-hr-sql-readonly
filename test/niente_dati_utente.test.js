// Il progetto non deve contenere ambienti o clienti reali di chi lo usa.
// Il test legge il registro dell'utente (fuori dal progetto) e cerca nei file del progetto
// i nomi degli ambienti, gli URL e i parametri dell'applicazione, più le parole di
// <cartella utente>/parole_vietate.txt (una per riga: codici azienda, nomi di clienti...).
// <cartella utente>/eccezioni_ammesse.txt (una per riga) elenca i testi esatti che si possono pubblicare anche se
// contengono una parola vietata (es. la mail dei contatti): vengono tolti dal testo prima del controllo, quindi la
// parola resta vietata in ogni altro punto.
// Senza registro né elenco non c'è niente da confrontare: il test viene saltato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaUtente, percorsoRegistro } from '../src/ambienti.js';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ESCLUSE = new Set(['node_modules', '.git']);

function fileDelProgetto(dir = RADICE) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (ESCLUSE.has(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? fileDelProgetto(p) : [p];
  });
}

function paroleDaCercare() {
  const parole = new Set();
  try {
    const r = JSON.parse(fs.readFileSync(percorsoRegistro(), 'utf8'));
    for (const [nome, a] of Object.entries(r.ambienti || {})) {
      if (nome.length >= 4) parole.add(nome);
      if (a.url_hr) {
        const app = new URL(a.url_hr).pathname.split('/').filter(Boolean)[0];
        if (app && !app.includes('<')) parole.add(app);
      }
    }
  } catch { /* nessun registro dell'utente */ }
  try {
    for (const riga of fs.readFileSync(path.join(cartellaUtente(), 'parole_vietate.txt'), 'utf8').split('\n')) {
      if (riga.trim() && !riga.startsWith('#')) parole.add(riga.trim());
    }
  } catch { /* nessun elenco */ }
  return [...parole];
}

function eccezioniAmmesse() {
  try {
    return fs.readFileSync(path.join(cartellaUtente(), 'eccezioni_ammesse.txt'), 'utf8').split('\n')
      .map(r => r.trim()).filter(r => r && !r.startsWith('#'));
  } catch { return []; }
}

function senzaEccezioni(testo, eccezioni) {
  let t = testo;
  for (const e of eccezioni) t = t.replace(new RegExp(e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
  return t;
}

test('nessun ambiente o cliente dell\'utente nei file del progetto', t => {
  const parole = paroleDaCercare();
  if (!parole.length) { t.skip('nessun registro o elenco dell\'utente da confrontare'); return; }
  // parola intera, senza distinzione di maiuscole: «estate» non scatta dentro «storageState»
  const regole = parole.map(p => [p, new RegExp(`(^|[^\\p{L}\\p{N}])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu')]);
  const eccezioni = eccezioniAmmesse();
  const trovate = [];
  for (const file of fileDelProgetto()) {
    const testo = senzaEccezioni(fs.readFileSync(file, 'utf8'), eccezioni);
    for (const [p, re] of regole) if (re.test(testo)) trovate.push(`${path.relative(RADICE, file)}: ${p}`);
  }
  assert.deepEqual(trovate, [], `dati dell'utente nel progetto:\n${trovate.join('\n')}`);
});

test('eccezioni ammesse: tolgono solo il testo esatto', () => {
  const t = senzaEccezioni('scrivi a nome@ditta.example oppure alla ditta', ['nome@ditta.example']);
  assert.ok(!t.includes('nome@ditta.example'));
  assert.ok(/ditta/.test(t));
});
