-- Iniciação científica e trabalhos de evento nas consultas do UFSCão (ADR 008). Depende de schema.sql.
--
-- **Não é preciso aplicar à mão:** `npm run indice:carregar` executa este arquivo e enche as tabelas na mesma
-- transação. Uma view vazia no dicionário faria o UFSCão responder "zero" com cara de resposta certa.
-- Idempotente: reaplicar não muda nada.
--
-- Tabelas próprias, e não linhas em `registro`: tudo o que conta obra, pessoa, orientação, rede ou coleção no
-- índice parte de `registro` e `documento`, e continua só com teses, dissertações e TCCs sem precisar filtrar.
-- A unidade aqui é o trabalho (a coleta já descarta o depósito em dobro).

create table if not exists trabalho_extra (
  id int primary key,
  titulo text not null,
  resumo text,
  resumo_utilizavel boolean not null default false,
  tipo text not null check (tipo in ('Iniciação Científica', 'Trabalho em Evento')),
  colecao text not null,
  ano int,
  palavras_chave text,                     -- separadas por '; ', em minúsculas e sem acento
  url text,
  -- As palavras-chave entram no mesmo vetor; quem busca também procura pela forma sem acento.
  tsv tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(titulo, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(palavras_chave, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(resumo, '')), 'B')
  ) stored
);
create index if not exists trabalho_extra_tsv_idx on trabalho_extra using gin (tsv);

create table if not exists trabalho_extra_pessoa (
  trabalho_id int not null references trabalho_extra(id) on delete cascade,
  ordem int not null,
  nome text not null,
  papel text not null check (papel in ('Autor', 'Orientador', 'Co-orientador')),
  nome_tokens text[] generated always as (tokens_de_nome(nome)) stored,
  primary key (trabalho_id, ordem)
);
create index if not exists trabalho_extra_pessoa_tokens_idx on trabalho_extra_pessoa using gin (nome_tokens);

-- No Supabase, tabela nova em `public` nasce com todos os privilégios para `anon`.
revoke all on trabalho_extra, trabalho_extra_pessoa from anon, authenticated;
grant select on trabalho_extra, trabalho_extra_pessoa to anon, authenticated;
alter table trabalho_extra enable row level security;
alter table trabalho_extra_pessoa enable row level security;
drop policy if exists leitura_publica on trabalho_extra;
drop policy if exists leitura_publica on trabalho_extra_pessoa;
create policy leitura_publica on trabalho_extra for select to anon, authenticated using (true);
create policy leitura_publica on trabalho_extra_pessoa for select to anon, authenticated using (true);

create or replace view consulta.iniciacao_cientifica_e_eventos as
  select id as trabalho_id, titulo, tipo, colecao, ano,
         coalesce(string_to_array(palavras_chave, '; '), '{}') as palavras_chave, url, resumo_utilizavel
  from trabalho_extra;
create or replace view consulta.iniciacao_cientifica_e_eventos_pessoas as
  select p.trabalho_id, p.nome, p.papel, p.nome_tokens, t.titulo, t.tipo, t.colecao, t.ano
  from trabalho_extra_pessoa p join trabalho_extra t on t.id = p.trabalho_id;

comment on view consulta.iniciacao_cientifica_e_eventos is 'Conjunto À PARTE do acervo: uma linha por trabalho de iniciação científica ou publicado em anais de evento da UFSC. Nenhuma outra view os inclui (acervo, obras, registros, pessoas, colecoes, orientacoes só têm teses, dissertações e TCCs). Nunca some os dois conjuntos: informe-os em separado.';
comment on view consulta.iniciacao_cientifica_e_eventos_pessoas is 'Pessoas dos trabalhos de iniciação científica e de evento, uma linha por trabalho, nome e papel. Nomes como no repositório, SEM unificação de grafias e sem pessoa_id. Contar trabalhos: count(distinct trabalho_id). Para achar alguém: where nome_tokens @> tokens_de_nome(''nome buscado'').';
do $$
declare v record;
begin
  for v in select * from (values
    ('trabalho_id', 'Identificador do trabalho neste conjunto; não é documento_id nem registro_id.'),
    ('titulo', 'Título do trabalho.'),
    ('tipo', 'Iniciação Científica ou Trabalho em Evento.'),
    ('colecao', '"Iniciação Científica: <departamento ou área>" ou "Evento: <nome da série>".'),
    ('ano', 'Ano da edição. O último ano está em coleta.'),
    ('palavras_chave', 'Lista em minúsculas e sem acento. Para contar por termo: cross join unnest(palavras_chave) as termo.'),
    ('url', 'Endereço no repositório institucional da UFSC.'),
    ('resumo_utilizavel', 'Verdadeiro quando há resumo com 200 caracteres ou mais.'),
    ('nome', 'Nome como catalogado ("Sobrenome, Prenomes"), sem unificação de grafias.'),
    ('papel', 'Autor, Orientador ou Co-orientador. Orientação de iniciação científica não é de tese, dissertação nem TCC.'),
    ('nome_tokens', 'Tokens do nome sem acento e sem partículas: nome_tokens @> tokens_de_nome(''patricia de sa freire'').')
  ) as t(coluna, descricao) loop
    if exists (select 1 from pg_attribute where attrelid = 'consulta.iniciacao_cientifica_e_eventos'::regclass and attname = v.coluna) then
      execute format('comment on column consulta.iniciacao_cientifica_e_eventos.%I is %L', v.coluna, v.descricao);
    end if;
    if exists (select 1 from pg_attribute where attrelid = 'consulta.iniciacao_cientifica_e_eventos_pessoas'::regclass and attname = v.coluna) then
      execute format('comment on column consulta.iniciacao_cientifica_e_eventos_pessoas.%I is %L', v.coluna, v.descricao);
    end if;
  end loop;
