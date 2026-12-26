/** O painel /admin: só abre com o token do Access, não deixa texto de visitante virar HTML e falha por partes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { atenderAdmin, lerFiltros, lerVisitas, type EnvAdmin } from '../worker/admin';
import { html, topoDoEixo } from '../worker/admin-pagina';

const EQUIPE = 'https://equipe.cloudflareaccess.com';
const env: EnvAdmin = {
  ACCESS_EQUIPE: EQUIPE, ACCESS_AUD: 'aud-certa', CF_CONTA: 'conta', CF_ANALYTICS_TOKEN: 'token-cf',
  INDICE_URL: 'https://banco', INDICE_CHAVE_SECRETA: 'sb_secret_teste',
};
const cota = { resumo: async () => ({ perguntas: 42, enderecos: 9, esgotados: 2 }) };
const grupo = (date: string, visits: number, count: number, sampleInterval = 1) =>
  ({ count, sum: { visits }, avg: { sampleInterval }, dimensions: { date, refererHost: 'ufsc.br', countryName: 'BR', deviceType: 'mobile' } });
const linha = {
  id: 1, criado_em: '2026-12-24T12:00:00Z', voto: 'ruim', tela: 'acervo', problema: 'inventou', comentario: '<script>alert(1)</script>',
  modelo: 'm" onclick="x', pergunta: null, resposta: '<img src=x onerror=alert(1)>',
};

async function preparar() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const outro = await generateKeyPair('RS256');
  const chaves = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'k', alg: 'RS256' }] });
  const token = (muda: { aud?: string; iss?: string; exp?: string; alheia?: boolean } = {}) => new SignJWT({ email: 'dono@exemplo.org' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(muda.iss ?? EQUIPE).setAudience(muda.aud ?? 'aud-certa')
    .setIssuedAt().setExpirationTime(muda.exp ?? '5m').sign(muda.alheia ? outro.privateKey : privateKey);
  const pedir = (t?: string, e = env, init: RequestInit = {}, busca = '') => atenderAdmin(
    new Request(`https://sabemos.gustavosimas.com/admin${busca}`, { ...init, headers: t ? { 'cf-access-jwt-assertion': t } : {} }), e, cota, chaves);
  return { token, pedir };
}

async function comFetch<T>(f: (url: string, init?: RequestInit) => Response, rodar: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (u: unknown, i?: RequestInit) => f(String(u), i)) as typeof fetch;
  try { return await rodar(); } finally { globalThis.fetch = original; }
}
const fontes = (url: string): Response => url.startsWith('https://api.cloudflare.com')
  ? Response.json({ errors: null, data: { viewer: { accounts: [{ recentes: [grupo(new Date().toISOString().slice(0, 10), 7, 13)], antigas: [] }] } } })
  : Response.json([linha], { headers: { 'content-range': '0-0/1' } });

test('sem token válido do Access, a página não abre e nenhuma fonte é consultada', async () => {
  const { token, pedir } = await preparar();
  let consultas = 0;
  await comFetch((u) => { consultas++; return fontes(u); }, async () => {
    const recusados = [
      pedir(), pedir('lixo'), pedir(await token({ aud: 'outra' })), pedir(await token({ iss: 'https://outra.cloudflareaccess.com' })),
      pedir(await token({ exp: '-1m' })), pedir(await token({ alheia: true })),
      // Sem a etiqueta configurada, nem um token bom entra: jose ignoraria um `audience` ausente.
      pedir(await token(), { ...env, ACCESS_AUD: '' }), pedir(await token(), { ...env, ACCESS_EQUIPE: undefined }),
    ];
    for (const r of await Promise.all(recusados)) assert.equal(r.status, 403);
    assert.equal(consultas, 0);
    assert.equal((await pedir(await token(), env, { method: 'POST' })).status, 405);
    assert.equal((await pedir(await token())).status, 200);
  });
});

test('mostra as três seções, escapa o que o visitante escreveu e não deixa script rodar', async () => {
  const { token, pedir } = await preparar();
  const enviados: { url: string; init?: RequestInit }[] = [];
  const r = await comFetch((url, init) => { enviados.push({ url, init }); return fontes(url); },
    async () => pedir(await token(), env, {}, '?dias=7&voto=ruim&tela=acervo'));
  const pagina = await r.text();
  assert.match(pagina, /&lt;script&gt;alert\(1\)/);
  assert.doesNotMatch(pagina, /<script|<img|" onclick="/);
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'/);
  assert.match(r.headers.get('cache-control') ?? '', /no-store, no-transform/);
  assert.match(pagina, /Inventou trabalho, pessoa ou número/);
  assert.match(pagina, /<dd>42<\/dd>/);
  assert.match(pagina, /: 7 visitas, 13 páginas vistas/);
  assert.doesNotMatch(pagina, /token-cf|sb_secret_teste/);
  const lista = enviados.find((e) => e.url.includes('voto=eq.ruim'));
  assert.ok(lista?.url.includes('tela=eq.acervo'));
  assert.equal(new Headers(lista?.init?.headers).get('apikey'), 'sb_secret_teste');
  assert.equal(new Headers(lista?.init?.headers).get('authorization'), null);
});

test('uma fonte fora do ar ou sem segredo não derruba as outras', async () => {
  const { token, pedir } = await preparar();
  const erro = console.error; console.error = () => {};
  try {
    const pagina = await comFetch((u) => u.startsWith('https://banco') ? new Response('', { status: 500 }) : fontes(u),
      async () => (await pedir(await token(), { ...env, CF_ANALYTICS_TOKEN: undefined })).text());
    assert.match(pagina, /Falta configurar no Worker: CF_ANALYTICS_TOKEN/);
    assert.match(pagina, /O Supabase respondeu HTTP 500/);
    assert.match(pagina, /Perguntas respondidas/);
  } finally { console.error = erro; }
});

test('as visitas somam os dois trechos, preenchem dias vazios e avisam quando há amostra', async () => {
  const agora = new Date('2026-12-25T21:00:00Z');
  let consulta = '';
  const v = await comFetch((_u, init) => {
    consulta = String(init?.body);
    return Response.json({ data: { viewer: { accounts: [{ recentes: [grupo('2026-12-25', 7, 13)], antigas: [grupo('2026-12-17', 20, 60, 10)] }] } } });
  }, () => lerVisitas(env, 30, agora));
  assert.equal(v.dias.length, 30);
  assert.deepEqual([v.dias[0].data, v.dias[29].data], ['2026-11-26', '2026-12-25']);
  assert.equal(v.dias.reduce((t, d) => t + d.visitas, 0), 27);
  assert.deepEqual(v.origens, [['ufsc.br', 27]]);
  assert.equal(v.amostra, true);
  assert.match(consulta, /2026-12-19T00:00:00\.000Z/);
  await assert.rejects(comFetch(() => Response.json({ errors: [{ message: 'not authorized' }], data: null }), () => lerVisitas(env, 7, agora)), /not authorized/);
});

test('filtro desconhecido volta ao padrão, e o topo do eixo é redondo', () => {
  assert.deepEqual(lerFiltros(new URL('https://x/admin?dias=9999&voto=eq.boa&tela=constructor&pagina=-3')), { dias: 30, voto: '', tela: '', pagina: 1 });
  assert.deepEqual([0, 1, 3, 7, 11, 200, 201].map(topoDoEixo), [1, 1, 5, 10, 20, 200, 500]);
  assert.equal(html`<b title="${'"'}">${['<', html`<i>${'&'}</i>`]}</b>`.texto, '<b title="&quot;">&lt;<i>&amp;</i></b>');
});
