/**
 * Deriva as tabelas da produção intelectual declarada à CAPES (ADR 007, etapa 3).
 *
 *   npm run indice:producao     (depois de indice:derivar, antes da carga)
 *
 * Lê `capes/producao-*`, `detalhe-*`, `autor-*` e `teses-*`, as bases do RI com os lotes da coleta e a
 * planilha de conferência da ponte, e grava em `indice-out/` um CSV por tabela de `indice/producao.sql`,
 * no formato que `indice-carregar` copia (sem cabeçalho, vazio vira \N).
 *
 * - **Obra:** declarações juntas pelo DOI; sem DOI, pelo tipo e pela `identidadeObra` do título, mais o
 *   ISSN no artigo e o título do livro no capítulo (`chaveTitulo`).
 *   Se as declarações sem DOI de um título têm um único DOI entre as irmãs, entram na obra desse DOI.
 *   Depois, o OpenAlex junta as que sobraram repetidas (`juntarRepetidas`), com a planilha
 *   `docs/evidencias/obras-repetidas/conferencia-titulos.csv` decidindo os títulos diferentes.
 * - **DOI:** de `DS_DOI`, senão de `DS_URL_DOI`, em minúsculas. O que não tem a forma `10.xxxx/...` fica fora.
 * - **Ponte:** a mesma de `capes:ponte` (`ligar`), sem os pares que a conferência marcou como `outra`.
 *
 * - **OpenAlex:** o que `openalex:coletar` achou, só para as obras que existem aqui (etapa 5).
 * - **Pessoas:** o código de pessoa da CAPES ligado ao nome dela no RI pelas teses da ponte (`pessoasDoSabemos`),
 *   para o nome do autor abrir a pessoa no Sabemos. Quem não tem tese na ponte entra pelo nome completo, se ele for
 *   de uma pessoa só dos dois lados (`pessoasPeloNome`); quem foi declarado sem código, também (`comCodigoPeloNome`).
 *
 * Nada aqui inventa dado: sem resumo, sem macrotema, sem ecossistema (ADR 007, decisão 7).
 */
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { identidadeObra, semelhanca } from './afericao-padroes.mjs';
import { aplicarColetas, BATCH_FILE } from './collection-batches.mjs';
import { lerDecisoes, lerTesesCapes, ligar, nomeCorrido, nomesConcordam } from './capes-ponte.mjs';

// ------------------------------------------------------------------ regras

const DOI = /10\.\d{4,9}\/[^\s"<>]+/i;

/** O primeiro DOI bem formado entre os campos, em minúsculas e sem pontuação final. */
export function extrairDoi(...campos) {
  for (const c of campos) {
    const m = String(c ?? '').match(DOI);
    if (m) return m[0].replace(/[.,;:)\]]+$/, '').toLowerCase();
  }
  return null;
}

/** Vazio e o '-' que a CAPES usa para "sem valor" viram null. */
export const limpo = (v) => {
  const s = String(v ?? '').trim();
  return s && s !== '-' ? s : null;
};

const SUBTIPOS = { 'ARTIGO EM PERIÓDICO': 'artigo', 'TRABALHO EM ANAIS': 'anais', LIVRO: 'livro' };

/** Livro inteiro é 'livro'; capítulo, prefácio, apresentação, verbete e afins são 'capitulo'. */
export function tipoDaDeclaracao(subtipo, contribuicao) {
  const tipo = SUBTIPOS[String(subtipo).trim()];
  if (!tipo) throw new Error(`Subtipo de produção fora do escopo: "${subtipo}".`);
  if (tipo !== 'livro') return tipo;
  return String(contribuicao ?? '').trim() === 'OBRA COMPLETA' ? 'livro' : 'capitulo';
}

/** O ISSN de `DS_ISSN`, que a CAPES publica como "(0020-7543) NOME DA REVISTA". */
export const extrairIssn = (v) => String(v ?? '').match(/\b(\d{4}-\d{3}[\dX])\b/i)?.[1].toUpperCase() ?? null;

/**
 * Chave da obra quando não há DOI. O artigo leva o ISSN, e o capítulo o título do livro: sem isso,
 * "Apresentação" e "Editorial" de revistas e livros diferentes virariam uma obra só.
 */
export const chaveTitulo = (d) => {
  const extra = { artigo: d.issn, capitulo: identidadeObra(d.livro ?? '') }[d.tipo];
  return `${d.tipo}:${identidadeObra(d.titulo)}${extra ? ` | ${extra}` : ''}`;
};

