// Sessione web Zucchetti per ambiente: cookie salvati su disco FUORI dal repo
// (<cartella utente>/sessioni, default ~/.mcp_hr_sql_readonly/sessioni), un file per ambiente, permessi 600.
// Il login passa dal browser (Playwright, headless) perché la pagina abilita i campi via JavaScript;
// le query invece viaggiano con fetch e i cookie salvati.
import fs from 'node:fs';
import path from 'node:path';
import { credenziali, cartellaUtente } from './ambienti.js';

export function cartellaSessioni() {
  return path.join(cartellaUtente(), 'sessioni');
}

function fileSessione(amb) {
  return path.join(cartellaSessioni(), `${amb.nome}.json`);
}

function fileMcid(amb) {
  return path.join(cartellaSessioni(), `${amb.nome}.mcid.json`);
}

function scriviPrivato(file, dati) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, dati, { mode: 0o600 });
}

/** Header Cookie per l'host dell'ambiente, o null se la sessione su disco non c'è. */
export function cookieHeader(amb) {
  let stato;
  try {
    stato = JSON.parse(fs.readFileSync(fileSessione(amb), 'utf8'));
  } catch {
    return null;
  }
  const host = new URL(amb.url_hr).hostname;
  const cookies = (stato.cookies || []).filter(c => c.domain === host || c.domain === `.${host}`);
  return cookies.length ? cookies.map(c => `${c.name}=${c.value}`).join('; ') : null;
}

export function dataSessione(amb) {
  try { return fs.statSync(fileSessione(amb)).mtimeMs; } catch { return null; }
}

export function leggiMcid(amb) {
  try {
    const c = JSON.parse(fs.readFileSync(fileMcid(amb), 'utf8'));
    return c.sessione === dataSessione(amb) ? c.mcid : null;
  } catch {
    return null;
  }
}

export function salvaMcid(amb, mcid) {
  try { scriviPrivato(fileMcid(amb), JSON.stringify({ mcid, sessione: dataSessione(amb) })); } catch { /* cache facoltativa */ }
}

export function dimenticaMcid(amb) {
  try { fs.unlinkSync(fileMcid(amb)); } catch { /* già assente */ }
}

async function riempi(page, nome, valore) {
  const campo = page.locator(`[name="${nome}"]`);
  try {
    await campo.fill(valore, { timeout: 5000 });
  } catch {
    // il campo parte disabilitato: lo abilita la pagina via JS, a volte in ritardo
    await page.evaluate(([n, v]) => {
      const el = document.querySelector(`[name="${n}"]`);
      el.disabled = false;
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, [nome, valore]);
  }
}

/** Login nel browser headless e salvataggio dei cookie per l'ambiente. */
export async function login(amb) {
  const { utente, password, ditta } = credenziali(amb.nome);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${amb.url_hr}jsp/login.jsp`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(3000);
    if (/login/i.test(page.url())) {
      await riempi(page, 'm_cUserName', utente);
      await riempi(page, 'm_cPassword', password);
      if (ditta && await page.locator('[name="m_cCodDitta"]').count()) {
        await page.locator('[name="m_cCodDitta"]').fill(ditta);
      }
      if (await page.locator('.swal2-container').count()) await page.keyboard.press('Escape');
      await page.locator('[type="submit"]').first().click();
      await page.waitForURL(u => !/login/i.test(String(u)), { timeout: 30_000 }).catch(() => {});
      if (/login/i.test(page.url())) throw new Error(`Login fallito su ${amb.nome}: controlla utente e password nel .env.`);
    }
    scriviPrivato(fileSessione(amb), JSON.stringify(await page.context().storageState()));
    dimenticaMcid(amb);
  } finally {
    await browser.close();
  }
}
