-- Produção intelectual declarada à CAPES (ADR 007, etapa 3). Aplicar depois de schema.sql.
--
-- Idempotente de propósito: num índice que já existe, aplicar só este arquivo
-- cria o que falta sem tocar no resto, e reaplicar não muda nada.
--
-- **O dado é da CAPES, não do Sabemos.** Cada linha de `producao_declaracao` é uma
-- declaração de um programa na Sucupira, com o identificador da CAPES
-- (`ID_ADD_PRODUCAO_INTELECTUAL`) e o título como foi declarado. `producao_obra`
-- junta as declarações da mesma obra: pelo DOI quando houver, senão pela
-- `identidadeObra` do título (a do resto do projeto). Nada aqui é inferido além
-- disso: sem resumo, sem macrotema, sem ecossistema.
--
-- **Pessoas.** O código de pessoa da CAPES (`pessoa_capes`) serve para ligar a
-- produção ao orientador pela ponte, e o autor ao nome dele no RI (`ponte_pessoa_ri`),
-- não para exibir nem ranquear (decisão 6).
--
-- **O carimbo é do próprio conjunto.** `producao_meta` é gravada na mesma carga,
-- com o hash dos arquivos da CAPES (`capes/estado.json`), das bases do RI e dos
-- lotes de que a ponte saiu, e da planilha de conferência. Derivado por
-- `npm run indice:producao`.

create table if not exists producao_obra (
  -- 16 hex do SHA-256 da chave da obra: 'doi:<doi>' ou tipo e `identidadeObra` do
  -- título, mais o ISSN no artigo e o título do livro no capítulo (`chaveTitulo`).
  id text primary key check (id ~ '^[0-9a-f]{16}$'),
  tipo text not null check (tipo in ('artigo', 'anais', 'livro', 'capitulo')),
  titulo text not null,
  doi text,
  idioma text,
  -- Periódico (com ISSN), evento ou livro em que saiu, como a CAPES publicou.
  veiculo text,
  ano_min int not null,
  ano_max int not null,
  declaracoes int not null check (declaracoes > 0),
  programas int not null check (programas > 0)
);
create index if not exists producao_obra_titulo_trgm_idx on producao_obra using gin (titulo gin_trgm_ops);
create index if not exists producao_obra_doi_idx on producao_obra (doi) where doi is not null;

create table if not exists producao_declaracao (
  id bigint primary key,                     -- ID_ADD_PRODUCAO_INTELECTUAL
  obra_id text not null references producao_obra (id) on delete cascade,
  programa text not null,                    -- CD_PROGRAMA_IES, o código oficial do programa
  ano_base int not null,
  quadrienio text not null check (quadrienio in ('2017-2020', '2021-2024')),
  tipo text not null check (tipo in ('artigo', 'anais', 'livro', 'capitulo')),
  titulo text not null,                      -- NM_PRODUCAO, como foi declarado
  doi text,
  -- A CAPES desconsiderou a declaração na avaliação (IN_GLOSA = 1). Fica, marcada.
  glosada boolean not null
);
create index if not exists producao_declaracao_obra_idx on producao_declaracao (obra_id);
create index if not exists producao_declaracao_programa_idx on producao_declaracao (programa, ano_base);

create table if not exists producao_autor (
  declaracao_id bigint not null references producao_declaracao (id) on delete cascade,
  ordem int not null,
  nome text not null,
  -- DOCENTE, DISCENTE, PARTICIPANTE EXTERNO, EGRESSO, PÓS-DOC ou '-', como a CAPES publica.
  tipo text not null,
  pessoa_capes bigint,
  categoria_docente text,
  primary key (declaracao_id, ordem)
);
create index if not exists producao_autor_pessoa_idx on producao_autor (pessoa_capes) where pessoa_capes is not null;

-- Produção ligada a uma tese ou dissertação do catálogo da CAPES: pela produção
-- (ID_ADD_TRABALHO_CONCLUSAO_CT) ou pela tese (ID_ADD_PRODUCAO_VINCULO_CT).
create table if not exists producao_vinculo_tese (
  declaracao_id bigint not null references producao_declaracao (id) on delete cascade,
  tese_capes_id bigint not null,
  origem text not null check (origem in ('producao', 'tese', 'ambas')),
  primary key (declaracao_id, tese_capes_id)
);
create index if not exists producao_vinculo_tese_tese_idx on producao_vinculo_tese (tese_capes_id);