const maisComum = (valores) => {
  const n = new Map();
  for (const v of valores) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  let melhor = null;
  for (const [v, c] of n) if (melhor === null || c > n.get(melhor)) melhor = v;
  return melhor;
};

/**
 * Id da obra: 16 hex do SHA-256 da chave. A chave por extenso (o título inteiro) como chave primária
 * e estrangeira custava ~35 MB a mais no banco; com 64 bits, colisão entre ~80 mil obras é improvável,
 * e `agruparObras` para se acontecer.
 */
export const idDaObra = (chave) => createHash('sha256').update(chave, 'utf8').digest('hex').slice(0, 16);

/**
 * Dá `obra` (o id) a cada declaração e devolve as obras. As declarações vêm na ordem do id, e o empate
 * do "mais comum" fica com a primeira: a derivação é a mesma em toda execução.
 */
export function agruparObras(declaracoes) {
  const doisPorTitulo = new Map();
  for (const d of declaracoes) {
    const k = chaveTitulo(d);
    const s = doisPorTitulo.get(k) ?? doisPorTitulo.set(k, new Set()).get(k);
    if (d.doi) s.add(d.doi);
  }
  const grupos = new Map();
  for (const d of declaracoes) {
    const dois = doisPorTitulo.get(chaveTitulo(d));
    const doi = d.doi ?? (dois.size === 1 ? [...dois][0] : null);
    const chave = doi ? `doi:${doi}` : chaveTitulo(d);
    (grupos.get(chave) ?? grupos.set(chave, []).get(chave)).push(d);
  }
  const vistos = new Map();
  return [...grupos].map(([chave, ds]) => {
    const id = idDaObra(chave);
    if (vistos.has(id)) throw new Error(`Colisão de id de obra: "${vistos.get(id)}" e "${chave}".`);
    vistos.set(id, chave);
    for (const d of ds) d.obra = id;
    return obra(id, chave, ds);
  });
}

/** Abaixo disto há traduções do título e obras diferentes com o DOI uma da outra: quem decide é a conferência (ADR 007). */
const MESMO_TITULO = 0.85;

/**
 * Junta as obras que o OpenAlex diz serem o mesmo trabalho: a mesma declarada com e sem DOI, com o ISSN impresso e o
 * online, com o livro e a série. O registro em comum não basta, porque há DOI declarado que é de outro trabalho: o
 * tipo tem de ser o mesmo, e o título, parecido. Fica o id de quem tem DOI; sem DOI, o da mais declarada.
 * Muda `obra` nas declarações e devolve as obras. `pares`: linhas de `openalex/producao.json.gz`; `decisoes`: a
 * conferência, por `id com DOI|id sem DOI`, que vale mais que a semelhança. Na decidida `outra`, o DOI declarado é
 * da sem DOI: sai da obra (fica na declaração, como foi dado à CAPES).
 */
export function juntarRepetidas(obras, declaracoes, pares, decisoes = new Map()) {
  const trabalho = new Map(pares.map(([o, w]) => [o, w]));
  const principais = new Map();
  const destino = new Map();
  const ordem = [...obras].sort((a, b) => Number(Boolean(b.doi)) - Number(Boolean(a.doi)) || b.declaracoes - a.declaracoes || (a.id < b.id ? -1 : 1));
  for (const o of ordem) {
    const w = trabalho.get(o.id);
    if (!w) continue;
    const k = `${w}|${o.tipo}`;
    const grupo = principais.get(k) ?? principais.set(k, []).get(k);
    const principal = grupo.find((p) => {
      const decisao = decisoes.get(`${p.id}|${o.id}`)?.decisao;
      return decisao ? decisao === 'mesma' : semelhanca(p.titulo, o.titulo) >= MESMO_TITULO;
    });
    if (principal) destino.set(o.id, principal.id);
    else grupo.push(o);
  }
  const juntas = new Map([...destino.values()].map((id) => [id, []]));
  for (const d of declaracoes) {
    d.obra = destino.get(d.obra) ?? d.obra;
    juntas.get(d.obra)?.push(d);
  }
  const alheio = comDoiAlheio(decisoes);
  return obras.filter((o) => !destino.has(o.id))
    .map((o) => (juntas.has(o.id) ? obra(o.id, o.chave, juntas.get(o.id)) : o))
    .map((o) => (alheio.has(o.id) ? { ...o, doi: null } : o));
}

