/**
 * Panorama em texto do que está carregado: um texto por item escolhido e um do conjunto (pedido do dono,
 * 17/12/2026). Tudo sai de contagem sobre os registros, sem IA: o mesmo recorte dá sempre o mesmo texto, e
 * cada número pode ser conferido na lista de trabalhos.
 */
import type { Documento, TipoBusca } from '@/types';
import { normalizarNivel } from './entities';
import { evolucaoAnual } from './lexicon';
import { recortarDocs, type ItemRecorte } from './recorte';
import { periodoTexto, resumoRegistros } from './resultados';
import { chaveBusca } from './utils';

/** Um pedaço de frase: texto corrido, ou uma entidade que abre o dossiê dela. */
export type Trecho = string | { tipo: TipoBusca; nome: string; rotulo?: string };

const num = (n: number) => n.toLocaleString('pt-BR');
const registros = (n: number) => `${num(n)} ${n === 1 ? 'registro' : 'registros'}`;

/** "a", "a e b", "a, b e c". */
function enumerar(partes: readonly Trecho[][]): Trecho[] {
  return partes.flatMap((p, i) => [...(i === 0 ? [] : [i === partes.length - 1 ? ' e ' : ', ']), ...p]);
}

/** Os itens a descrever: os escolhidos na busca ou, sem recorte, as coleções carregadas. */
export function itensDoPanorama(recorte: readonly ItemRecorte[], colecoes: readonly string[]): ItemRecorte[] {
  return recorte.length ? [...recorte] : [...new Set(colecoes)].map((nome) => ({ tipo: 'Coleção' as const, nome }));
}

export const docsDoItem = (docs: readonly Documento[], item: ItemRecorte): readonly Documento[] =>
  item.tipo === 'Coleção' ? docs.filter((d) => d.programa_origem === item.nome) : recortarDocs(docs, [item]);

const GENERICAS = new Set(['programa', 'pos', 'graduacao', 'curso', 'cursos', 'tcc', 'mestrado', 'doutorado', 'profissional', 'para', 'universidade', 'federal', 'ufsc', 'santa', 'catarina', 'trabalho', 'conclusao',
  // Palavras-chave que só dizem o tipo do documento ou o país.
  'tese', 'teses', 'dissertacao', 'dissertacoes', 'monografia', 'monografias', 'brasil', 'brazil']);
/** As palavras que distinguem um nome; vazio quando ele só repete a instituição ou o tipo de curso. */
const palavras = (nome: string) => [...new Set(chaveBusca(nome).split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !GENERICAS.has(p)))].sort();

/**
 * Termos que só repetem o nome da coleção ("enfermagem" no TCC de Enfermagem): descrevem a área, e não o que se
 * pesquisa nela. Vale para as coleções que trazem ao menos um quinto dos registros.
 */
function repeteColecao(docs: readonly Documento[]): (termo: string) => boolean {
  const porColecao = new Map<string, number>();
  for (const d of docs) porColecao.set(d.programa_origem, (porColecao.get(d.programa_origem) ?? 0) + 1);
  const nomes = new Set<string>(['']);
  for (const [nome, n] of porColecao) if (n >= docs.length / 5) { const p = palavras(nome); nomes.add(p.join(' ')); p.forEach((x) => nomes.add(x)); }
  return (termo) => nomes.has(palavras(termo).join(' '));
}

interface Contado { nome: string; n: number }

/** Conta uma vez por registro, juntando grafias que só diferem em acento, caixa ou pontuação na ponta. */
function contar(docs: readonly Documento[], valores: (d: Documento) => readonly string[]): Map<string, Contado> {
  const formas = new Map<string, Map<string, number>>();
  for (const d of docs) {
    const vistos = new Set<string>();
    for (const v of valores(d)) {
      const k = chaveBusca(v ?? '').replace(/^[\s\-–/.,;]+|[\s\-–/.,;]+$/g, '');
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      const f = formas.get(k) ?? new Map<string, number>();
      f.set(v, (f.get(v) ?? 0) + 1);
      formas.set(k, f);
    }
  }
  return new Map([...formas].map(([k, f]) => {
    const lista = [...f].sort((a, b) => b[1] - a[1]);
    return [k, { nome: lista[0][0], n: lista.reduce((t, [, n]) => t + n, 0) }];
  }));
}

const maiores = (m: Map<string, Contado>, n: number, aceita: (nome: string) => boolean = () => true) =>
  [...m.values()].filter((c) => aceita(c.nome)).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, n);