-- Tese do catálogo da CAPES ligada à do RI (etapa 2, scripts/capes-ponte.mjs). Uma
-- tese do RI pode receber mais de um registro da CAPES (trabalho em dupla).
create table if not exists ponte_tese_ri (
  tese_capes_id bigint not null,
  url_ri text not null,
  documento_id text not null,                -- `identidadeObra` do título do RI, como `documento.id`
  confianca text not null check (confianca in ('exato', 'provavel')),
  regra text not null,
  programa text not null,
  ano_base int not null,
  orientador_capes_id bigint,
  -- Só pares com o orientador confirmado podem levar produção à página dele (etapa 4).
  orientador_confere boolean not null,
  -- O orientador da CAPES é o orientador do RI, e não um dos coorientadores dele.
  orientador_principal_confere boolean not null default false,
  autor_confere boolean not null,
  -- Decisão humana da planilha de conferência: 'mesma', 'duvida' ou NULL. 'outra' não entra.
  conferencia text check (conferencia in ('mesma', 'duvida')),
  primary key (tese_capes_id, url_ri)
);
create index if not exists ponte_tese_ri_url_idx on ponte_tese_ri (url_ri);
create index if not exists ponte_tese_ri_documento_idx on ponte_tese_ri (documento_id);
create index if not exists ponte_tese_ri_orientador_idx on ponte_tese_ri (orientador_capes_id) where orientador_confere;
-- A pessoa da CAPES com o nome dela no RI, para o nome do autor abrir a pessoa no Sabemos. Sai da ponte das
-- teses (`pessoasDoSabemos` em scripts/indice-producao.mjs): o discente da tese chega ao autor do RI que confere
-- com ele, e o orientador ao orientador principal do RI. Quem não tem tese na ponte entra pelo nome completo, se ele
-- for de uma pessoa só dos dois lados (`pessoasPeloNome`), com `teses` = 0. Pessoa com dois nomes no RI, ou declarada
-- com um nome que não concorda com o do RI, fica de fora. Nenhum nome é ligado por semelhança.
create table if not exists ponte_pessoa_ri (
  pessoa_capes bigint primary key,
  nome_ri text not null check (nome_ri <> ''),
  -- Quantas teses da ponte levam a este nome; 0 é ligação pelo nome completo.
  teses int not null check (teses >= 0)
);
-- Num banco de antes de 25/12/2026 a restrição era `teses > 0`.
alter table ponte_pessoa_ri drop constraint if exists ponte_pessoa_ri_teses_check;
alter table ponte_pessoa_ri add constraint ponte_pessoa_ri_teses_check check (teses >= 0);

-- Coluna da etapa 4: num banco de antes dela, entra falsa até a próxima carga (nenhuma
-- produção aparece na página do orientador, em vez de aparecer a errada).
alter table ponte_tese_ri add column if not exists orientador_principal_confere boolean not null default false;

create table if not exists producao_meta (
  id boolean primary key default true check (id),
  sha256_capes text not null,
  sha256_pos text not null,
  sha256_lotes text not null,
  sha256_conferencia text not null,
  gerado_em timestamptz not null,
  obras int not null,
  declaracoes int not null,
  autores int not null,
  vinculos int not null,
  pontes int not null
);

-- Nome do programa pelo código, como a CAPES o publicou no ano-base mais recente.
-- É o que a procedência mostra ("declarado à CAPES por PROGRAMA"); o código continua
-- sendo a única chave (docs/VINCULOS-CAPES.md).
create table if not exists producao_programa (
  codigo text primary key,
  nome text not null
);
alter table producao_programa enable row level security;
drop policy if exists leitura_publica on producao_programa;
create policy leitura_publica on producao_programa for select to anon, authenticated using (true);

-- O que o OpenAlex sabe da obra (ADR 007, etapa 5): no máximo um trabalho por obra, ligado pelo DOI ou pelo
-- título com autores conferidos (`scripts/openalex-coletar.mjs`). É complemento, com fonte e data próprias:
-- nunca substitui o que foi declarado à CAPES, e obra sem linha aqui só quer dizer que o par não foi achado.
create table if not exists producao_openalex (
  obra_id text primary key references producao_obra (id) on delete cascade,
  openalex_id text not null check (openalex_id ~ '^W[0-9]+$'),
  via text not null check (via in ('doi', 'titulo')),
  doi text,
  citacoes int not null check (citacoes >= 0),
  -- diamond, gold, hybrid, bronze, green ou closed, como o OpenAlex classifica.
  acesso text,
  url_aberta text check (url_aberta ~* '^https?://'),
  -- O resumo não é guardado: a tela o busca no OpenAlex quando alguém pede.
  tem_resumo boolean not null,
  retratado boolean not null,
  coletado_em date not null
);
alter table producao_openalex enable row level security;
drop policy if exists leitura_publica on producao_openalex;
create policy leitura_publica on producao_openalex for select to anon, authenticated using (true);
comment on table producao_openalex is 'Citações, acesso aberto e DOI de cada obra segundo o OpenAlex (ADR 007, etapa 5). Derivado: npm run openalex:coletar e npm run indice:producao.';