/** Obras cujo DOI declarado é de outro trabalho, pela conferência: sem o DOI e sem os dados do OpenAlex que vieram dele. */
export const comDoiAlheio = (decisoes) => new Set([...decisoes].filter(([, d]) => d.decisao === 'outra').map(([par]) => par.split('|')[0]));

function obra(id, chave, ds) {
  return {
    id,
    chave,
    tipo: maisComum(ds.map((d) => d.tipo)),
    titulo: maisComum(ds.map((d) => d.titulo)),
    doi: chave.startsWith('doi:') ? chave.slice(4) : null,
    idioma: maisComum(ds.map((d) => d.idioma)),
    veiculo: maisComum(ds.map((d) => d.veiculo)),
    ano_min: Math.min(...ds.map((d) => d.ano)),
    ano_max: Math.max(...ds.map((d) => d.ano)),
    declaracoes: ds.length,
    programas: new Set(ds.map((d) => d.programa)).size,
  };
}

/** A CAPES junta vários ids num campo só, separados por " | ". */
export const ids = (v) => String(v ?? '').split('|').map((s) => s.trim()).filter((s) => /^\d+$/.test(s));

/**
 * Vínculos produção–tese, dos dois lados: a produção diz a tese (`ID_ADD_TRABALHO_CONCLUSAO_CT`) e a tese
 * diz a produção (`ID_ADD_PRODUCAO_VINCULO_CT`). Só entra produção que existe aqui.
 */
export function vinculos(producoes, teses) {
  const existe = new Set(producoes.map((p) => p.id));
  const pares = new Map();
  const marcar = (decl, tese, origem) => {
    if (!existe.has(decl)) return;
    const k = `${decl}|${tese}`;
    const antes = pares.get(k);
    pares.set(k, { declaracao_id: decl, tese_capes_id: tese, origem: antes && antes.origem !== origem ? 'ambas' : origem });
  };
  for (const p of producoes) for (const t of ids(p.vinculo)) marcar(p.id, t, 'producao');
  for (const t of teses) for (const p of ids(t.vinculo)) marcar(p, t.id, 'tese');
  return [...pares.values()];
}

/** Nome de cada programa: o do ano-base mais recente; no empate, o primeiro visto. */
export function nomesDosProgramas(ocorrencias) {
  const nomes = new Map();
  for (const { codigo, nome, ano } of ocorrencias) {
    const n = limpo(nome);
    if (!codigo || !n) continue;
    const antes = nomes.get(codigo);
    if (!antes || ano > antes.ano) nomes.set(codigo, { nome: n, ano });
  }
  return new Map([...nomes].map(([c, { nome }]) => [c, nome]));
}

/**
 * Pessoas da CAPES com o nome delas no RI, só pela ponte das teses (ADR 007, decisão 6): o código do discente
 * da tese chega ao autor do RI que confere com ele, e o do orientador, ao orientador do RI quando ele é o
 * principal. O nome declarado na produção não escolhe ninguém; só trava. Fica de fora a pessoa:
 * - que chega a dois nomes do RI (pontuação e acento não contam: vale a grafia com mais teses);
 * - declarada na produção com um nome que não concorda com o do RI (código trocado na CAPES);
 * - que só chega por par que a conferência marcou com dúvida, ou que não é autora de nenhuma produção.
 * Linhas de `ponte_pessoa_ri`: [código, nome no RI, teses da ponte que levam a ele].
 */
