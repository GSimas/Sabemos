/** O painel /admin: só abre com o token do Access, não deixa texto de visitante virar HTML e falha por partes. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { atenderAdmin, lerFiltros, lerVisitas, type EnvAdmin } from '../worker/admin';
import { html, topoDoEixo } from '../worker/admin-pagina';
import { atenderUso } from '../worker/uso';

const EQUIPE = 'https://equipe.cloudflareaccess.com';
const env: EnvAdmin = {
  ACCESS_EQUIPE: EQUIPE, ACCESS_AUD: 'aud-certa', CF_CONTA: 'conta', CF_ANALYTICS_TOKEN: 'token-cf',
  INDICE_URL: 'https://banco', INDICE_CHAVE_SECRETA: 'sb_secret_teste',
  // O index.html de verdade, com a folha que o build acrescenta: se o <head> mudar de forma, o painel perde o estilo.
  ASSETS: { fetch: async () => new Response(readFileSync('index.html', 'utf8').replace('</head>', '<link rel="stylesheet" crossorigin href="/assets/index-a1_B.css"></head>')) },
};
const uso = { uso: async () => ({ primeiro: '2026-12-26', soma: { 'tela:busca': 5, 'pergunta:cortesia': 4, 'erro:cortesia': 1, 'mcp:pessoa': 3 } }) };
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
    new Request(`https://sabemos.gustavosimas.com/admin${busca}`, { ...init, headers: t ? { 'cf-access-jwt-assertion': t } : {} }), e, cota, uso, chaves);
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

test('mostra as seções, escapa o que o visitante escreveu e não deixa script rodar', async () => {
  const { token, pedir } = await preparar();
  const enviados: { url: string; init?: RequestInit }[] = [];
  const r = await comFetch((url, init) => { enviados.push({ url, init }); return fontes(url); },
    async () => pedir(await token(), env, {}, '?dias=7&voto=ruim&tela=acervo'));
  const pagina = await r.text();
  assert.match(pagina, /&lt;script&gt;alert\(1\)/);
  assert.doesNotMatch(pagina, /<img|" onclick="/);
  // Um script só, o de aparência do app, e a CSP só libera o conteúdo exato dele.
  const scripts = [...pagina.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.match(scripts[0][1], /ecograd\.aparencia\.v1/);
  assert.ok(r.headers.get('content-security-policy')?.endsWith(`script-src 'sha256-${createHash('sha256').update(scripts[0][1]).digest('base64')}'`));
  assert.match(pagina, /<link rel="stylesheet" href="\/assets\/index-a1_B\.css">/);
  assert.match(pagina, /Motor de Busca<\/th><td>5</);
  assert.match(pagina, /25% das perguntas/);
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'/);
  assert.match(r.headers.get('cache-control') ?? '', /no-store, no-transform/);
  assert.match(pagina, /Inventou trabalho, pessoa ou número/);
  assert.match(pagina, /<dd class="kpi-valor">42<\/dd>/);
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

test('o contador só aceita evento da lista, vindo do próprio site, e não repassa mais nada', async () => {
  const somados: string[] = [], chaves: string[] = [];
  let livre = true;
  const limite = { limit: async ({ key }: { key: string }) => { chaves.push(key); return { success: livre }; } };
  const enviar = async (corpo: string, cabecalhos: Record<string, string> = {}, method = 'POST') => (await atenderUso(new Request('https://sabemos.gustavosimas.com/api/uso', {
    method, headers: { 'sec-fetch-site': 'same-origin', 'content-length': String(corpo.length), 'cf-connecting-ip': '192.0.2.7', ...cabecalhos }, ...(method === 'POST' && { body: corpo }),
  }), limite, (c) => somados.push(c))).status;
  const busca = JSON.stringify({ evento: 'tela', detalhe: 'busca' });
  assert.equal(await enviar(busca), 204);
  assert.equal(await enviar(JSON.stringify({ evento: 'tela', detalhe: 'busca', termo: 'segredo' })), 204);
  assert.deepEqual(somados, ['tela:busca', 'tela:busca']);
  for (const ruim of ['{', 'null', '{"evento":"tela","detalhe":"constructor"}', '{"evento":"__proto__","detalhe":"x"}', '{"evento":"mcp","detalhe":"pessoa"}', '{"evento":["tela"],"detalhe":"busca"}'])
    assert.equal(await enviar(ruim), 400, ruim);
  assert.equal(await enviar(busca, { 'sec-fetch-site': 'cross-site', origin: 'https://outro.exemplo' }), 403);
  assert.equal(await enviar(busca, { 'content-length': '5000' }), 413);
  assert.equal(await enviar('', {}, 'GET'), 405);
  livre = false;
  assert.equal(await enviar(busca), 429);
  assert.equal(somados.length, 2);
  assert.ok(chaves.every((c) => c === 'uso:192.0.2.7'));
});