-- O bloco `openalex` de uma obra nas respostas abaixo; nulo se ela não foi achada.
create or replace function producao_openalex_da(obra text)
returns json
language sql stable
set search_path = public
as $$
  select json_build_object(
    'id', x.openalex_id, 'via', x.via, 'doi', x.doi, 'citacoes', x.citacoes, 'acesso', x.acesso, 'url', x.url_aberta,
    'resumo', x.tem_resumo, 'retratado', x.retratado, 'em', x.coletado_em)
  from producao_openalex x where x.obra_id = obra;
$$;
grant execute on function producao_openalex_da(text) to anon, authenticated;

alter table producao_obra enable row level security;
alter table producao_declaracao enable row level security;
alter table producao_autor enable row level security;
alter table producao_vinculo_tese enable row level security;
alter table ponte_tese_ri enable row level security;
alter table ponte_pessoa_ri enable row level security;
alter table producao_meta enable row level security;
drop policy if exists leitura_publica on producao_obra;
drop policy if exists leitura_publica on producao_declaracao;
drop policy if exists leitura_publica on producao_autor;
drop policy if exists leitura_publica on producao_vinculo_tese;
drop policy if exists leitura_publica on ponte_tese_ri;
drop policy if exists leitura_publica on ponte_pessoa_ri;
drop policy if exists leitura_publica on producao_meta;
create policy leitura_publica on producao_obra for select to anon, authenticated using (true);
create policy leitura_publica on producao_declaracao for select to anon, authenticated using (true);
create policy leitura_publica on producao_autor for select to anon, authenticated using (true);
create policy leitura_publica on producao_vinculo_tese for select to anon, authenticated using (true);
create policy leitura_publica on ponte_tese_ri for select to anon, authenticated using (true);
create policy leitura_publica on ponte_pessoa_ri for select to anon, authenticated using (true);
create policy leitura_publica on producao_meta for select to anon, authenticated using (true);

comment on table producao_obra is 'Obra da produção intelectual declarada à CAPES (ADR 007): declarações juntas por DOI ou pela identidadeObra do título. Derivado: npm run indice:producao.';
comment on table producao_declaracao is 'Uma declaração de um programa à CAPES (Sucupira), com o identificador e o título como foram publicados.';
comment on table producao_autor is 'Autores de cada declaração, na ordem da CAPES. pessoa_capes liga, não exibe (ADR 007, decisão 6).';
comment on table producao_vinculo_tese is 'Produção ligada a uma tese ou dissertação do catálogo da CAPES.';
comment on table ponte_tese_ri is 'Tese do catálogo da CAPES ligada à do RI, obra a obra (ADR 007, etapa 2).';
comment on table ponte_pessoa_ri is 'Pessoa da CAPES com o nome dela no RI, pelas teses da ponte ou, com teses = 0, pelo nome completo sem homônimo. Liga o autor declarado à pessoa no Sabemos. pessoa_capes liga, não exibe (ADR 007, decisão 6).';
comment on table producao_meta is 'Carimbo da produção: hashes da CAPES, das bases e lotes do RI e da conferência, gravados na mesma carga.';
comment on table producao_programa is 'Nome de cada programa pelo código CAPES, do ano-base mais recente em que aparece.';

-- Os autores de uma declaração, na ordem da CAPES, como as três funções abaixo os devolvem. `sabemos` é o nome
-- da pessoa no RI quando `ponte_pessoa_ri` a liga, para a tela abrir a pessoa no Sabemos; senão, nulo. A resposta
-- não leva o código da pessoa (decisão 6).
create or replace function producao_autores_da(declaracao bigint)
returns json
language sql stable
set search_path = public
as $$
  select coalesce(json_agg(json_build_object('nome', a.nome, 'tipo', a.tipo, 'sabemos', s.nome_ri) order by a.ordem), '[]'::json)
  from producao_autor a left join ponte_pessoa_ri s on s.pessoa_capes = a.pessoa_capes
  where a.declaracao_id = declaracao;