export function pessoasDoSabemos(pontes, autores, decisaoDe = () => null) {
  const nomes = new Map();
  const somar = (pessoa, nome, url) => {
    const id = limpo(pessoa);
    const n = String(nome ?? '').trim();
    if (!id || !n) return;
    const porNome = nomes.get(id) ?? nomes.set(id, new Map()).get(id);
    (porNome.get(n) ?? porNome.set(n, new Set()).get(n)).add(url);
  };
  for (const p of pontes) {
    if (!p.ri || decisaoDe(p) === 'duvida') continue;
    if (p.autorConfere) {
      const doDiscente = (p.ri.autores ?? []).filter((a) => nomesConcordam(a, p.capes.discente));
      if (doDiscente.length === 1) somar(p.capes.discenteId, doDiscente[0], p.ri.url);
    }
    if (p.orientadorPrincipalConfere) somar(p.capes.orientadorId, p.ri.orientador, p.ri.url);
  }
  const declarados = new Map();
  for (const [, , nome, , pessoa] of autores) if (pessoa) (declarados.get(pessoa) ?? declarados.set(pessoa, new Set()).get(pessoa)).add(nome);
  const linhas = [];
  const codigosTrocados = new Set();
  let duasGrafias = 0, travadas = 0;
  for (const [pessoa, porNome] of nomes) {
    const comoDeclarada = declarados.get(pessoa);
    if (!comoDeclarada) continue;
    if (new Set([...porNome.keys()].map(nomeCorrido)).size > 1) { duasGrafias += 1; continue; }
    const [[nome]] = [...porNome].sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b));
    if (![...comoDeclarada].every((d) => nomesConcordam(d, nome))) { travadas += 1; codigosTrocados.add(pessoa); continue; }
    linhas.push([pessoa, nome, new Set([...porNome.values()].flatMap((t) => [...t])).size]);
  }
  return { linhas: linhas.sort(([a], [b]) => Number(a) - Number(b)), duasGrafias, travadas, codigosTrocados };
}

/** Partes do nome que não são iniciais. */
const partesInteiras = (corrido) => corrido.split(' ').filter((p) => p.length > 1).length;

/** Nome corrido → códigos da CAPES declarados com ele. */
function codigosPorNome(autores) {
  const codigos = new Map();
  for (const [, , nome, , pessoa] of autores) {
    if (!pessoa) continue;
    const k = nomeCorrido(nome);
    (codigos.get(k) ?? codigos.set(k, new Set()).get(k)).add(pessoa);
  }
  return codigos;
}

/** Nomes de pessoa das bases do RI: quantos registros cada um tem e se orienta algum. */
export function nomesDoRi(docs) {
  const nomes = new Map();
  const somar = (nome, orienta) => {
    const n = String(nome ?? '').trim();
    if (!n) return;
    const x = nomes.get(n) ?? nomes.set(n, { registros: 0, orienta: false }).get(n);
    x.registros += 1;
    x.orienta ||= orienta;
  };
  for (const d of docs) {
    for (const a of d.autores ?? []) somar(a, false);
    for (const o of [d.orientador, ...(d.co_orientadores ?? [])]) somar(o, true);
  }
  return nomes;
}

/**
 * Pessoas da CAPES sem tese na ponte, ligadas pelo nome COMPLETO (pedido do dono, 25/12/2026): quem só orienta
 * TCC, só coorienta, ou orientou tese depois do último ano do catálogo. Igualdade do nome inteiro, na ordem, nunca semelhança. Nas pessoas que a ponte das teses liga, o nome
 * completo leva à mesma em 98%, e o resto que foi lido é outra grafia dela. Fica de fora:
 * - nome que na CAPES é de dois códigos, ou que no RI já é de outro código pela ponte (homônimos);
 * - nome com menos de três partes, salvo docente da CAPES que orienta no RI;
 * - código que a ponte pegou trocado, ou que foi declarado também com um nome que não concorda.
 * Mesmas linhas de `pessoasDoSabemos`, com 0 teses: é o que diz que a ligação veio do nome.
 */
export function pessoasPeloNome(ponte, autores, nomes) {
  const doRi = new Map();
  for (const [nome, x] of nomes) {
    const k = nomeCorrido(nome);
    const antes = doRi.get(k);
    const melhor = !antes || x.registros > antes.registros || (x.registros === antes.registros && nome < antes.nome);
    doRi.set(k, { nome: melhor ? nome : antes.nome, registros: melhor ? x.registros : antes.registros, orienta: x.orienta || Boolean(antes?.orienta) });
  }
  const ligadas = new Set(ponte.linhas.map(([pessoa]) => pessoa));
  const ocupados = new Set(ponte.linhas.map(([, nome]) => nomeCorrido(nome)));
  const docentes = new Set(), declarados = new Map();
  for (const [, , nome, tipo, pessoa] of autores) {
    if (!pessoa) continue;
    if (tipo === 'DOCENTE') docentes.add(pessoa);
    (declarados.get(pessoa) ?? declarados.set(pessoa, new Set()).get(pessoa)).add(nome);
  }
  const achadas = new Map();
  for (const [k, codigos] of codigosPorNome(autores)) {
    const ri = doRi.get(k);
    if (!ri || codigos.size > 1 || ocupados.has(k)) continue;
    const [pessoa] = codigos;
    if (ligadas.has(pessoa) || ponte.codigosTrocados.has(pessoa)) continue;
    if (partesInteiras(k) < 3 && !(partesInteiras(k) === 2 && docentes.has(pessoa) && ri.orienta)) continue;
    if (![...declarados.get(pessoa)].every((d) => nomesConcordam(d, ri.nome))) continue;
    (achadas.get(pessoa) ?? achadas.set(pessoa, []).get(pessoa)).push(ri.nome);
  }
  // Um código que chega a duas pessoas do RI: nada decide qual.
  return [...achadas].filter(([, n]) => n.length === 1).map(([pessoa, [nome]]) => [pessoa, nome, 0]).sort(([a], [b]) => Number(a) - Number(b));
}

