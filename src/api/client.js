// Client delle Zucchetti HR API: token OAuth2 client credentials, poi SOLO GET.
import { aiutoEnv } from '../ambienti.js';
const tokens = new Map(); // nome ambiente -> { token, scade }

export function dimenticaToken() { tokens.clear(); }

export function baseApi(amb) {
  const b = amb.url_api || `${amb.url_hr}api`;
  return b.replace(/\/+$/, '');
}

export function credenzialiApi(nome) {
  const k = nome.toUpperCase();
  const id = process.env[`ZUCCHETTI_API_ID_${k}`] || '';
  const secret = process.env[`ZUCCHETTI_API_SECRET_${k}`] || '';
  if (!id || !secret) {
    throw new Error(`Credenziali API mancanti per "${nome}": ZUCCHETTI_API_ID_${k} / ZUCCHETTI_API_SECRET_${k} nel .env `
      + `(utenza di servizio con secret generato in "HR Autenticazione - Zucchetti HR API"). ${aiutoEnv()}`);
  }
  return { id, secret };
}

async function richiediToken(amb, cred, f) {
  const res = await f(`${baseApi(amb)}/auth/token?grant_type=client_credentials`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${cred.id}:${cred.secret}`).toString('base64')}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Token non ottenuto: HTTP ${res.status}. Verificare utenza di servizio, secret e modulo HR API in licenza.`);
  const d = await res.json();
  if (!d.access_token) throw new Error('Token non ottenuto: risposta senza access_token.');
  const t = { token: d.access_token, scade: Date.now() + ((Number(d.expires_in) || 3600) - 60) * 1000 };
  tokens.set(amb.nome, t);
  return t.token;
}

async function token(amb, cred, f, nuovo = false) {
  const t = tokens.get(amb.nome);
  if (!nuovo && t && Date.now() < t.scade) return t.token;
  return richiediToken(amb, cred, f);
}

/** GET su un path già validato dal catalogo. Il metodo è fisso: GET. */
export async function apiGet(amb, cred, path, query = {}, f = fetch) {
  const url = new URL(baseApi(amb) + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  for (const nuovo of [false, true]) {
    const res = await f(url.toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${await token(amb, cred, f, nuovo)}`, Accept: 'application/json' },
    });
    if (res.status === 401 && !nuovo) continue;
    if (!res.ok) throw new Error(`HTTP ${res.status} su ${path}: ${(await res.text()).slice(0, 300)}`);
    return res.json();
  }
  throw new Error(`HTTP 401 su ${path} anche con token nuovo.`);
}