$$;
grant execute on function producao_autores_da(bigint) to anon, authenticated;

-- Página da tese (ADR 007, etapa 4): a tese do catálogo da CAPES ligada a este
-- registro do RI, e a produção ligada a ela, numa chamada só.
--
-- `tese_url` é a URL do registro no RI, a mesma de `ponte_tese_ri.url_ri`. A
-- resposta leva o carimbo de `producao_meta`: o navegador só mostra a produção se
-- ele bater com o manifesto publicado. Sem par na ponte, `teses` vem vazia.
--
-- Uma obra declarada por mais de um programa aparece uma vez, com todos os
-- programas que a ligaram a esta tese; os autores são os da primeira declaração.
create or replace function producao_da_tese(tese_url text)
returns json
language sql stable
set search_path = public
as $$
  with pares as (
    select p.* from ponte_tese_ri p where p.url_ri = tese_url
  ), decl as (
    select distinct d.* from pares p
    join producao_vinculo_tese v on v.tese_capes_id = p.tese_capes_id
    join producao_declaracao d on d.id = v.declaracao_id
  ), obras as (
    select o.id, o.tipo, o.titulo, o.doi, o.veiculo, o.declaracoes,
           min(d.ano_base) as ano, bool_and(d.glosada) as glosada, min(d.id) as primeira,
           json_agg(distinct jsonb_build_object('codigo', d.programa, 'nome', pg.nome, 'ano', d.ano_base)) as declarada_por
    from decl d
    join producao_obra o on o.id = d.obra_id
    left join producao_programa pg on pg.codigo = d.programa
    group by o.id
  )
  select json_build_object(
    'sha256_pos', (select sha256_pos from producao_meta),
    'sha256_lotes', (select sha256_lotes from producao_meta),
    'teses', coalesce((
      select json_agg(json_build_object(
        'programa', p.programa, 'programa_nome', pg.nome, 'ano', p.ano_base,
        'confianca', p.confianca, 'conferencia', p.conferencia) order by p.ano_base, p.tese_capes_id)
      from pares p left join producao_programa pg on pg.codigo = p.programa), '[]'::json),
    'obras', coalesce((
      select json_agg(json_build_object(
        'id', o.id, 'tipo', o.tipo, 'titulo', o.titulo, 'doi', o.doi, 'veiculo', o.veiculo, 'ano', o.ano,
        'glosada', o.glosada, 'declaracoes', o.declaracoes, 'declarada_por', o.declarada_por, 'openalex', producao_openalex_da(o.id),
        'autores', producao_autores_da(o.primeira))
        order by o.ano desc, o.titulo)
      from obras o), '[]'::json)
  );
$$;
grant execute on function producao_da_tese(text) to anon, authenticated;

