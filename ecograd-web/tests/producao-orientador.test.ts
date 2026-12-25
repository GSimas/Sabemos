import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buscarProducaoDoOrientador, MAXIMO_TESES, obrasAdicionais, producaoDoOrientadorValida, urlsDasTeses } from '../src/lib/producao-orientador';
import type { ObraDaTese } from '../src/lib/producao-tese';
import { shaDosLotes } from '../src/lib/idade-indice';

const config = { url: 'https://indice.exemplo', chave: 'anon' };
const files = { 'base_consolidada_ufsc.json.gz': 'pos', 'base_tcc_ufsc.json.gz': 'tcc' };
const obra: ObraDaTese = {
  id: 'ce0a6e1713e89cbb', tipo: 'artigo', titulo: 'CUSTEIO UEP', doi: null, veiculo: null, ano: 2023, glosada: false,
  declaracoes: 1, declarada_por: [{ codigo: '41001010054P2', nome: 'CONTABILIDADE', ano: 2023 }],
  autores: [{ nome: 'CLAUDIO MELO', tipo: 'DOCENTE' }],
};
const pessoa = { teses: 7, nome: 'CLAUDIO MELO', obras: [obra] };

test('as URLs vão sem repetição, em ordem e no teto do banco', () => {
  assert.deepEqual(urlsDasTeses(['b', 'a', '', 'b']), ['a', 'b']);
  assert.equal(urlsDasTeses(Array.from({ length: MAXIMO_TESES + 5 }, (_, i) => `u${i}`)).length, MAXIMO_TESES);
});

test('a produção do orientador chega pela função certa quando o carimbo bate', async () => {
  const original = fetch;
  const pedidos: Array<{ url: string; body: unknown }> = [];
  const carimbo = { sha256_pos: 'pos', sha256_lotes: await shaDosLotes(files) };
  globalThis.fetch = async (url, init) => { pedidos.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return Response.json({ ...carimbo, pessoas: [pessoa] }); };
  try {
    const r = await buscarProducaoDoOrientador(config, ['u2', 'u1', 'u2'], files);
    assert.deepEqual(r, { ok: true, valor: { pessoas: [pessoa] } });
    assert.equal(pedidos[0].url, 'https://indice.exemplo/rest/v1/rpc/producao_do_orientador');
    assert.deepEqual(pedidos[0].body, { tese_urls: ['u1', 'u2'] });
  } finally { globalThis.fetch = original; }
});

test('pessoa sem nome, sem teses ou com obra estranha não passa; nenhuma pessoa é resposta válida', () => {
  assert.deepEqual(producaoDoOrientadorValida({ pessoas: [] }), { pessoas: [] });
  assert.equal(producaoDoOrientadorValida({ pessoas: [{ ...pessoa, nome: ' ' }] }), null);
  assert.equal(producaoDoOrientadorValida({ pessoas: [{ ...pessoa, teses: 0 }] }), null);
  assert.equal(producaoDoOrientadorValida({ pessoas: [{ ...pessoa, obras: [{ ...obra, tipo: 'patente' }] }] }), null);
  assert.equal(producaoDoOrientadorValida({}), null);
});

test('a obra de dois homônimos entra uma vez na lista, com os dois nomes', () => {
  const outra = { ...obra, id: 'x' };
  const r = obrasAdicionais([{ ...pessoa, obras: [obra] }, { teses: 1, nome: 'C. MELO', obras: [obra, outra] }]);
  assert.deepEqual(r.map((o) => [o.id, o.pessoas]), [[obra.id, ['CLAUDIO MELO', 'C. MELO']], ['x', ['C. MELO']]]);
});
