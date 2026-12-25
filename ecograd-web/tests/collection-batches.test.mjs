import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aplicarColetas, aplicarExtras, BATCH_FILE } from '../scripts/collection-batches.mjs';

const url = (h) => `https://repositorio.ufsc.br/handle/123/${h}`;

test('batches replace every record of a handle, remove deleted handles and keep records without handle', () => {
  const bases = { ppg: [{ url: url(1), programa_origem: 'A' }, { url: url(1), programa_origem: 'B' }, { url: url(2) }, { titulo: 'sem url' }], tcc: [{ url: url(3) }] };
  const lotes = [
    { schema: 1, ppg: [{ url: url(1), titulo: 'novo' }], tcc: [], removidos: ['123/3'] },
    { schema: 1, ppg: [], tcc: [{ url: `https://repositorio.ufsc.br/xmlui/handle/123/4` }], removidos: [] },
  ];
  const { ppg, tcc } = aplicarColetas(bases, lotes);
  assert.deepEqual(ppg, [{ url: url(2) }, { titulo: 'sem url' }, { url: url(1), titulo: 'novo' }]);
  assert.deepEqual(tcc, [{ url: 'https://repositorio.ufsc.br/xmlui/handle/123/4' }]);
  assert.deepEqual(aplicarColetas(bases, []), bases);
});

test('invalid batches stop the build and batch names sort chronologically', () => {
  assert.throws(() => aplicarColetas({ ppg: [], tcc: [] }, [{ schema: 2, ppg: [], tcc: [], removidos: [] }]), /inválido/);
  assert.throws(() => aplicarColetas({ ppg: [], tcc: [] }, [{ schema: 1, ppg: [] }]), /inválido/);
  const nomes = ['2026-09-21T060000Z.json.gz', '2026-09-14T180000Z.json.gz', '2026-09-14T060000Z.json.gz', 'estado.json'];
  assert.deepEqual(nomes.filter((n) => BATCH_FILE.test(n)).sort(), ['2026-09-14T060000Z.json.gz', '2026-09-14T180000Z.json.gz', '2026-09-21T060000Z.json.gz']);
});

test('extra catalog keeps its own collections, replaces by handle and refuses a record without collection', () => {
  const lote = (registros, colecoes, removidos = []) => ({ schema: 1, registros, colecoes, removidos });
  const { registros, entradas } = aplicarExtras([
    lote([{ url: url(1), titulo: 'velho', programa_origem: 'IC: Química' }, { url: url(2), programa_origem: 'IC: Física' }], { 'IC: Química': ['col_1'], 'IC: Física': ['col_2'] }),
    lote([{ url: url(1), titulo: 'novo', programa_origem: 'IC: Química' }], { 'IC: Química': ['col_3'] }, ['123/2']),
  ]);
  assert.deepEqual(registros.map((r) => r.titulo), ['novo']);
  assert.deepEqual(entradas, [{ nome: 'IC: Química', tipo: 'extra', setSpecs: ['col_1', 'col_3'] }]);
  assert.throws(() => aplicarExtras([lote([{ url: url(1), programa_origem: 'X' }], {})]), /sem identificador/);
  assert.throws(() => aplicarExtras([{ schema: 1, ppg: [], tcc: [] }]), /inválido/);
  assert.deepEqual(aplicarExtras([]), { registros: [], entradas: [] });
});