-- Página do orientador (ADR 007, etapa 4): a produção declarada das pessoas da CAPES
-- que orientaram estas teses do RI. Só pela cadeia da decisão 6: tese do RI → ponte com
-- o orientador da CAPES igual ao orientador do RI (`orientador_principal_confere`; o
-- `orientador_confere` aceita também um coorientador do RI, o que daria a esta página a
-- produção de outra pessoa) → código CAPES do orientador → autoria.
--
-- `tese_urls` são as URLs, no RI, das teses que a página atribui ao orientador (no
-- máximo 2.000). Um nome do RI pode corresponder a mais de uma pessoa da CAPES
-- (homônimos, ou a mesma pessoa com dois cadastros): cada uma vem separada, com
-- quantas destas teses a ligam, e nunca é somada às outras. O código da pessoa não
-- sai da função; o nome é o mais declarado para ela. A autoria mostrada é a da
-- declaração com mais autores (cada programa declara os seus papéis).
create or replace function producao_do_orientador(tese_urls text[])
returns json
language sql stable
set search_path = public
as $$
  with pessoas as (
    select p.orientador_capes_id as pessoa, count(distinct p.url_ri) as teses
    from ponte_tese_ri p
    where p.url_ri = any (tese_urls[1:2000]) and p.orientador_principal_confere and p.orientador_capes_id is not null
    group by 1
  ), obras as (
    select a.pessoa_capes as pessoa, o.id, o.tipo, o.titulo, o.doi, o.veiculo, o.declaracoes,
           min(d.ano_base) as ano, bool_and(d.glosada) as glosada,
           (array_agg(d.id order by n.autores desc, d.id))[1] as completa,
           json_agg(distinct jsonb_build_object('codigo', d.programa, 'nome', pg.nome, 'ano', d.ano_base)) as declarada_por
    from pessoas ps
    join producao_autor a on a.pessoa_capes = ps.pessoa
    join producao_declaracao d on d.id = a.declaracao_id
    join producao_obra o on o.id = d.obra_id
    cross join lateral (select count(*) as autores from producao_autor x where x.declaracao_id = d.id) n
    left join producao_programa pg on pg.codigo = d.programa
    group by a.pessoa_capes, o.id
  )
  select json_build_object(
    'sha256_pos', (select sha256_pos from producao_meta),
    'sha256_lotes', (select sha256_lotes from producao_meta),
    'pessoas', coalesce((
      select json_agg(json_build_object(
        'teses', ps.teses,
        'nome', (select a.nome from producao_autor a where a.pessoa_capes = ps.pessoa
                 group by a.nome order by count(*) desc, a.nome limit 1),
        'obras', coalesce((
          select json_agg(json_build_object(
            'id', o.id, 'tipo', o.tipo, 'titulo', o.titulo, 'doi', o.doi, 'veiculo', o.veiculo, 'ano', o.ano,
            'glosada', o.glosada, 'declaracoes', o.declaracoes, 'declarada_por', o.declarada_por, 'openalex', producao_openalex_da(o.id),
            'autores', producao_autores_da(o.completa))
            order by o.ano desc, o.titulo)
          from obras o where o.pessoa = ps.pessoa), '[]'::json))
        order by ps.teses desc, ps.pessoa)
      from pessoas ps), '[]'::json)
  );
$$;
grant execute on function producao_do_orientador(text[]) to anon, authenticated;

-- Página da coleção (ADR 007, etapa 4): a produção que um programa da CAPES declarou. A coleção chega ao
-- programa pela ligação pelas teses aprovada (docs/VINCULOS-CAPES.md); aqui só entra o código.
--
-- Um programa chega a 4 mil obras: a lista vem em páginas de 20, do ano mais recente para o mais antigo,
-- e o filtro de tipo é feito aqui. A ordem do título ignora aspas e pontuação do começo.
-- `ano` é o primeiro ano-base em que este programa declarou a obra;
-- `declarada_por` traz todos os programas que a declararam (decisão 7); a autoria é a da declaração
-- deste programa com mais autores, porque os papéis (docente, discente...) são relativos a ele.
create or replace function producao_do_programa(codigo text, tipo text default null, pagina int default 0)
returns json
language sql stable
set search_path = public
as $$
  with deste as (
    select d.obra_id, min(d.ano_base) as ano, bool_and(d.glosada) as glosada
    from producao_declaracao d
    where d.programa = producao_do_programa.codigo
    group by d.obra_id
  ), lista as (
    select s.*, o.tipo, o.titulo, o.doi, o.veiculo, o.declaracoes
    from deste s join producao_obra o on o.id = s.obra_id
  ), filtrada as (
    select l.*, regexp_replace(l.titulo, '^[^[:alnum:]]+', '') as ordem from lista l
    where producao_do_programa.tipo is null or l.tipo = producao_do_programa.tipo
  ), pagina as (
    -- A declaração com mais autores só para as 20 da página: para o programa inteiro, custava 0,3 s.
    select f.*, (select d.id from producao_declaracao d
                 where d.obra_id = f.obra_id and d.programa = producao_do_programa.codigo
                 order by (select count(*) from producao_autor x where x.declaracao_id = d.id) desc, d.id limit 1) as completa
    from (select * from filtrada order by ano desc, ordem, obra_id
          limit 20 offset 20 * greatest(least(producao_do_programa.pagina, 500), 0)) f
  )
  select json_build_object(
    'sha256_pos', (select sha256_pos from producao_meta),
    'sha256_lotes', (select sha256_lotes from producao_meta),
    'nome', (select nome from producao_programa where producao_programa.codigo = producao_do_programa.codigo),
    'total', (select count(*) from lista),
    'filtradas', (select count(*) from filtrada),
    'anos', (select json_build_array(min(ano), max(ano)) from lista),
    'por_tipo', coalesce((select json_object_agg(t.tipo, t.n) from (select l.tipo, count(*) as n from lista l group by 1) t), '{}'::json),
    'obras', coalesce((
      select json_agg(json_build_object(
        'id', p.obra_id, 'tipo', p.tipo, 'titulo', p.titulo, 'doi', p.doi, 'veiculo', p.veiculo, 'ano', p.ano,
        'glosada', p.glosada, 'declaracoes', p.declaracoes, 'openalex', producao_openalex_da(p.obra_id),
        'declarada_por', (select json_agg(distinct jsonb_build_object('codigo', d.programa, 'nome', pg.nome, 'ano', d.ano_base))
                          from producao_declaracao d left join producao_programa pg on pg.codigo = d.programa
                          where d.obra_id = p.obra_id),
        'autores', producao_autores_da(p.completa))
        order by p.ano desc, p.ordem, p.obra_id)
      from pagina p), '[]'::json)
  );
