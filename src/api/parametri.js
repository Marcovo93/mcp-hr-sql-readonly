import { CATALOGO } from './catalogo.js';

export class RichiestaNonValidaError extends Error {}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Controlla la richiesta contro il catalogo (allow list). Restituisce { path, query } con valori stringa. */
export function validaRichiesta(nome, parametri = {}) {
  const e = Object.prototype.hasOwnProperty.call(CATALOGO, nome) ? CATALOGO[nome] : null;
  if (!e) throw new RichiestaNonValidaError(`Endpoint "${nome}" non ammesso (ammessi: ${Object.keys(CATALOGO).join(', ')}).`);
  const query = {};
  for (const [k, v] of Object.entries(parametri)) {
    const def = Object.prototype.hasOwnProperty.call(e.parametri, k) ? e.parametri[k] : null;
    if (!def) throw new RichiestaNonValidaError(`${nome}: parametro "${k}" non previsto (previsti: ${Object.keys(e.parametri).join(', ')}).`);
    if (v === undefined || v === null || v === '') continue;
    if (!['string', 'number', 'boolean'].includes(typeof v)) throw new RichiestaNonValidaError(`${nome}: "${k}" deve essere un valore semplice.`);
    const s = String(v);
    if (def.valori && !def.valori.includes(s)) throw new RichiestaNonValidaError(`${nome}: "${k}" ammette solo ${def.valori.join(', ')}.`);
    if (def.descrizione.startsWith('data') && !DATA.test(s)) throw new RichiestaNonValidaError(`${nome}: "${k}" va scritto AAAA-MM-GG.`);
    if (def.descrizione === 'numero' && !/^\d+$/.test(s)) throw new RichiestaNonValidaError(`${nome}: "${k}" deve essere un intero.`);
    query[k] = s;
  }
  for (const [k, def] of Object.entries(e.parametri)) {
    if (def.obbligatorio && !(k in query)) throw new RichiestaNonValidaError(`${nome}: manca il parametro obbligatorio "${k}".`);
  }
  return { path: e.path, query };
}
