/**
 * Confere o índice depois da carga — o passo que transforma "o job rodou" em
 * "o índice responde".
 *
 *   SUPABASE_DB_URL=... node scripts/indice-conferir.mjs
 *
 * Existe porque as duas cargas falham de jeitos diferentes. A por `COPY` é
 * transacional: ou troca tudo, ou não troca nada. A por HTTPS não é — os lotes
 * entram um a um, e uma queda no meio deixa o banco parcial. Em qualquer dos
 * casos, `indice:enriquecer` e `indice:embeddings` rodam depois do carimbo e
 * podem falhar sozinhos, deixando um índice que existe e responde errado.
 *
 * Aqui nada é reparado: o programa só olha e sai com código 1 quando o que
 * encontra não serve. Numa rotina automática, falhar alto é melhor do que
 * seguir com um acervo pela metade.
 */
import { Client } from 'pg';
import { conferirProducao } from './indice-conferir-producao.mjs';

/**
 * `--esquema` confere só se o banco aceita o que a carga vai mandar, e sai. Roda
 * antes de derivar: descobrir no meio do COPY que falta uma coluna custa os três
 * minutos da derivação, e a mensagem do Postgres (42703) não diz o que fazer.
 */
const soEsquema = process.argv.includes('--esquema');

/** Colunas que a carga escreve e que entraram depois da primeira versão do índice. */
const COLUNAS_ESPERADAS = [
  ['indice_meta', 'sha256_lotes', "alter table indice_meta add column sha256_lotes text not null default ''"],
];

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error('Defina SUPABASE_DB_URL.');
  process.exit(1);
}

/** Abaixo disto o acervo está claramente truncado, não apenas menor. */
const MINIMO_REGISTROS = 50000;
/**
 * Quanto do acervo precisa ter vetor para a busca por significado valer.
 *
 * O denominador é o acervo inteiro, não só quem tem resumo: `indice:embeddings`
 * vetoriza toda obra, caindo no título quando não há resumo — um título também
 * situa a obra no espaço semântico, pior do que um resumo mas melhor do que nada.
 * Dividir por `com_resumo` deu 115,3% na primeira execução da rotina: passou na
 * checagem, e não queria dizer nada.
 */
const COBERTURA_VETOR_MINIMA = 0.9;

const cliente = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
const problemas = [];
const limpo = (v) => String(v ?? '').replace(/postgresql:\/\/[^\s]+/g, 'postgresql://…');

/**
 * Onde a conexão está tentando chegar, sem a senha.
 *
 * Existe porque "password authentication failed for user X" não diz se o X veio
 * da string que se pretendia usar. O Supabase oferece duas conexões — a direta
 * (`postgres@db.<ref>.supabase.co`) e o pooler em sessão
 * (`postgres.<ref>@...pooler...`) —, e de fora do log é impossível saber qual
 * está no segredo. Adivinhar custou três execuções; isto responde na primeira.
 *
 * A senha nunca é impressa, nem o comprimento dela: só host, porta, banco e
 * usuário, que são os três campos que distinguem uma conexão da outra.
 */
function paraOndeAponta(u) {
  try {
    const { hostname, port, username, pathname } = new URL(u);
    return `host=${hostname} porta=${port || '5432'} banco=${pathname.slice(1) || '?'} usuário=${decodeURIComponent(username) || '(vazio)'}`;
  } catch {
    return 'a string de conexão não é uma URL válida (senha com caractere especial precisa de codificação: @ vira %40)';
  }
}