$$;
grant execute on function producao_do_programa(text, text, int) to anon, authenticated;

-- Produção das pessoas do recorte (17/12/2026, pedido do dono): com pessoas escolhidas na análise, o painel mostra só
-- as obras em que alguma delas é autora, e não a do programa inteiro. A pessoa chega ao código da CAPES pela ponte das
-- pessoas (`ponte_pessoa_ri`), pelo nome dela no RI; quem não está na ponte não traz obra, e nenhum nome é ligado por
-- semelhança (decisão 2). `nomes` são os nomes do RI, com as grafias fundidas; a comparação ignora caixa e espaços nas
-- pontas. Até 50 nomes. Mesma página de 20 e mesmo filtro de tipo de `producao_do_programa`; `pessoas` diz quais
-- nomes pedidos a ponte achou, e a autoria é a da declaração com mais autores. O código da pessoa não sai.
create or replace function producao_das_pessoas(nomes text[], tipo text default null, pagina int default 0)
returns json
language sql stable
set search_path = public
as $$
  with pedidos as (
    select distinct lower(btrim(x)) as chave from unnest(producao_das_pessoas.nomes[1:50]) x where btrim(x) <> ''
  ), pessoas as (
    select s.pessoa_capes, s.nome_ri from ponte_pessoa_ri s join pedidos p on p.chave = lower(btrim(s.nome_ri))
  ), decl as (
    select distinct d.id, d.obra_id, d.ano_base, d.glosada
    from pessoas ps
    join producao_autor a on a.pessoa_capes = ps.pessoa_capes
    join producao_declaracao d on d.id = a.declaracao_id
  ), deste as (
    select obra_id, min(ano_base) as ano, bool_and(glosada) as glosada from decl group by obra_id
  ), lista as (
    select s.*, o.tipo, o.titulo, o.doi, o.veiculo, o.declaracoes
    from deste s join producao_obra o on o.id = s.obra_id
  ), filtrada as (
    select l.*, regexp_replace(l.titulo, '^[^[:alnum:]]+', '') as ordem from lista l
    where producao_das_pessoas.tipo is null or l.tipo = producao_das_pessoas.tipo
  ), pagina as (
    select f.*, (select d.id from decl d where d.obra_id = f.obra_id
                 order by (select count(*) from producao_autor x where x.declaracao_id = d.id) desc, d.id limit 1) as completa
    from (select * from filtrada order by ano desc, ordem, obra_id
          limit 20 offset 20 * greatest(least(producao_das_pessoas.pagina, 500), 0)) f
  )
  select json_build_object(
    'sha256_pos', (select sha256_pos from producao_meta),
    'sha256_lotes', (select sha256_lotes from producao_meta),
    'nome', null,
    'pessoas', coalesce((select json_agg(distinct nome_ri) from pessoas), '[]'::json),
    'total', (select count(*) from lista),
    'filtradas', (select count(*) from filtrada),
    'anos', (select json_build_array(min(ano), max(ano)) from lista),
    'por_tipo', coalesce((select json_object_agg(t.tipo, t.n) from (select l.tipo, count(*) as n from lista l group by 1) t), '{}'::json),
    'obras', coalesce((
      select json_agg(json_build_object(
        'id', p.obra_id, 'tipo', p.tipo, 'titulo', p.titulo, 'doi', p.doi, 'veiculo', p.veiculo, 'ano', p.ano,
        'glosada', p.glosada, 'declaracoes', p.declaracoes, 'openalex', producao_openalex_da(p.obra_id),
        'declarada_por', (select json_agg(distinct jsonb_build_object('codigo', d.programa, 'nome', pg.nome, 'ano', d.ano_base))
                          from producao_declaracao d left join producao_programa pg on pg.codigo = d.programa
                          where d.obra_id = p.obra_id),
        'autores', producao_autores_da(p.completa))
        order by p.ano desc, p.ordem, p.obra_id)
      from pagina p), '[]'::json)
  );