/**
 * A CAPES deixa parte das autorias sem código de pessoa. A que tem o nome completo de uma única pessoa ligada ao
 * Sabemos recebe o código dela; as outras ficam como vieram.
 */
export function comCodigoPeloNome(autores, linhas) {
  const ligadas = new Set(linhas.map(([pessoa]) => pessoa));
  const codigos = codigosPorNome(autores);
  return autores.map((a) => {
    if (a[4]) return a;
    const k = nomeCorrido(a[2]);
    const [pessoa, outra] = codigos.get(k) ?? [];
    return pessoa && !outra && ligadas.has(pessoa) && partesInteiras(k) >= 3 ? a.with(4, pessoa) : a;
  });
}

/** O primeiro código de pessoa preenchido: o mesmo espaço de `ID_PESSOA_ORIENTADOR` das teses. */
const PESSOA = ['ID_PESSOA_DOCENTE', 'ID_PESSOA_DISCENTE', 'ID_PESSOA_POS_DOC', 'ID_PESSOA_EGRESSO', 'ID_PESSOA_PART_EXTERNO'];

// ------------------------------------------------------------------ leitura

const raizApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raizRepo = resolve(raizApp, '..');
const sha256 = (dados) => createHash('sha256').update(dados).digest('hex');

/** Linhas de um conjunto da CAPES, só com as colunas pedidas; anota o hash de cada arquivo lido. */
function lerConjunto(prefixo, colunasPedidas, hashes) {
  const raiz = join(raizRepo, 'capes');
  const linhas = [];
  for (const pasta of readdirSync(raiz).filter((n) => n.startsWith(`${prefixo}-`)).sort()) {
    const quadrienio = pasta.slice(prefixo.length + 1).replace('a', '-');
    for (const nome of readdirSync(join(raiz, pasta)).filter((n) => n.endsWith('.json.gz')).sort()) {
      const bruto = readFileSync(join(raiz, pasta, nome));
      hashes.push(`${pasta}/${nome}:${sha256(bruto)}`);
      const { schema, colunas, linhas: ls } = JSON.parse(gunzipSync(bruto).toString('utf8'));
      const pos = colunasPedidas.map((c) => {
        const i = colunas.indexOf(c);
        // Coluna que só um dos arquivos tem (o livro tem NM_TITULO, o artigo não) fica vazia.
        if (schema !== 1) throw new Error(`${nome}: esquema ${schema}.`);
        return i;
      });
      for (const l of ls) {
        const r = { quadrienio, arquivo: nome };
        colunasPedidas.forEach((c, j) => { r[c] = pos[j] < 0 ? '' : l[pos[j]]; });
        linhas.push(r);
      }
    }
  }
  return linhas;
}

