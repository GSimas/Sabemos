/**
 * Iniciação científica e trabalhos de evento no índice (ADR 008): roda `schema.sql` e `extras.sql` de verdade num
 * Postgres embutido. O que não pode quebrar: o tema é contado à parte com total exato, a conta das teses não muda,
 * o UFSCão alcança as views por SQL e quem chega pela chave pública não grava.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Sem tipos pela resolução de módulos dos testes (CommonJS): o PGlite só os declara em `exports`.
/* eslint-disable @typescript-eslint/no-require-imports */
const { PGlite } = require('@electric-sql/pglite') as { PGlite: new (o?: object) => Banco };
const { pg_trgm } = require('@electric-sql/pglite/contrib/pg_trgm') as { pg_trgm: unknown };
const { unaccent } = require('@electric-sql/pglite/contrib/unaccent') as { unaccent: unknown };
const { vector } = require('@electric-sql/pglite/vector') as { vector: unknown };
/* eslint-enable @typescript-eslint/no-require-imports */
interface Banco {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}
interface Extras {
  trabalhos: number; trabalhos_sem_resumo: number; por_tipo: [string, number][] | null; por_colecao: [string, number][] | null;
  amostra: { documento_id: string; titulo: string; nivel: string; autores: string[]; orientador: string | null; trecho: string | null }[] | null;
}

const sql = (nome: string) => readFileSync(join(process.cwd(), 'indice', nome), 'utf8');

test('os extras são contados à parte, alcançáveis por SQL e só de leitura', async () => {
  const db = new PGlite({ extensions: { pg_trgm, unaccent, vector } });
  const panorama = async (...args: unknown[]) => {
    const { rows: [{ r }] } = await db.query<{ r: Extras }>(`select panorama_extras(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args);
    return r;
  };
  try {
    await db.exec('create schema extensions; create role anon; create role authenticated; create role service_role; grant usage on schema public to anon;');
    await db.exec(sql('schema.sql'));
    await db.exec(sql('extras.sql'));
    const resumo = 'A gestão universitária depende de planejamento e de pessoas. '.repeat(5);
    await db.query(`insert into trabalho_extra (id, titulo, resumo, resumo_utilizavel, tipo, colecao, ano, palavras_chave, url) values
      (1, 'Planejamento na universidade', $1, true, 'Iniciação Científica', 'Iniciação Científica: Administração', 2020, 'gestao universitaria; pdi', 'https://x/1'),
      (2, 'Reitoria e poder', null, false, 'Trabalho em Evento', 'Evento: Colóquio', 2012, 'gestao universitaria', 'https://x/2'),
      (3, 'Governança', $1, true, 'Trabalho em Evento', 'Evento: Colóquio', 2018, null, 'https://x/3'),
      (4, 'Ostras em cultivo', null, false, 'Iniciação Científica', 'Iniciação Científica: Aquicultura', 2021, 'ostras', 'https://x/4')`, [resumo]);
    await db.exec(`insert into trabalho_extra_pessoa (trabalho_id, ordem, nome, papel) values
      (1, 1, 'Ginez, Marco', 'Autor'), (1, 2, 'Melo, Pedro Antônio de', 'Orientador'), (2, 1, 'Melo, Pedro Antônio de', 'Autor');`);
    // Aplicar de novo, como faz toda carga, não perde nem duplica nada.
    await db.exec(sql('extras.sql'));

    const grupos = JSON.stringify([['gestão universitária']]);
    const tudo = await panorama(grupos);
    // A palavra-chave sem acento da coleta casa com o termo acentuado da pergunta (2), e o resumo também (3).
    assert.equal(tudo.trabalhos, 3);
    assert.equal(tudo.trabalhos_sem_resumo, 1);
    assert.deepEqual(tudo.por_tipo, [['Trabalho em Evento', 2], ['Iniciação Científica', 1]]);
    const obra = tudo.amostra?.find((o) => o.documento_id === 'extra:1');
    assert.deepEqual([obra?.autores, obra?.orientador, obra?.nivel], [['Ginez, Marco'], 'Melo, Pedro Antônio de', 'Iniciação Científica']);
    assert.match(obra?.trecho ?? '', /gestão universitária/);
    // Uma de cada coleção antes da segunda de qualquer uma; o total não depende da amostra.
    const duas = await panorama(grupos, 2);
    assert.equal(duas.trabalhos, 3);
    assert.equal(new Set(duas.amostra?.map((o) => o.nivel)).size, 2);
    assert.equal((await panorama(grupos, 8, 'coloquio', 2015, null)).trabalhos, 1);
    const nada = await panorama('[]');
    assert.deepEqual([nada.trabalhos, nada.amostra], [0, null]);

    // A conta do acervo não enxerga os extras.
    const { rows: [conta] } = await db.query<{ registros: number }>('select registros from contar_acervo()');
    assert.equal(Number(conta.registros), 0);

    // Toda coluna que o modelo lê no dicionário tem descrição.
    const { rows: mudas } = await db.query("select visao, coluna from consulta.dicionario where visao like 'iniciacao%' and (descricao is null or descricao_visao is null)");
    assert.deepEqual(mudas, []);

    await db.exec('set role anon');
    const { rows: [{ r }] } = await db.query<{ r: { linhas: { trabalhos: number }[] } }>("select consultar($1) as r", [
      "select count(distinct trabalho_id) as trabalhos from iniciacao_cientifica_e_eventos_pessoas where nome_tokens @> tokens_de_nome('pedro antonio melo')",
    ]);
    assert.equal(r.linhas[0].trabalhos, 2);
    assert.equal((await panorama(grupos)).trabalhos, 3);
    await assert.rejects(db.exec('delete from trabalho_extra'), /permission denied/);
    await assert.rejects(db.exec("insert into trabalho_extra_pessoa values (1, 9, 'X', 'Autor')"), /permission denied/);
  } finally {
    await db.close();
  }
});