$$;
grant execute on function producao_das_pessoas(text[], text, int) to anon, authenticated;

-- Indicadores da produção declarada (17/12/2026, pedido do dono): a aba "Indicadores" do painel. Serve às duas listas
-- acima: `codigos` são os programas da CAPES (como em `producao_do_programa`, até 100), `nomes` as pessoas do recorte pela ponte
-- (como em `producao_das_pessoas`, até 50). Só contagens e as 10 obras mais citadas: nenhuma contagem por pessoa
-- (não é ranking de pessoas) e nenhum código de pessoa na resposta (decisão 6).
--
-- Cada obra conta uma vez, no primeiro ano-base em que estes programas (ou estas pessoas) a declararam, para o total
-- bater com o da lista. Os papéis são os das declarações consideradas, e `autores` é a média da declaração com mais
-- autores de cada obra. O periódico sai sem o ISSN e sem o suporte ("(ONLINE)", "(PRINT)"), que contavam a mesma
-- revista mais de uma vez; o lugar entre parênteses fica, porque separa revistas homônimas.
create or replace function producao_indicadores(codigos text[] default null, nomes text[] default null)
returns json
language sql stable
set search_path = public
-- Os 84 programas juntos são 99 mil declarações e 324 mil autorias. Com os 3,5 MB de memória do banco e laço aninhado
-- a consulta passava dos 3 s do papel anônimo; com hash em memória, não (medido em produção, 17/12/2026).
set work_mem = '32MB'
set enable_nestloop = off
as $$
  with pessoas as (
    select s.pessoa_capes, s.nome_ri from ponte_pessoa_ri s
    where lower(btrim(s.nome_ri)) in (select lower(btrim(x)) from unnest(producao_indicadores.nomes[1:50]) x where btrim(x) <> '')
  ), decl as materialized (
    select d.id, d.obra_id, d.ano_base, d.glosada from producao_declaracao d
    where d.programa = any (producao_indicadores.codigos[1:100])
    union
    select d.id, d.obra_id, d.ano_base, d.glosada from pessoas ps
    join producao_autor a on a.pessoa_capes = ps.pessoa_capes
    join producao_declaracao d on d.id = a.declaracao_id
  ), autoria as (
    select a.declaracao_id, count(*) as autores,
           bool_or(btrim(a.tipo) = 'DOCENTE') as docente, bool_or(btrim(a.tipo) = 'DISCENTE') as discente,
           bool_or(btrim(a.tipo) = 'EGRESSO') as egresso, bool_or(btrim(a.tipo) = 'PÓS-DOC') as posdoc,
           bool_or(btrim(a.tipo) = 'PARTICIPANTE EXTERNO') as externo
    from producao_autor a where a.declaracao_id in (select id from decl)
    group by a.declaracao_id
  ), deste as (
    select d.obra_id, min(d.ano_base) as ano, bool_and(d.glosada) as glosada, max(a.autores) as autores,
           coalesce(bool_or(a.docente), false) as docente, coalesce(bool_or(a.discente), false) as discente,
           coalesce(bool_or(a.egresso), false) as egresso, coalesce(bool_or(a.posdoc), false) as posdoc,
           coalesce(bool_or(a.externo), false) as externo
    from decl d left join autoria a on a.declaracao_id = d.id
    group by d.obra_id
  ), lista as materialized (
    select s.*, o.tipo, o.titulo, coalesce(o.doi, x.doi) as doi, coalesce(nullif(btrim(o.idioma), ''), '-') as idioma, o.programas,
           case when o.tipo = 'artigo' then o.veiculo end as veiculo,
           x.obra_id is not null as achada, x.citacoes, x.acesso, x.retratado, x.coletado_em
    from deste s join producao_obra o on o.id = s.obra_id
    left join producao_openalex x on x.obra_id = s.obra_id
  ), programas as (
    select d.programa as codigo, count(distinct d.obra_id) as obras
    from producao_declaracao d where d.obra_id in (select obra_id from deste) group by d.programa
  ), periodicos as (
    -- A limpeza do nome roda uma vez por grafia, e não por obra; o `offset 0` impede o planejador de descer o filtro.
    select nome, sum(obras)::int as obras from (
      select nullif(btrim(regexp_replace(regexp_replace(regexp_replace(veiculo,
               '^\s*\([0-9]{4}-?[0-9]{3}[0-9X]\)\s*', '', 'i'),
               '\s*\((online|on[ -]line|print|impresso|internet|testo stampato|cd-rom)\)\s*$', '', 'i'),
               '\s*\.\s*(online|on[ -]line|print|impresso)\)\s*$', ')', 'i')), '') as nome, v.obras
      from (select veiculo, count(*) as obras from lista where veiculo is not null group by veiculo offset 0) v
    ) g where nome is not null group by nome
  )
  select json_build_object(
    'sha256_pos', (select sha256_pos from producao_meta),
    'sha256_lotes', (select sha256_lotes from producao_meta),
    'pessoas', coalesce((select json_agg(distinct nome_ri) from pessoas), '[]'::json),
    'total', (select count(*) from lista),
    'glosadas', (select count(*) from lista where glosada),
    'com_doi', (select count(*) from lista where doi is not null),
    'autores', (select round(avg(autores), 1)::float from lista),
    'varios_programas', (select count(*) from lista where programas > 1),
    'ligadas_tese', (select count(distinct d.obra_id) from decl d join producao_vinculo_tese v on v.declaracao_id = d.id),
    'papeis', (select json_build_object(
      'docente', count(*) filter (where docente), 'discente', count(*) filter (where discente), 'egresso', count(*) filter (where egresso),
      'posdoc', count(*) filter (where posdoc), 'externo', count(*) filter (where externo)) from lista),
    'anos', coalesce((select json_agg(json_build_object('ano', t.ano, 'artigo', t.artigo, 'anais', t.anais, 'livro', t.livro,
        'capitulo', t.capitulo, 'formacao', t.formacao, 'externo', t.externo) order by t.ano)
      from (select ano, count(*) filter (where tipo = 'artigo') as artigo, count(*) filter (where tipo = 'anais') as anais,
                   count(*) filter (where tipo = 'livro') as livro, count(*) filter (where tipo = 'capitulo') as capitulo,
                   count(*) filter (where discente or egresso) as formacao, count(*) filter (where externo) as externo
            from lista group by ano) t), '[]'::json),
    'idiomas', coalesce((select json_object_agg(t.idioma, t.n) from (select idioma, count(*) as n from lista group by idioma) t), '{}'::json),
    'periodicos', (select count(*) from periodicos),
    'periodicos_top', coalesce((select json_agg(json_build_object('nome', t.nome, 'obras', t.obras) order by t.obras desc, t.nome)
      from (select * from periodicos order by obras desc, nome limit 10) t), '[]'::json),
    'programas', (select count(*) from programas),
    'programas_top', coalesce((select json_agg(json_build_object('codigo', t.codigo, 'nome', pg.nome, 'obras', t.obras) order by t.obras desc, t.codigo)
      from (select * from programas order by obras desc, codigo limit 10) t left join producao_programa pg on pg.codigo = t.codigo), '[]'::json),
    'openalex', (select json_build_object(
        'obras', count(*), 'em', max(coletado_em), 'citacoes', coalesce(sum(citacoes), 0),
        'mediana', percentile_cont(0.5) within group (order by citacoes), 'retratadas', count(*) filter (where retratado),
        'faixas', json_build_array(count(*) filter (where citacoes = 0), count(*) filter (where citacoes between 1 and 4),
          count(*) filter (where citacoes between 5 and 9), count(*) filter (where citacoes between 10 and 49), count(*) filter (where citacoes >= 50)),
        'acesso', coalesce((select json_object_agg(t.acesso, t.n) from (select coalesce(acesso, '-') as acesso, count(*) as n from lista where achada group by 1) t), '{}'::json))
      from lista where achada),
    'citadas', coalesce((select json_agg(json_build_object('id', t.obra_id, 'titulo', t.titulo, 'tipo', t.tipo, 'ano', t.ano, 'doi', t.doi, 'citacoes', t.citacoes)
        order by t.citacoes desc, t.titulo)
      from (select * from lista where citacoes > 0 order by citacoes desc, titulo limit 10) t), '[]'::json)
  );
$$;
grant execute on function producao_indicadores(text[], text[]) to anon, authenticated;