export function lerProducao(hashes) {
  const producao = lerConjunto('producao', ['ID_ADD_PRODUCAO_INTELECTUAL', 'CD_PROGRAMA_IES', 'NM_PROGRAMA_IES', 'AN_BASE', 'NM_PRODUCAO',
    'NM_SUBTIPO_PRODUCAO', 'IN_GLOSA', 'ID_ADD_TRABALHO_CONCLUSAO_CT'], hashes);
  const detalhe = new Map(lerConjunto('detalhe', ['ID_ADD_PRODUCAO_INTELECTUAL', 'DS_DOI', 'DS_URL_DOI', 'DS_ISSN', 'DS_EVENTO',
    'NM_EDITORA', 'NM_TITULO', 'DS_TIPO_CONTRIBUICAO', 'DS_IDIOMA'], hashes).map((d) => [d.ID_ADD_PRODUCAO_INTELECTUAL, d]));

  const declaracoes = producao.map((p) => {
    const d = detalhe.get(p.ID_ADD_PRODUCAO_INTELECTUAL);
    if (!d) throw new Error(`Produção ${p.ID_ADD_PRODUCAO_INTELECTUAL} sem detalhe.`);
    const tipo = tipoDaDeclaracao(p.NM_SUBTIPO_PRODUCAO, d.DS_TIPO_CONTRIBUICAO);
    return {
      id: p.ID_ADD_PRODUCAO_INTELECTUAL,
      programa: p.CD_PROGRAMA_IES,
      programaNome: p.NM_PROGRAMA_IES,
      ano: Number(p.AN_BASE),
      quadrienio: p.quadrienio,
      tipo,
      titulo: p.NM_PRODUCAO.trim(),
      doi: tipo === 'artigo' ? extrairDoi(d.DS_DOI, d.DS_URL_DOI) : null,
      issn: tipo === 'artigo' ? extrairIssn(d.DS_ISSN) : null,
      glosada: p.IN_GLOSA === '1',
      idioma: limpo(d.DS_IDIOMA),
      veiculo: limpo({ artigo: d.DS_ISSN, anais: d.DS_EVENTO, livro: d.NM_EDITORA, capitulo: d.NM_TITULO }[tipo]),
      livro: tipo === 'capitulo' ? limpo(d.NM_TITULO) : null,
      vinculo: p.ID_ADD_TRABALHO_CONCLUSAO_CT,
    };
  });
  const unicos = new Set(declaracoes.map((d) => d.id));
  if (unicos.size !== declaracoes.length) throw new Error(`${declaracoes.length - unicos.size} produção(ões) repetida(s).`);
  // Ordem numérica do id: é ela que decide os empates do "mais comum".
  return declaracoes.sort((a, b) => Number(a.id) - Number(b.id));
}

export function lerAutores(existe, hashes) {
  const autores = [];
  let orfaos = 0;
  for (const a of lerConjunto('autor', ['ID_ADD_PRODUCAO_INTELECTUAL', 'NR_ORDEM', 'NM_AUTOR', 'TP_AUTOR', 'NM_TP_CATEGORIA_DOCENTE', ...PESSOA], hashes)) {
    if (!existe.has(a.ID_ADD_PRODUCAO_INTELECTUAL)) { orfaos += 1; continue; }
    autores.push([a.ID_ADD_PRODUCAO_INTELECTUAL, Number(a.NR_ORDEM), a.NM_AUTOR.trim(), limpo(a.TP_AUTOR) ?? '-',
      PESSOA.map((c) => limpo(a[c])).find(Boolean) ?? null, limpo(a.NM_TP_CATEGORIA_DOCENTE)]);
  }
  const chaves = new Set(autores.map((a) => `${a[0]}|${a[1]}`));
  if (chaves.size !== autores.length) throw new Error(`${autores.length - chaves.size} autor(es) com ordem repetida na mesma produção.`);
  return { autores, orfaos };
}

function lerBases() {
  const ler = (caminho) => { const bruto = readFileSync(caminho); return { docs: JSON.parse(gunzipSync(bruto).toString('utf8')), sha256: sha256(bruto) }; };
  const pos = ler(join(raizRepo, 'base_consolidada_ufsc.json.gz'));
  const tccs = ler(join(raizRepo, 'base_tcc_ufsc.json.gz'));
  const pasta = join(raizRepo, 'coletas');
  const lotes = existsSync(pasta) ? readdirSync(pasta).filter((n) => BATCH_FILE.test(n)).sort().map((n) => ({ nome: n, ...ler(join(pasta, n)) })) : [];
  const { ppg, tcc } = aplicarColetas({ ppg: pos.docs, tcc: tccs.docs }, lotes.map((l) => l.docs));
  // O mesmo valor que `indice-derivar` grava em `indice_meta.sha256_lotes`.
  return { ppg, tcc, shaPos: pos.sha256, shaLotes: sha256(lotes.map((l) => `${l.nome}:${l.sha256}`).join('\n')) };
}

/**
 * Linhas de `producao_openalex`, do arquivo de `openalex:coletar`. Obra que mudou de identidade desde a coleta
 * fica sem par até a próxima; sem arquivo, a tabela sai vazia e o resto da produção segue igual.
 */