try {
  await cliente.connect();

  const faltando = [];
  for (const [tabela, coluna, remedio] of COLUNAS_ESPERADAS) {
    const { rows } = await cliente.query(
      'select 1 from information_schema.columns where table_name = $1 and column_name = $2',
      [tabela, coluna],
    );
    if (!rows.length) faltando.push(`${tabela}.${coluna} não existe. Aplique:  ${remedio}`);
  }
  if (faltando.length) {
    console.error('O esquema do banco está atrás do que a carga escreve:');
    for (const f of faltando) console.error(`  - ${f}`);
    process.exit(1);
  }
  if (soEsquema) {
    console.log('Esquema compatível com a carga.');
    await cliente.end();
    process.exit(0);
  }

  const { rows: [meta] } = await cliente.query(
    'select base_version, sha256_lotes, gerado_em, registros, documentos from indice_meta',
  );
  // Carga interrompida deixa as tabelas parciais e `indice_meta` vazia, de
  // propósito: sem o carimbo, a aplicação trata o índice como indisponível.
  if (!meta) {
    console.error('indice_meta vazia: a carga não chegou ao fim.');
    process.exit(1);
  }

  const { rows: [c] } = await cliente.query(`
    select
      (select count(*) from registro) as registros,
      (select count(*) from documento) as documentos,
      (select count(*) from documento where resumo_utilizavel) as com_resumo,
      (select count(*) from documento_embedding) as vetores,
      (select count(*) from pessoa) as pessoas,
      (select count(*) from termo_perfil) as termos,
      (select count(*) from rede_metrica) as rede
  `);

  console.log(`base_version ${meta.base_version}  ·  gerado em ${new Date(meta.gerado_em).toISOString()}`);
  for (const [k, v] of Object.entries(c)) console.log(`  ${k.padEnd(12)} ${Number(v).toLocaleString('pt-BR')}`);

  // O carimbo tem que descrever o que está nas tabelas.
  if (Number(c.registros) !== Number(meta.registros)) problemas.push(`indice_meta diz ${meta.registros} registros, e há ${c.registros}`);
  if (Number(c.documentos) !== Number(meta.documentos)) problemas.push(`indice_meta diz ${meta.documentos} documentos, e há ${c.documentos}`);
  if (Number(c.registros) < MINIMO_REGISTROS) problemas.push(`só ${c.registros} registros: acervo truncado`);

  // O enriquecimento roda depois do carimbo e pode falhar sozinho.
  if (Number(c.pessoas) === 0) problemas.push('nenhuma pessoa: a carga de pessoas não entrou');
  if (Number(c.termos) === 0) problemas.push('termo_perfil vazio: `indice:enriquecer` não rodou ou falhou');
  if (Number(c.rede) === 0) problemas.push('rede_metrica vazia: `indice:enriquecer` não rodou ou falhou');

  const cobertura = Number(c.documentos) ? Number(c.vetores) / Number(c.documentos) : 0;
  console.log(`  cobertura de vetor   ${(cobertura * 100).toFixed(1)}%`);
  if (cobertura < COBERTURA_VETOR_MINIMA) {
    problemas.push(`só ${(cobertura * 100).toFixed(1)}% das obras têm vetor: a busca por significado fica cega no resto`);
  }
  // Vetor a mais é vetor órfão: a chave estrangeira impede que sobreviva a uma
  // carga limpa, mas a carga incremental escreve sem apagar e pode deixar resto.
  if (Number(c.vetores) > Number(c.documentos)) {
    problemas.push(`${c.vetores} vetores para ${c.documentos} obras: há vetor sem obra correspondente`);
  }

  // Recorte servido pelo índice (ADR 005, `recorte.sql`). Opcional até ser
  // aplicado; instalado, um espelho vazio ou velho serviria registros de outra
  // base sob o carimbo novo, e a checagem de idade no navegador não veria.
  const { rows: [{ instalado }] } = await cliente.query(
    "select to_regclass('public.registro_publicado') is not null and to_regclass('public.registro_publicado_chave') is not null as instalado",
  );
  if (!instalado) {
    console.log('  recorte pelo índice  não instalado (indice/recorte.sql não aplicado)');
  } else {
    const { rows: [r] } = await cliente.query(`
      select
        (select count(*) from registro_publicado) as publicados,
        (select count(*) from registro_publicado_chave) as chaves,
        (select count(*) from registro_publicado_chave k
          where not exists (select 1 from registro_publicado p where p.catalogo = k.catalogo and p.posicao = k.posicao)) as orfas
    `);
    console.log(`  registro_publicado   ${Number(r.publicados).toLocaleString('pt-BR')}`);
    console.log(`  chaves do recorte    ${Number(r.chaves).toLocaleString('pt-BR')}`);
    // O espelho tem todo registro publicado; `registro` pula os sem título. Menos que ele é carga pela metade.
    if (Number(r.publicados) < Number(c.registros)) problemas.push(`registro_publicado tem ${r.publicados} registros, menos que os ${c.registros} do índice: carga do recorte incompleta`);
    if (Number(r.chaves) === 0) problemas.push('registro_publicado_chave vazia: nenhum recorte encontraria registros');
    if (Number(r.orfas) > 0) problemas.push(`${r.orfas} chaves do recorte apontam para registro que não está no espelho`);
    // E a função que o navegador chama precisa responder, com o carimbo da base atual.
    const { rows: [k] } = await cliente.query('select campo, chave from registro_publicado_chave limit 1');
    if (k) {
      const t = Date.now();
      const { rows: [{ resposta }] } = await cliente.query(
        'select registros_do_recorte($1::jsonb, 5000) as resposta', [JSON.stringify({ [k.campo]: [k.chave] })],
      );
      const { rows: [carimbo] } = await cliente.query('select sha256_pos from indice_meta');
      console.log(`  registros_do_recorte ${resposta?.registros?.length ?? 0} registros para ${k.campo} "${k.chave}" em ${Date.now() - t} ms`);
      if (!resposta?.registros?.length) problemas.push(`registros_do_recorte não achou nada para ${k.campo} "${k.chave}", que está nas chaves`);
      if (resposta?.sha256_pos !== carimbo?.sha256_pos) problemas.push('registros_do_recorte devolve um carimbo diferente de indice_meta');
    }
  }

  // Busca servida pelo índice (ADR 006, `busca.sql`). O carimbo é do próprio
  // espelho e precisa ser o desta carga: diferente de `indice_meta`, o
  // navegador recusaria todas as respostas e a busca nunca sairia do catálogo.
  const { rows: [{ buscaInstalada }] } = await cliente.query(
    "select to_regclass('public.busca_item') is not null and to_regclass('public.busca_meta') is not null as \"buscaInstalada\"",
  );
  if (!buscaInstalada) {
    console.log('  busca pelo índice    não instalada (indice/busca.sql não aplicado)');
  } else {
    const { rows: [b] } = await cliente.query(`
      select
        (select count(*) from busca_item) as itens,
        (select count(*) from busca_colecao) as colecoes,
        (select itens from busca_meta) as itens_meta,
        (select b.sha256_pos = i.sha256_pos and b.sha256_tcc = i.sha256_tcc and b.sha256_lotes is not distinct from i.sha256_lotes
           from busca_meta b, indice_meta i) as carimbo_confere
    `);
    console.log(`  itens da busca       ${Number(b.itens).toLocaleString('pt-BR')}`);
    if (!Number(b.itens)) problemas.push('busca_item vazia: a busca pelo índice não acharia nada');
    if (Number(b.itens) !== Number(b.itens_meta)) problemas.push(`busca_item tem ${b.itens} itens e busca_meta diz ${b.itens_meta}: carga da busca incompleta`);
    if (!Number(b.colecoes)) problemas.push('busca_colecao vazia');
    if (b.carimbo_confere !== true) problemas.push('busca_meta tem carimbo diferente de indice_meta: o navegador recusaria a busca pelo índice');
    const t = Date.now();
    const { rows: [{ resposta }] } = await cliente.query(`select busca_no_acervo(array['educacao'], 50) as resposta`);
    console.log(`  busca_no_acervo      ${resposta?.itens?.length ?? 0} itens para "educacao" em ${Date.now() - t} ms`);
    if (!resposta?.itens?.length) problemas.push('busca_no_acervo não achou nada para "educacao"');
  }

  // Produção declarada à CAPES (ADR 007, `producao.sql`), pela mesma regra.
  const producao = await conferirProducao(cliente);
  for (const l of producao.linhas) console.log(`  ${l}`);
  problemas.push(...producao.problemas);

  // Iniciação científica e eventos (ADR 008, `extras.sql`): a carga cria as tabelas, então faltar é falha.
  const { rows: [{ extrasInstalados }] } = await cliente.query("select to_regclass('public.trabalho_extra') is not null as \"extrasInstalados\"");
  if (!extrasInstalados) problemas.push('trabalho_extra não existe: a carga não aplicou indice/extras.sql');
  else {
    const { rows: [x] } = await cliente.query(`
      select (select count(*) from trabalho_extra) as trabalhos,
             (select count(*) from trabalho_extra t where not exists (select 1 from trabalho_extra_pessoa p where p.trabalho_id = t.id)) as sem_pessoa,
             panorama_extras('[["sustentabilidade","sustentável"]]'::jsonb, 5) as p`);
    console.log(`  inic. cient./eventos ${Number(x.trabalhos).toLocaleString('pt-BR')} (à parte), ${x.p?.trabalhos ?? 0} sobre sustentabilidade`);
    if (!Number(x.trabalhos)) problemas.push('trabalho_extra vazia: o UFSCão diria que não há iniciação científica nem eventos');
    if (Number(x.sem_pessoa)) problemas.push(`${x.sem_pessoa} trabalhos de trabalho_extra sem pessoa: carga incompleta`);
    if (!Number(x.p?.trabalhos)) problemas.push('panorama_extras não achou nada sobre sustentabilidade');
  }

  // Contar não basta: as funções que a tela chama precisam responder.
  const t = Date.now();
  const { rows: [{ panorama }] } = await cliente.query(
    `select panorama_tematico('[["empreendedorismo"],["feminino","mulheres"]]'::jsonb, 5) as panorama`,
  );
  const obras = Number(panorama?.obras ?? 0);
  console.log(`  panorama_tematico    ${obras} obras em ${Date.now() - t} ms`);
  if (!obras) problemas.push('panorama_tematico não achou nada num tema que existe no acervo');

  const { rows: [{ lista }] } = await cliente.query(
    `select obras_do_tema('[["empreendedorismo"],["feminino","mulheres"]]'::jsonb) as lista`,
  );
  if (Number(lista?.obras ?? 0) !== obras) {
    problemas.push(`obras_do_tema conta ${lista?.obras}, panorama_tematico conta ${obras}: as duas precisam ver o mesmo recorte`);
  }
} catch (erro) {
  console.error('Falha ao conferir:', limpo(erro?.message ?? erro));
  // Erro de autenticação ou de rede quase nunca é do banco: é da string. Dizer
  // para onde ela aponta transforma três tentativas às cegas numa correção.
  console.error(`  conexão tentada: ${paraOndeAponta(url)}`);
  if (String(erro?.message ?? '').includes('password authentication failed')) {
    console.error('  Se o usuário acima for "postgres", o segredo tem a conexão DIRETA.');
    console.error('  A rotina precisa do Session pooler: usuário "postgres.<ref>", host "...pooler.supabase.com".');
    console.error('  Se já for "postgres.<ref>", então a string está certa e a senha é que não confere.');
    console.error('  Trocou a senha agora? O pooler leva alguns minutos para recebê-la.');
    console.error('  Espere e repita esta execução antes de trocar a senha de novo.');
  }
  process.exit(1);
} finally {
  await cliente.end().catch(() => {});
}

if (problemas.length) {
  console.error(`\n${problemas.length} problema(s) no índice:`);
  for (const p of problemas) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('\nÍndice conferido: carimbo, contagens, enriquecimento e funções de consulta em ordem.');