end $$;
grant select on consulta.iniciacao_cientifica_e_eventos, consulta.iniciacao_cientifica_e_eventos_pessoas to consulta_leitor;

-- O irmão de `panorama_tematico` para este conjunto: mesmos grupos e filtros, total exato e amostra.
-- Só pelos termos: não há vetor destes trabalhos.
create or replace function panorama_extras(grupos jsonb, amostra int default 8, colecao_filtro text default null,
                                           ano_min int default null, ano_max int default null)
returns json
language sql stable
set search_path = public, extensions
as $$
  with sem_acentos as (
    select jsonb_agg(case when jsonb_typeof(g.valor) = 'array'
                          then (select jsonb_agg(sem_acento(t)) from jsonb_array_elements_text(g.valor) t) else '[]' end order by g.ordem) as grupos
    from jsonb_array_elements(case when jsonb_typeof(panorama_extras.grupos) = 'array' then panorama_extras.grupos else '[]' end) with ordinality as g(valor, ordem)
  ),
  parametros as materialized (
    -- As palavras-chave vêm sem acento da coleta: a segunda metade é a que as alcança.
    select consulta_por_grupos(panorama_extras.grupos) || consulta_por_grupos(coalesce((select s.grupos from sem_acentos s), '[]')) as q,
           least(greatest(coalesce(amostra, 8), 1), 30) as n
  ),
  achados as materialized (
    select t.id, t.tipo, t.colecao, t.ano, t.resumo_utilizavel, ts_rank(t.tsv, p.q) as aderencia
    from trabalho_extra t, parametros p
    where t.tsv @@ p.q
      and (colecao_filtro is null or sem_acento(t.colecao) like '%' || sem_acento(colecao_filtro) || '%')
      and (panorama_extras.ano_min is null or t.ano >= panorama_extras.ano_min)
      and (panorama_extras.ano_max is null or t.ano <= panorama_extras.ano_max)
  ),
  -- Um de cada coleção antes do segundo de qualquer uma: sem isso, um evento grande toma a amostra inteira.
  escolhidos as (
    select a.* from (select a.*, row_number() over (partition by colecao order by aderencia desc, id) as posicao from achados a) a
    order by posicao, aderencia desc, id limit (select n from parametros)
  )
  select json_build_object(
    'consulta', (select q::text from parametros),
    'trabalhos', (select count(*) from achados),
    'trabalhos_sem_resumo', (select count(*) from achados where not resumo_utilizavel),
    'por_tipo', (select json_agg(json_build_array(tipo, n) order by n desc) from (select tipo, count(*) n from achados group by 1) x),
    'por_ano', (select json_agg(json_build_array(ano, n) order by ano) from (select ano, count(*) n from achados where ano is not null group by 1) x),
    'por_colecao', (select json_agg(json_build_array(colecao, n) order by n desc, colecao) from (select colecao, count(*) n from achados group by 1 order by 2 desc, 1 limit 10) x),
    'amostra', (select json_agg(json_build_object(
        'documento_id', 'extra:' || t.id, 'titulo', t.titulo, 'ano', t.ano, 'colecao', t.colecao, 'nivel', t.tipo, 'url', t.url,
        'aderencia', round(e.aderencia::numeric, 4), 'origem', 'texto',
        'autores', (select json_agg(p.nome order by p.ordem) from trabalho_extra_pessoa p where p.trabalho_id = t.id and p.papel = 'Autor'),
        'orientador', (select string_agg(p.nome, '; ' order by p.ordem) from trabalho_extra_pessoa p where p.trabalho_id = t.id and p.papel = 'Orientador'),
        'palavras_chave', string_to_array(t.palavras_chave, '; '),
        'trecho', case when t.resumo_utilizavel then ts_headline('portuguese', t.resumo, (select q from parametros),
            'StartSel="", StopSel="", MaxFragments=2, MaxWords=45, MinWords=20, FragmentDelimiter=" … "') end
      ) order by e.posicao, e.aderencia desc, e.id) from escolhidos e join trabalho_extra t on t.id = e.id)
  );
$$;
grant execute on function panorama_extras(jsonb, int, text, int, int) to anon, authenticated;