/**
 * A palavra-chave como os títulos e resumos a escrevem: a base guarda "atencao primaria a saude", e o texto
 * corrido pede "atenção primária à saúde". Só a exibição muda; sem ocorrência, fica como veio.
 */
export function comAcentos(termo: string, docs: readonly Documento[]): string {
  const alvo = chaveBusca(termo).trim();
  if (alvo !== termo.trim() || !alvo) return termo.trim();
  const formas = new Map<string, number>();
  let achados = 0;
  for (const d of docs) {
    if (!d.palavras_chave.includes(termo)) continue;
    const texto = `${d.titulo} ${d.resumo}`.normalize('NFC').toLowerCase();
    const plano = chaveBusca(texto);
    // Mesmo comprimento: a posição no texto sem acento vale no original.
    const i = plano.length === texto.length ? plano.indexOf(alvo) : -1;
    if (i < 0) continue;
    const forma = texto.slice(i, i + alvo.length);
    formas.set(forma, (formas.get(forma) ?? 0) + 1);
    if (++achados === 30) break;
  }
  return [...formas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? termo.trim();
}

const comContagem = (tipo: TipoBusca, itens: readonly Contado[], rotular: (nome: string) => string = (n) => n): Trecho[] =>
  enumerar(itens.map((c) => [{ tipo, nome: c.nome, rotulo: rotular(c.nome) }, ` (${num(c.n)})`]));

const NIVEIS = { Teses: ['tese', 'teses'], 'Dissertações': ['dissertação', 'dissertações'], TCC: ['TCC', 'TCCs'], 'Iniciação Científica': ['trabalho de iniciação científica', 'trabalhos de iniciação científica'], 'Trabalhos em Evento': ['trabalho de evento', 'trabalhos de evento'], Outros: ['de outro tipo', 'de outros tipos'] } as const;
function niveis(docs: readonly Documento[]): string {
  const n = new Map<keyof typeof NIVEIS, number>();
  for (const d of docs) { const k = normalizarNivel(d.nivel_academico); n.set(k, (n.get(k) ?? 0) + 1); }
  return enumerar([...n].sort((a, b) => b[1] - a[1]).map(([k, t]) => [`${num(t)} ${NIVEIS[k][t === 1 ? 0 : 1]}`])).join('');
}

function periodo(docs: readonly Documento[]): string {
  const s = resumoRegistros(docs);
  return s.inicio === null ? 'sem ano informado' : s.inicio === s.fim ? `de ${s.inicio}` : `de ${periodoTexto(s).replace('–', ' a ')}`;
}

const colecoesDe = (docs: readonly Documento[]) => maiores(contar(docs, (d) => [d.programa_origem]), 3);
const textoColecoes = (docs: readonly Documento[]) => enumerar(colecoesDe(docs).map((c) => [`${c.nome} (${num(c.n)})`])).join('');

/** A frase que apresenta o item. */
function abertura(docs: readonly Documento[], item: ItemRecorte | null, quantos: number): Trecho[][] {
  const base = `${registros(docs.length)} ${periodo(docs)}`;
  if (!item) return [[`Os ${num(quantos)} itens reúnem ${base}: ${niveis(docs)}.`]];
  if (item.tipo === 'Coleção') return [[`${item.nome} reúne ${base}: ${niveis(docs)}.`]];
  if (['Pessoa', 'Autor', 'Orientador', 'Co-orientador'].includes(item.tipo)) {
    const nomes = new Set([item.nome, ...(item.grafias ?? [])].map((n) => chaveBusca(n.trim())));
    const e = (n: string) => nomes.has(chaveBusca((n ?? '').trim()));
    const papeis = ([['na orientação', (d) => e(d.orientador)], ['na coorientação', (d) => d.co_orientadores.some(e)], ['na autoria', (d) => d.autores.some(e)]] as Array<[string, (d: Documento) => boolean]>)
      .map(([papel, tem]) => [papel, docs.filter(tem).length] as const).filter(([, n]) => n > 0);
    return [[{ tipo: 'Pessoa', nome: item.nome }, ` aparece em ${base}: ${enumerar(papeis.map(([p, n]) => [`${p} de ${num(n)}`])).join('')}. São ${niveis(docs)}. As coleções com mais registros são: ${textoColecoes(docs)}.`]];
  }
  return [[{ tipo: item.tipo, nome: item.nome }, ` aparece em ${base}: ${niveis(docs)}. As coleções com mais registros são: ${textoColecoes(docs)}.`]];
}

/** Um trabalho só: quem fez, com quem, e como o próprio resumo o apresenta. */
function descreverDocumento(d: Documento): Trecho[][] {
  const pessoas = (nomes: readonly string[]) => enumerar(nomes.filter(Boolean).map((nome) => [{ tipo: 'Pessoa' as const, nome }]));
  const saida: Trecho[][] = [[
    { tipo: 'Documento', nome: d.titulo }, ` · ${d.nivel_academico || 'tipo não informado'}${d.ano ? `, ${d.ano}` : ''}, ${d.programa_origem}.`,
    ...(d.autores.length ? [' Autoria: ', ...pessoas(d.autores), '.'] : []),
    ...(d.orientador ? [' Orientação: ', ...pessoas([d.orientador]), '.'] : []),
    ...(d.co_orientadores.length ? [' Coorientação: ', ...pessoas(d.co_orientadores), '.'] : []),
  ]];
  const resumo = d.resumo.trim().replace(/\s+/g, ' ');
  if (resumo) saida.push([`O resumo começa assim: “${resumo.length > 480 ? `${resumo.slice(0, 480).replace(/\s+\S*$/, '')}…` : resumo}”`]);
  if (d.palavras_chave.length) saida.push(['Palavras-chave: ', ...enumerar(d.palavras_chave.slice(0, 8).map((nome) => [{ tipo: 'Palavra-chave', nome, rotulo: comAcentos(nome, [d]) }])), '.']);
  return saida;
}

/** Quantos registros cada metade precisa ter para a comparação no tempo dizer algo. */
const MINIMO_POR_PERIODO = 15;

/** Palavras-chave que ganharam e perderam espaço nos últimos 5 anos da série, em proporção dos registros. */
export function mudancaRecente(docs: readonly Documento[], aceita: (nome: string) => boolean = () => true) {
  const fim = resumoRegistros(docs).fim;
  if (fim === null) return null;
  const desde = fim - 4;
  const recentes = docs.filter((d) => d.ano !== null && d.ano >= desde);
  const antes = docs.filter((d) => d.ano !== null && d.ano < desde);
  if (recentes.length < MINIMO_POR_PERIODO || antes.length < MINIMO_POR_PERIODO) return null;
  const a = contar(antes, (d) => d.palavras_chave);
  const r = contar(recentes, (d) => d.palavras_chave);
  const linhas = [...new Set([...a.keys(), ...r.keys()])].map((k) => {
    const n = { antes: a.get(k)?.n ?? 0, recentes: r.get(k)?.n ?? 0 };
    return { nome: (r.get(k) ?? a.get(k))!.nome, n, pa: n.antes / antes.length, pr: n.recentes / recentes.length };
  }).filter((l) => aceita(l.nome));
  // Três ocorrências e o dobro da proporção: abaixo disso é ruído de um ou dois trabalhos.
  return {
    desde,
    subiram: linhas.filter((l) => l.n.recentes >= 3 && l.pr >= 2 * l.pa).sort((x, y) => (y.pr - y.pa) - (x.pr - x.pa)).slice(0, 4).map((l) => l.nome),
    cairam: linhas.filter((l) => l.n.antes >= 3 && l.pa >= 2 * l.pr).sort((x, y) => (y.pa - y.pr) - (x.pa - x.pr)).slice(0, 4).map((l) => l.nome),
  };
}

/** Temas citados no texto. */
const TEMAS = 4;

/**
 * O texto de um item, ou do conjunto (`item` nulo), em parágrafos. No conjunto, `grupos` são os registros de cada
 * item: com poucos itens, os temas saem de todos eles, e não só do maior.
 */
export function descrever(docs: readonly Documento[], item: ItemRecorte | null, grupos: ReadonlyArray<readonly Documento[]> = []): Trecho[][] {
  if (!docs.length) return [['Nenhum registro carregado para este item.']];
  if (item?.tipo === 'Documento') return docs.slice(0, 3).flatMap(descreverDocumento);
  const saida = abertura(docs, item, grupos.length);

  const repete = repeteColecao(docs);
  const proprio = item ? chaveBusca(item.nome.trim()) : '';
  const aceita = (nome: string) => chaveBusca(nome.trim()) !== proprio && !repete(nome);
  const acentuar = (nome: string) => comAcentos(nome, docs);

  const todosOsTemas = contar(docs, (d) => [d.macrotema]);
  const deCadaItem = grupos.length > 1 && grupos.length <= TEMAS;
  const temas = deCadaItem
    ? [...new Set(grupos.flatMap((g) => maiores(contar(g, (d) => [d.macrotema]), Math.floor(TEMAS / grupos.length), aceita).map((t) => t.nome)))]
      .map((nome) => todosOsTemas.get(chaveBusca(nome)) ?? { nome, n: 0 }).filter((t) => t.n > 0)
    : maiores(todosOsTemas, TEMAS, aceita);
  const termos = maiores(contar(docs, (d) => d.palavras_chave), 6, aceita);
  if (temas.length || termos.length) saida.push([
    ...(temas.length ? [deCadaItem ? 'Os temas mais frequentes de cada item são ' : 'As pesquisas se concentram em ', ...comContagem('Macrotema', temas), '. '] : []),
    ...(termos.length ? ['As palavras-chave mais usadas são ', ...comContagem('Palavra-chave', termos, acentuar), '.'] : []),
  ]);

  // Um exemplo por tema, o mais recente: dá cara ao que os rótulos resumem.
  const exemplos = temas.slice(0, deCadaItem ? TEMAS : 3).flatMap((t) => {
    const doTema = docs.filter((d) => d.macrotema === t.nome && d.titulo);
    return doTema.length ? [doTema.reduce((a, b) => ((b.ano ?? 0) > (a.ano ?? 0) ? b : a))] : [];
  });
  if (exemplos.length) saida.push(['Exemplos desses temas: ', ...enumerar(exemplos.map((d) => [{ tipo: 'Documento', nome: d.titulo }, d.ano ? ` (${d.ano})` : ''])), '.']);

  const serie = evolucaoAnual(docs);
  const mudanca = mudancaRecente(docs, aceita);
  const pico = serie.reduce<{ ano: number; total: number } | null>((m, a) => (m && m.total >= a.total ? m : a), null);
  const lista = (nomes: readonly string[]) => enumerar(nomes.map((nome) => [{ tipo: 'Palavra-chave' as const, nome, rotulo: acentuar(nome) }]));
  const tempo: Trecho[] = [
    ...(pico && serie.length > 2 ? [`O ano com mais registros é ${pico.ano} (${num(pico.total)}).`] : []),
    ...(mudanca?.subiram.length ? [` De ${mudanca.desde} em diante aparecem mais, em proporção: `, ...lista(mudanca.subiram), '.'] : []),
    ...(mudanca?.cairam.length ? [' Aparecem menos: ', ...lista(mudanca.cairam), '.'] : []),
  ];
  if (tempo.length) saida.push(tempo);

  if (item?.tipo !== 'Pessoa' && item?.tipo !== 'Orientador') {
    const quem = maiores(contar(docs, (d) => [d.orientador]), 3);
    if (quem.length) saida.push([quem.length === 1 ? 'Na orientação aparece ' : 'Os nomes mais frequentes na orientação são ', ...comContagem('Orientador', quem), '.']);
  }
  return saida;
}

/** O que liga os itens escolhidos: registros que são de mais de um e palavras-chave que aparecem em vários. */
export function emComum(docs: readonly Documento[], grupos: ReadonlyArray<readonly Documento[]>): Trecho[] {
  if (grupos.length < 2) return [];
  const vezes = new Map<Documento, number>();
  for (const g of grupos) for (const d of g) vezes.set(d, (vezes.get(d) ?? 0) + 1);
  const varios = [...vezes.values()].filter((n) => n > 1).length;
  const repete = repeteColecao(docs);
  const itens = new Map<string, { nome: string; itens: number; n: number }>();
  for (const g of grupos) for (const [k, c] of contar(g, (d) => d.palavras_chave)) {
    const ja = itens.get(k);
    if (ja) { ja.itens += 1; ja.n += c.n; } else itens.set(k, { nome: c.nome, itens: 1, n: c.n });
  }
  const comuns = [...itens.values()].filter((c) => c.itens > 1 && !repete(c.nome)).sort((a, b) => b.itens - a.itens || b.n - a.n).slice(0, 6);
  return [
    varios ? `${registros(varios)} ${varios === 1 ? 'pertence' : 'pertencem'} a mais de um item.` : 'Nenhum registro pertence a mais de um item.',
    ...(comuns.length ? [' Palavras-chave em comum: ', ...enumerar(comuns.map((c) => [{ tipo: 'Palavra-chave' as const, nome: c.nome, rotulo: comAcentos(c.nome, docs) }, ` (em ${num(c.itens)} itens)`])), '.']
      : [' Nenhuma palavra-chave se repete entre eles.']),
  ];
}
