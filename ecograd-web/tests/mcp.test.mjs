/**
 * O /mcp do Worker, sem rede: um cliente MCP de verdade fala com `atenderMcp`, e
 * o índice é um dublê. O contrato com o índice real é de `sabemos-mcp/test.mjs`.
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const saida = `${raiz}node_modules/.cache/mcp-worker.mjs`;
await build({ entryPoints: [`${raiz}worker/mcp.ts`], outfile: saida, bundle: true, format: 'esm', platform: 'node', packages: 'external', logLevel: 'error' });
const { atenderMcp } = await import(`${saida}?${Date.now()}`);

const idas = [];
globalThis.fetch = async (url, opcoes) => {
  idas.push({ url: String(url), corpo: JSON.parse(opcoes.body) });
  return Response.json([{ registros: 10, trabalhos_distintos: 9 }]);
};

const URL_MCP = 'https://sabemos.teste/mcp';
const pontos = [];
let aceitar = true;
const limite = { limit: async (p) => { pontos.push(p); return { success: aceitar }; } };
const usadas = [];
const pedir = (opcoes) => atenderMcp(new Request(URL_MCP, opcoes), limite, (nome) => usadas.push(nome));
const postar = (corpo, cabecalhos = {}) => pedir({
  method: 'POST', body: corpo,
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'cf-connecting-ip': '192.0.2.7', ...cabecalhos },
});

// O caminho de um cliente: conecta, lista e chama.
const cliente = new Client({ name: 'teste', version: '1' });
await cliente.connect(new StreamableHTTPClientTransport(new URL(URL_MCP), { fetch: (url, o) => atenderMcp(new Request(url, o), limite) }));
const { tools } = await cliente.listTools();
assert.deepEqual(tools.map((t) => t.name).sort(), ['consultar_sql', 'contar_acervo', 'dicionario', 'iniciacao_cientifica_e_eventos', 'obras_do_tema', 'panorama_tematico', 'pessoa', 'resumos_das_obras', 'serie_anual']);
assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true && t.annotations.destructiveHint === false), 'ferramenta sem a marca de somente leitura');
const resposta = await cliente.callTool({ name: 'contar_acervo', arguments: {} });
assert.equal(JSON.parse(resposta.content[0].text)[0].registros, 10);
assert.match(idas[0].url, /\/rest\/v1\/rpc\/contar_acervo$/);
await cliente.close();

// Chamar ferramenta pesa mais que listar, e o limite é por IP.
const chamada = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'contar_acervo', arguments: {} } });
pontos.length = 0;
await postar(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
await postar(JSON.stringify(chamada(2)));
assert.deepEqual(pontos, [{ key: '192.0.2.7', delta: 1 }, { key: '192.0.2.7', delta: 5 }]);

// O que é recusado não chega ao banco.
idas.length = 0;
const grande = JSON.stringify({ ...chamada(3), enchimento: 'x'.repeat(70 * 1024) });
assert.equal((await postar(grande)).status, 413);
const semTamanho = new Blob([grande]).stream();
assert.equal((await pedir({ method: 'POST', body: semTamanho, duplex: 'half', headers: { 'content-type': 'application/json' } })).status, 413, 'corpo sem content-length furou o limite');
assert.equal((await postar('{')).status, 400);
assert.equal((await postar(JSON.stringify([chamada(4), chamada(5)]))).status, 400, 'lote furaria o limite por IP');
assert.equal((await pedir({ method: 'GET' })).status, 405);
assert.equal((await pedir({ method: 'DELETE' })).status, 405);
aceitar = false;
const demais = await postar(JSON.stringify(chamada(6)));
assert.equal(demais.status, 429);
assert.equal(demais.headers.get('retry-after'), '60');
assert.equal(demais.headers.get('access-control-allow-origin'), '*', 'recusa sem CORS vira erro opaco no navegador');
assert.equal(idas.length, 0);
assert.equal((await pedir({ method: 'OPTIONS' })).status, 204);

// Só chamada que chegou a uma ferramenta de verdade é contada, e só pelo nome.
aceitar = true;
usadas.length = 0;
await postar(JSON.stringify(chamada(7)));
await postar(JSON.stringify({ ...chamada(8), params: { name: 'inventada', arguments: {} } }));
assert.deepEqual(usadas, [chamada(7).params.name]);

console.log('mcp: conexão, ferramentas, somente leitura, corpo, lote e limite por IP ok');
