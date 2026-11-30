// Esecuzione di una query sul servlet SQL di Zucchetti (cost_bexecrunsql / cost_jrunsql) via fetch.
// Se la sessione manca o è scaduta, un login e un solo nuovo tentativo.
import { controllaTabelle } from './ambienti.js';
import { verificaSoloLettura } from './guard.js';
import { cookieHeader, leggiMcid, salvaMcid, dimenticaMcid, login } from './sessione.js';

export class SessioneScadutaError extends Error {}

export function paginaLogin(html) {
  return /name=["']?m_cUserName["']?/i.test(html);
}

export function frameBuster(html) {
  return /window\.open\(\s*["']\.\.\/index\.htm["']/i.test(html);
}

const ENTITA = { '&#39;': "'", '&apos;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&amp;': '&' };
const decodifica = s => s.replace(/&(#39|apos|quot|lt|gt|nbsp|amp);/g, e => ENTITA[e]);

/** Suggerimento per gli errori più comuni di chi non conosce lo schema (nomi inventati, codici senza apici). */
function suggerimento(msg) {
  if (/Invalid object name/i.test(msg)) {
    return ' SUGGERIMENTO: la tabella non esiste, non inventare i nomi. Usa lo strumento "cerca_tabelle" con una '
      + "parola del nome (oppure SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME LIKE '%parola%').";
  }
  if (/Invalid column name/i.test(msg)) {
    return ' SUGGERIMENTO: la colonna non esiste. Leggi le colonne con lo strumento "descrivi_tabella" '
      + "(oppure SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'nome_tabella').";
  }
  if (/Conversion failed|converting the varchar/i.test(msg)) {
    return " SUGGERIMENTO: i codici (IDCOMPANY, IDEMPLOY...) sono testo: scrivili tra apici con tutti gli zeri, es. IDCOMPANY = '000123'.";
  }
  return '';
}

/** Classifica la risposta di cost_jrunsql: 'vuota' | 'scaduta' | 'errore' | 'righe'. Pura. */
export function classifica(html) {
  if (html.includes('None rows are selected')) return { tipo: 'vuota' };
  if (paginaLogin(html) || frameBuster(html)) return { tipo: 'scaduta' };
  const righe = html.includes('<TR>');
  if (html.includes('DBException') || (html.includes('Exception') && !righe)) {
    const msg = decodifica(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 4000);
    return { tipo: 'errore', messaggio: msg + suggerimento(msg) };
  }
  // una SELECT senza righe né errore non ha motivo legittimo: la si tratta come sessione scaduta
  if (!righe) return { tipo: 'scaduta' };
  return { tipo: 'righe' };
}

/** Tabella HTML di cost_jrunsql (formato fisso: <TR>/<TD>, prima riga = nomi colonna). Pura. */
export function leggiTabella(html) {
  const pulisci = s => {
    const t = s.replace(/<[^>]+>/g, '').trim();
    return t === '&nbsp;' ? '' : t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  };
  const colonne = [];
  const righe = [];
  for (const tr of html.matchAll(/<TR>([\s\S]*?)<\/TR>/gi)) {
    const celle = [...tr[1].matchAll(/<TD[^>]*>([\s\S]*?)<\/TD>/gi)].map(c => pulisci(c[1]));
    if (!celle.length) continue;
    if (!colonne.length) { colonne.push(...celle); continue; }
    righe.push(Object.fromEntries(colonne.map((c, i) => [c, celle[i] ?? ''])));
  }
  return { colonne, righe };
}

async function mcid(amb, cookie) {
  const inCache = leggiMcid(amb);
  if (inCache) return inCache;
  const html = await (await fetch(`${amb.url_hr}servlet/cost_bexecrunsql?m_cWindowName=main`, { headers: { cookie } })).text();
  if (paginaLogin(html) || frameBuster(html)) throw new SessioneScadutaError('sessione scaduta');
  const m = /this\.RunLinker\.m_cID\s*=\s*'([a-f0-9]+)'/i.exec(html);
  if (!m) throw new SessioneScadutaError('m_cID non trovato nella pagina SQL');
  salvaMcid(amb, m[1]);
  return m[1];
}

async function tentativo(amb, sql) {
  const cookie = cookieHeader(amb);
  if (!cookie) throw new SessioneScadutaError('nessuna sessione su disco');
  const id = await mcid(amb, cookie);
  const body = new URLSearchParams({
    MMSQL: sql, MServerName: '', m_cAction: 'start',
    m_cParameterSequence: 'MMSQL,MServerName', m_cMode: 'hyperlink', m_cID: id,
  }).toString();
  const html = await (await fetch(`${amb.url_hr}servlet/cost_jrunsql`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
    body,
  })).text();
  const esito = classifica(html);
  if (esito.tipo === 'scaduta') { dimenticaMcid(amb); throw new SessioneScadutaError('sessione scaduta a metà query'); }
  if (esito.tipo === 'errore') throw new Error(`Errore SQL: ${esito.messaggio}`);
  if (esito.tipo === 'vuota') return { colonne: [], righe: [] };
  return leggiTabella(html);
}

/** Esegue una SELECT. Il controllo di sola lettura si ripete qui per ogni SQL (query libere, query template, cerca_tabelle,
 *  descrivi_tabella): nessuna strada arriva al servlet senza passarlo (revisione 30/11/2026). */
export async function eseguiSelect(amb, sql) {
  sql = verificaSoloLettura(sql);
  controllaTabelle(sql, amb);
  try {
    return await tentativo(amb, sql);
  } catch (err) {
    if (!(err instanceof SessioneScadutaError)) throw err;
  }
  await loginUnico(amb);
  return tentativo(amb, sql);
}

// Due query in parallelo con la sessione scaduta fanno un solo login.
const loginInCorso = new Map();
function loginUnico(amb) {
  if (!loginInCorso.has(amb.nome)) {
    loginInCorso.set(amb.nome, login(amb).finally(() => loginInCorso.delete(amb.nome)));
  }
  return loginInCorso.get(amb.nome);
}

/** true/false senza eseguire query: la pagina SQL risponde con la sessione salvata? */
export async function sessioneValida(amb) {
  const cookie = cookieHeader(amb);
  if (!cookie) return { valida: false, motivo: 'nessuna sessione su disco' };
  try {
    dimenticaMcid(amb);
    await mcid(amb, cookie);
    return { valida: true };
  } catch (err) {
    return { valida: false, motivo: err.message };
  }
}
