import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseApi, credenzialiApi, apiGet, dimenticaToken } from '../src/api/client.js';

const AMB = { nome: 'prova', url_hr: 'https://esempio.invalid/applicazione/' };

function finto(risposte) {
  const chiamate = [];
  const f = async (url, opz = {}) => {
    chiamate.push({ url: String(url), metodo: opz.method || 'GET', headers: opz.headers || {} });
    const r = risposte.shift();
    return { ok: r.status < 400, status: r.status, statusText: '', json: async () => r.body, text: async () => JSON.stringify(r.body ?? '') };
  };
  return { f, chiamate };
}

test('baseApi: url_api se c\'è, altrimenti url_hr + api', () => {
  assert.equal(baseApi(AMB), 'https://esempio.invalid/applicazione/api');
  assert.equal(baseApi({ ...AMB, url_api: 'https://altro.invalid/x/api/' }), 'https://altro.invalid/x/api');
});

test('credenzialiApi: variabili per ambiente, errore chiaro se mancano', () => {
  delete process.env.ZUCCHETTI_API_ID_PROVA; delete process.env.ZUCCHETTI_API_SECRET_PROVA;
  assert.throws(() => credenzialiApi('prova'), /ZUCCHETTI_API_ID_PROVA/);
  process.env.ZUCCHETTI_API_ID_PROVA = 'id'; process.env.ZUCCHETTI_API_SECRET_PROVA = 'segreto';
  assert.deepEqual(credenzialiApi('prova'), { id: 'id', secret: 'segreto' });
});

test('apiGet: token con Basic, poi GET con Bearer; token riusato', async () => {
  dimenticaToken();
  const { f, chiamate } = finto([
    { status: 200, body: { access_token: 'T1', expires_in: 3600 } },
    { status: 200, body: [{ a: 1 }] },
    { status: 200, body: [{ a: 2 }] },
  ]);
  const c = { id: 'id', secret: 'segreto' };
  assert.deepEqual(await apiGet(AMB, c, '/companies', { companyCode: '999999' }, f), [{ a: 1 }]);
  await apiGet(AMB, c, '/companies', {}, f);
  assert.equal(chiamate.length, 3);
  assert.equal(chiamate[0].metodo, 'POST');
  assert.match(chiamate[0].url, /\/api\/auth\/token\?grant_type=client_credentials$/);
  assert.equal(chiamate[0].headers.Authorization, `Basic ${Buffer.from('id:segreto').toString('base64')}`);
  assert.equal(chiamate[1].metodo, 'GET');
  assert.equal(chiamate[1].url, 'https://esempio.invalid/applicazione/api/companies?companyCode=999999');
  assert.equal(chiamate[1].headers.Authorization, 'Bearer T1');
  assert.equal(chiamate[2].metodo, 'GET');
});

test('apiGet: su 401 rinnova il token UNA volta, poi si ferma', async () => {
  dimenticaToken();
  const { f, chiamate } = finto([
    { status: 200, body: { access_token: 'T1', expires_in: 3600 } },
    { status: 401, body: {} },
    { status: 200, body: { access_token: 'T2', expires_in: 3600 } },
    { status: 401, body: {} },
  ]);
  await assert.rejects(apiGet(AMB, { id: 'i', secret: 's' }, '/users', { companyCode: '1' }, f), /401/);
  assert.equal(chiamate.length, 4);
  assert.equal(chiamate[3].headers.Authorization, 'Bearer T2');
});

test('apiGet: token rifiutato → errore con lo stato, senza il secret nel messaggio', async () => {
  dimenticaToken();
  const { f } = finto([{ status: 400, body: { error: 'invalid_request' } }]);
  await assert.rejects(apiGet(AMB, { id: 'i', secret: 'SEGRETISSIMO' }, '/users', {}, f), err => {
    assert.match(err.message, /400/);
    assert.doesNotMatch(err.message, /SEGRETISSIMO/);
    return true;
  });
});