export function linhasDoOpenAlex(arquivo, existe) {
  if (!arquivo) return [];
  if (arquivo.schema !== 1) throw new Error(`openalex/producao.json.gz: esquema ${arquivo.schema}.`);
  const i = Object.fromEntries(arquivo.colunas.map((c, n) => [c, n]));
  return arquivo.linhas.filter((l) => existe.has(l[i.obra]))
    .map((l) => [l[i.obra], l[i.openalex], l[i.via], l[i.doi], l[i.citacoes], l[i.acesso], l[i.url], l[i.resumo], l[i.retratado], arquivo.coletado_em.slice(0, 10)]);
}

// ------------------------------------------------------------------ escrita

/** CSV do Postgres: aspas dobradas, tudo entre aspas, vazio vira \N (NULL); booleano vira t/f. */
export const campo = (v) => {
  if (v === null || v === undefined || v === '') return '\\N';
  if (typeof v === 'boolean') return v ? 't' : 'f';
  return `"${String(v).replace(/"/g, '""')}"`;
};

async function gravar(destino, nome, linhas) {
  const fluxo = createWriteStream(join(destino, nome), { encoding: 'utf8' });
  for (const l of linhas) if (!fluxo.write(`${l.map(campo).join(',')}\n`)) await new Promise((r) => fluxo.once('drain', r));
  await new Promise((r) => fluxo.end(r));
  return linhas.length;
}

