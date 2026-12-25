/**
 * Roda o `indice/producao.sql` de verdade num Postgres embutido (PGlite, com pg_trgm): as três funções que a tela
 * chama devolvem, em cada autor, o nome dele no Sabemos quando a ponte das pessoas o liga, e nunca o código da
 * pessoa na CAPES (ADR 007, decisão 6). Aplicar o arquivo duas vezes não muda nada.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Sem tipos pela resolução de módulos dos testes (CommonJS): o PGlite só os declara em `exports`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PGlite } = require('@electric-sql/pglite') as { PGlite: new (o?: object) => Banco };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { pg_trgm } = require('@electric-sql/pglite/contrib/pg_trgm') as { pg_trgm: unknown };

interface Banco {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const PROGRAMA = '41001010055P9';
const URL_RI = 'https://repositorio.ufsc.br/handle/123456789/1';
const AUTORES = [
  { nome: 'ANA MARIA DA SILVA', tipo: 'DISCENTE', sabemos: 'Silva, Ana Maria da' },
  { nome: 'JOAO PEREIRA SOUZA', tipo: 'DOCENTE', sabemos: 'Souza, Joao Pereira' },
  { nome: 'FULANO DE TAL', tipo: 'PARTICIPANTE EXTERNO', sabemos: null },
  { nome: 'BRUNA COSTA', tipo: 'DISCENTE', sabemos: null },
];

type Obras = { obras: { autores: unknown[] }[] };
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

test('as funções da produção levam o nome no Sabemos de quem a ponte das pessoas liga, e nunca o código', async () => {
  const db = new PGlite({ extensions: { pg_trgm } });
  try {
    await db.exec('create extension pg_trgm; create role anon; create role authenticated;');
    const sql = readFileSync(join(process.cwd(), 'indice', 'producao.sql'), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    await db.exec(`
      insert into producao_meta values (true, 'capes', 'pos', 'lotes', 'conferencia', now(), 1, 1, 4, 1, 1);
      insert into producao_programa values ('${PROGRAMA}', 'ENGENHARIA E GESTÃO DO CONHECIMENTO');
      insert into producao_obra values ('0123456789abcdef', 'artigo', 'Um artigo', null, null, 'Revista', 2022, 2022, 1, 1);
      insert into producao_declaracao values (1, '0123456789abcdef', '${PROGRAMA}', 2022, '2021-2024', 'artigo', 'Um artigo', null, false);
      insert into producao_autor values
        (1, 1, 'ANA MARIA DA SILVA', 'DISCENTE', 10, null), (1, 2, 'JOAO PEREIRA SOUZA', 'DOCENTE', 20, 'PERMANENTE'),
        (1, 3, 'FULANO DE TAL', 'PARTICIPANTE EXTERNO', null, null), (1, 4, 'BRUNA COSTA', 'DISCENTE', 11, null);
      insert into producao_vinculo_tese values (1, 500, 'producao');
      insert into ponte_tese_ri values (500, '${URL_RI}', 'doc', 'exato', 'titulo', '${PROGRAMA}', 2022, 20, true, true, true, null);
      insert into ponte_pessoa_ri values (10, 'Silva, Ana Maria da', 1), (20, 'Souza, Joao Pereira', 0);
    `);

    const { rows: [{ r: tese }] } = await db.query<{ r: unknown }>('select producao_da_tese($1) as r', [URL_RI]);
    const { rows: [{ r: orientador }] } = await db.query<{ r: unknown }>('select producao_do_orientador($1) as r', [[URL_RI]]);
    const { rows: [{ r: programa }] } = await db.query<{ r: unknown }>('select producao_do_programa($1) as r', [PROGRAMA]);
    assert.deepEqual(json<Obras>(tese).obras[0].autores, AUTORES);
    assert.deepEqual(json<{ pessoas: Obras[] }>(orientador).pessoas[0].obras[0].autores, AUTORES);
    assert.deepEqual(json<Obras>(programa).obras[0].autores, AUTORES);
    // Só as pessoas do recorte: a ponte acha o nome do RI sem olhar caixa nem espaços; quem não está nela não traz obra.
    const das = async (nomes: string[]) => json<Obras & { pessoas: string[]; total: number }>(
      (await db.query<{ r: unknown }>('select producao_das_pessoas($1) as r', [nomes])).rows[0].r);
    const pessoas = await das(['Silva, Ana Maria da', '  souza, joao pereira ']);
    assert.equal(pessoas.total, 1);
    assert.deepEqual([...pessoas.pessoas].sort(), ['Silva, Ana Maria da', 'Souza, Joao Pereira']);
    assert.deepEqual(pessoas.obras[0].autores, AUTORES);
    const fora = await das(['Costa, Bruna', 'Silva, Ana']);
    assert.equal(fora.total, 0);
    assert.deepEqual(fora.pessoas, []);
    assert.deepEqual(fora.obras, []);
    // Indicadores: a obra declarada por dois programas conta uma vez, no primeiro ano, e o periódico sai sem ISSN nem suporte.
    await db.exec(`
      insert into producao_obra values ('1123456789abcdef', 'artigo', 'Outro artigo', '10.1/x', 'INGLES', '(1234-567X) REVISTA (FLORIANÓPOLIS. ONLINE)', 2018, 2020, 2, 2),
        ('2123456789abcdef', 'artigo', 'Mais um', null, null, '(1234-5678) REVISTA (FLORIANÓPOLIS) (PRINT)', 2021, 2021, 1, 1);
      insert into producao_declaracao values (2, '1123456789abcdef', 'P1', 2020, '2017-2020', 'artigo', 'Outro artigo', null, false),
        (3, '1123456789abcdef', 'P2', 2018, '2017-2020', 'artigo', 'Outro artigo', null, true), (4, '2123456789abcdef', 'P2', 2021, '2021-2024', 'artigo', 'Mais um', null, true);
      insert into producao_autor values (2, 1, 'ANA MARIA DA SILVA', 'EGRESSO', 10, null), (3, 1, 'ANA MARIA DA SILVA', 'PARTICIPANTE EXTERNO', 10, null), (3, 2, 'X', '-', null, null);
      insert into producao_openalex values ('1123456789abcdef', 'W1', 'doi', '10.1/x', 7, 'gold', null, false, false, '2026-12-16');
    `);
    type Indicadores = { total: number; glosadas: number; pessoas: string[]; anos: { ano: number; artigo: number; formacao: number }[]; periodicos_top: unknown[]; openalex: { obras: number; mediana: number }; citadas: { citacoes: number }[] };
    const indicadores = async (codigos: string[] | null, nomes: string[] | null) => json<Indicadores>(
      (await db.query<{ r: unknown }>('select producao_indicadores($1, $2) as r', [codigos, nomes])).rows[0].r);
    const dois = await indicadores(['P1', 'P2'], null);
    assert.deepEqual([dois.total, dois.glosadas, dois.openalex.obras, dois.openalex.mediana, dois.citadas.map((c) => c.citacoes)], [2, 1, 1, 7, [7]]);
    assert.deepEqual(dois.anos.map((a) => [a.ano, a.artigo, a.formacao]), [[2018, 1, 1], [2021, 1, 0]]);
    assert.deepEqual(dois.periodicos_top, [{ nome: 'REVISTA (FLORIANÓPOLIS)', obras: 2 }]);
    assert.equal((await indicadores(['P1'], null)).anos[0].ano, 2020, 'o primeiro ano é o do programa pedido, como na lista');
    const ana = await indicadores(null, ['silva, ana maria da']);
    assert.deepEqual([ana.total, ana.pessoas], [(await das(['Silva, Ana Maria da'])).total, ['Silva, Ana Maria da']]);
    assert.equal((await indicadores(null, null)).total, 0);
    for (const r of [tese, orientador, programa, pessoas, ana]) assert.doesNotMatch(JSON.stringify(r), /pessoa_capes|"(10|11|20)"|:(10|11|20)[,}]/);
  } finally {
    await db.close();
  }
});
