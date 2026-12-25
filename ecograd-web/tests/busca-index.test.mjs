import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buscaExtraShard, buscaShards, indiceBusca, partesBusca } from '../scripts/busca-index.mjs';

test('catálogo de busca separa tipos e catálogos, preserva nomes e ordena coleções por registros', () => {
  const bases = {
    ppg: [
      { programa_origem: 'Mestrado A', titulo: 'T1', autores: ['Ana', 'Ana', ' '], orientador: 'Bia', co_orientadores: [], palavras_chave: ['gestão'], macrotema: '' },
      { programa_origem: 'Mestrado A', titulo: 'T2 ', autores: ['Caio'], orientador: 'Ana', palavras_chave: ['gestão'] },
    ],
    tcc: [{ programa_origem: 'Mestrado A', titulo: 'T3', autores: ['Ana'], palavras_chave: ['gestão'] }, null],
  };
  const { tipos, colecoes, itens } = indiceBusca(bases);
  const item = (nome, tipo) => itens.find((i) => i[0] === nome && tipos[i[1]] === tipo);

  assert.deepEqual(colecoes, [['Mestrado A', 'ppg'], ['Mestrado A', 'tcc']]);
  assert.deepEqual(item('Ana', 'Autor'), ['Ana', 1, 2, [0, 1]]);
  assert.deepEqual(item('Ana', 'Orientador'), ['Ana', 2, 1, [0]]);
  assert.deepEqual(item('gestão', 'Palavra-chave'), ['gestão', 4, 3, [0, 1]]);
  // O título mantém o espaço final: é a chave que o Motor de Busca usa.
  assert.ok(item('T2 ', 'Documento'));
  assert.equal(itens.some((i) => !i[0].trim()), false);

  const a = buscaShards(bases);
  assert.equal(a.nomes.descriptor.path, `/data/busca-${a.nomes.descriptor.sha256}.json.gz`);
  assert.equal(a.titulos.descriptor.path, `/data/busca-titulos-${a.titulos.descriptor.sha256}.json.gz`);
  assert.ok(a.nomes.compressed.equals(buscaShards(bases).nomes.compressed));
});

test('as duas partes do catálogo, juntas, são o catálogo inteiro: nomes primeiro, títulos depois', () => {
  const bases = {
    ppg: [{ programa_origem: 'A', titulo: 'Zebra', autores: ['Ana'], palavras_chave: ['abelha'] }],
    tcc: [{ programa_origem: 'B', titulo: 'Abelhas', autores: ['Zé'], macrotema: 'Biologia' }],
  };
  const inteiro = indiceBusca(bases);
  const { nomes, titulos } = partesBusca(bases);
  assert.deepEqual(nomes.colecoes, inteiro.colecoes);
  assert.deepEqual(titulos.colecoes, inteiro.colecoes);
  assert.deepEqual(titulos.tipos, inteiro.tipos);
  assert.ok(nomes.itens.every((i) => inteiro.tipos[i[1]] !== 'Documento'));
  assert.ok(titulos.itens.every((i) => inteiro.tipos[i[1]] === 'Documento'));
  assert.deepEqual(titulos.itens.map((i) => i[0]), ['Abelhas', 'Zebra']);
  // Mesmos itens, só reagrupados: cada parte mantém a ordem do catálogo inteiro.
  assert.deepEqual([...nomes.itens, ...titulos.itens].sort(), [...inteiro.itens].sort());
  assert.deepEqual(nomes.itens, inteiro.itens.filter((i) => i[1] !== 0));
});

test('iniciação científica e eventos ficam num arquivo próprio e não tocam o catálogo principal', () => {
  const bases = { ppg: [{ programa_origem: 'Mestrado A', titulo: 'T1', autores: ['Ana'] }], tcc: [] };
  const extra = buscaExtraShard([{ programa_origem: 'Evento: X', titulo: 'E1', autores: ['Ana'] }]);
  const { itens, colecoes } = JSON.parse(gunzipSync(extra.compressed));
  assert.match(extra.descriptor.path, /^\/data\/busca-extra-[a-f0-9]{64}\.json\.gz$/);
  assert.deepEqual(colecoes, [['Evento: X', 'extra']]);
  assert.equal(itens.find((i) => i[0] === 'Ana')[2], 1);
  // O espelho no Supabase segue a numeração do principal: com ou sem o extra na mão, ele é o mesmo.
  assert.ok(buscaShards(bases).nomes.compressed.equals(buscaShards({ ...bases, extra: [{ programa_origem: 'Evento: X', autores: ['Ana'] }] }).nomes.compressed));
});