async function principal() {
  const hashes = [];
  const declaracoes = lerProducao(hashes);
  const caminhoOpenAlex = join(raizRepo, 'openalex', 'producao.json.gz');
  const arquivoOpenAlex = existsSync(caminhoOpenAlex) ? JSON.parse(gunzipSync(readFileSync(caminhoOpenAlex)).toString('utf8')) : null;
  const separadas = agruparObras(declaracoes);
  const caminhoTitulos = join(raizRepo, 'docs', 'evidencias', 'obras-repetidas', 'conferencia-titulos.csv');
  const decisoesTitulos = existsSync(caminhoTitulos) ? lerDecisoes(readFileSync(caminhoTitulos, 'utf8'), ['id_com_doi', 'id_sem_doi']) : new Map();
  const existentes = new Set(separadas.map((o) => o.id));
  const orfas = [...decisoesTitulos.keys()].filter((par) => par.split('|').some((id) => !existentes.has(id)));
  const obras = juntarRepetidas(separadas, declaracoes, arquivoOpenAlex?.linhas ?? [], decisoesTitulos);
  const { autores, orfaos } = lerAutores(new Set(declaracoes.map((d) => d.id)), hashes);
  const tesesCapes = lerTesesCapes();
  // O catálogo de teses entra no carimbo também: a ponte e os vínculos saem dele.
  const tesesVinculo = lerConjunto('teses', ['ID_ADD_PRODUCAO_INTELECTUAL', 'ID_ADD_PRODUCAO_VINCULO_CT', 'CD_PROGRAMA', 'NM_PROGRAMA', 'AN_BASE'], hashes)
    .map((t) => ({ id: t.ID_ADD_PRODUCAO_INTELECTUAL, vinculo: t.ID_ADD_PRODUCAO_VINCULO_CT, codigo: t.CD_PROGRAMA, nome: t.NM_PROGRAMA, ano: Number(t.AN_BASE) }));
  const ligacoes = vinculos(declaracoes, tesesVinculo);

  const { ppg, tcc, shaPos, shaLotes } = lerBases();
  const caminhoConferencia = join(raizRepo, 'docs', 'evidencias', 'ponte-capes', 'conferencia-provaveis.csv');
  const conferencia = existsSync(caminhoConferencia) ? readFileSync(caminhoConferencia, 'utf8') : '';
  const decisoes = lerDecisoes(conferencia);
  const decisaoDe = (p) => decisoes.get(`${p.capes.id}|${p.ri.url}`)?.decisao || null;
  // Quem conferiu disse que é outro trabalho: o par não entra na ponte.
  const pontes = ligar(tesesCapes, ppg).filter((p) => p.ri && decisaoDe(p) !== 'outra');

  const destino = join(raizApp, 'indice-out');
  mkdirSync(destino, { recursive: true });
  const n = {};
  n.obras = await gravar(destino, 'producao_obra.csv', obras.map((o) => [o.id, o.tipo, o.titulo, o.doi, o.idioma, o.veiculo, o.ano_min, o.ano_max, o.declaracoes, o.programas]));
  n.declaracoes = await gravar(destino, 'producao_declaracao.csv', declaracoes.map((d) => [d.id, d.obra, d.programa, d.ano, d.quadrienio, d.tipo, d.titulo, d.doi, d.glosada]));
  n.vinculos = await gravar(destino, 'producao_vinculo_tese.csv', ligacoes.map((v) => [v.declaracao_id, v.tese_capes_id, v.origem]));
  const programas = nomesDosProgramas([...declaracoes.map((d) => ({ codigo: d.programa, nome: d.programaNome, ano: d.ano })), ...tesesVinculo]);
  const semNome = new Set([...declaracoes.map((d) => d.programa), ...pontes.map((p) => p.capes.programa)].filter((c) => !programas.has(c)));
  if (semNome.size) throw new Error(`Programa(s) sem nome na CAPES: ${[...semNome].join(', ')}.`);
  n.programas = await gravar(destino, 'producao_programa.csv', [...programas].sort(([a], [b]) => a.localeCompare(b)));
  n.pontes = await gravar(destino, 'ponte_tese_ri.csv', pontes.map((p) => [p.capes.id, p.ri.url, identidadeObra(p.ri.titulo), p.confianca, p.regra,
    p.capes.programa, p.capes.ano, limpo(p.capes.orientadorId), p.orientadorConfere, p.orientadorPrincipalConfere, p.autorConfere, decisaoDe(p)]));
  const pessoas = pessoasDoSabemos(pontes, autores, decisaoDe);
  const peloNome = pessoasPeloNome(pessoas, autores, nomesDoRi([...ppg, ...tcc]));
  const ligadas = [...pessoas.linhas, ...peloNome];
  n.pessoas = await gravar(destino, 'ponte_pessoa_ri.csv', ligadas);
  const autoresLigados = comCodigoPeloNome(autores, ligadas);
  n.autores = await gravar(destino, 'producao_autor.csv', autoresLigados);
  const alheio = comDoiAlheio(decisoesTitulos);
  const openalex = linhasDoOpenAlex(arquivoOpenAlex, new Set(obras.map((o) => o.id).filter((id) => !alheio.has(id))));
  n.openalex = await gravar(destino, 'producao_openalex.csv', openalex);
  await gravar(destino, 'producao_meta.csv', [[true, sha256(hashes.sort().join('\n')), shaPos, shaLotes, sha256(conferencia),
    new Date().toISOString(), n.obras, n.declaracoes, n.autores, n.vinculos, n.pontes]]);
  // `producao_programa`, `producao_openalex` e `ponte_pessoa_ri` ficam fora do carimbo: não mudam nenhuma contagem
  // que ele guarda, e a ponte das pessoas sai da mesma base e dos mesmos lotes que ele já confere.

  const porTipo = (lista) => Object.fromEntries(['artigo', 'anais', 'livro', 'capitulo'].map((t) => [t, lista.filter((x) => x.tipo === t).length]));
  console.table({ declaracoes: porTipo(declaracoes), obras: porTipo(obras) });
  const comDoi = obras.filter((o) => o.doi).length;
  console.log(`obras com DOI        ${comDoi} (${((100 * comDoi) / obras.length).toFixed(1)}%)`);
  console.log(`obras em 2+ programas ${obras.filter((o) => o.programas > 1).length}`);
  console.log(`obras repetidas juntas ${separadas.length - obras.length}`);
  if (orfas.length) console.log(`decisões de títulos sem a obra (não valem) ${orfas.length}`);
  console.log(`declarações glosadas ${declaracoes.filter((d) => d.glosada).length}`);
  for (const [k, v] of Object.entries(n)) console.log(`${k.padEnd(20)} ${v}`);
  if (orfaos) console.log(`autores sem produção (fora) ${orfaos}`);
  const comLink = new Set(ligadas.map(([pessoa]) => pessoa));
  console.log(`pessoas pelo nome     ${peloNome.length}, e ${autoresLigados.filter((a, i) => a !== autores[i]).length} autorias sem código`);
  console.log(`autorias com link     ${autoresLigados.filter((a) => comLink.has(a[4])).length} de ${autores.length}`);
  console.log(`pessoas fora da ponte: ${pessoas.duasGrafias} com dois nomes no RI, ${pessoas.travadas} com nome declarado que não concorda`);
  console.log(`\nCSV em ${destino}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
