/**
 * Busca da apresentação em todo o acervo, sem carregar coleções. Usa o catálogo
 * leve gerado por `scripts/busca-index.mjs`; só o item escolhido carrega dados.
 */
import type { TipoBusca } from '@/types';
import { carregarJsonGz } from './data-loader';
import { carregarManifestoColecoes, type Catalogo } from './collection-loader';
import { chaveBusca, termosBusca, nivelBusca } from './utils';

export interface IndiceBusca {
  schema: 1;
  tipos: TipoBusca[];
  colecoes: Array<[nome: string, catalogo: Catalogo]>;
  itens: Array<[nome: string, tipo: number, registros: number, colecoes: number[]]>;
  /**
   * Bytes comprimidos de cada coleção, na ordem de `colecoes`. Não é publicado no
   * catálogo: vem do `manifest.json` lido junto, que já conhece o tamanho dos shards.
   */
  bytes?: number[];
}

/** Uma coleção em que o item aparece, com o tamanho do download quando conhecido. */
export interface ColecaoDoItem { nome: string; catalogo: Catalogo; bytes?: number }

export interface ResultadoBusca {
  nome: string;
  tipo: TipoBusca;
  registros: number;
  /** Da coleção com mais registros do item para a com menos. */
  colecoes: ColecaoDoItem[];
  /** Só na `Pessoa`: quantos registros ela tem em cada papel. Um trabalho pode contar em dois. */
  papeis?: Array<[papel: TipoBusca, registros: number]>;
}

export interface BuscaPreparada {
  indice: IndiceBusca;
  chaves: string[];
}

/**
 * Quanto um item pode baixar sem perguntar: 10 MiB comprimidos. O custo do
 * carregamento está nos bytes, não no número de coleções — elas vão de ~120 KB
 * (mediana) a ~3 MB. Medido no acervo de 14/12/2026, corta 1 pessoa e 875
 * palavras-chave, contra 51 e 2.311 do antigo teto de 8 coleções, sem aumentar o
 * maior download (o teto de 8 já chegava a 10,4 MB).
 */
export const ORCAMENTO_DOWNLOAD_BYTES = 10 * 1024 * 1024;

/**
 * Tamanho assumido para coleção sem tamanho conhecido: um oitavo do orçamento,
 * para que, sem tamanhos, a regra volte a ser a antiga de 8 coleções.
 */
const tamanhoDe = (c: ColecaoDoItem, orcamento: number) => c.bytes ?? (Number.isFinite(orcamento) ? orcamento / 8 : 0);

/**
 * As coleções que cabem no orçamento, na ordem dada (a das que mais importam
 * primeiro). As `obrigatorias` primeiras entram sempre — sem a maior coleção, o
 * item nem abriria —, e as seguintes entram enquanto couberem: uma coleção grande
 * que não cabe não impede as menores depois dela.
 */
export function dentroDoOrcamento<T extends ColecaoDoItem>(ordenadas: readonly T[], orcamento = ORCAMENTO_DOWNLOAD_BYTES, obrigatorias = 1) {
  const escolhidas: T[] = [];
  let gasto = 0;
  ordenadas.forEach((c, i) => {
    const tamanho = tamanhoDe(c, orcamento);
    if (i < obrigatorias || gasto + tamanho <= orcamento) {
      escolhidas.push(c);
      gasto += tamanho;
    }
  });
  return { escolhidas, omitidas: ordenadas.length - escolhidas.length, bytes: gasto };
}

/**
 * As coleções de vários itens, sem repetir, sob um orçamento só: o custo é do
 * download inteiro, não de cada item. A ordem alterna entre os itens por posição
 * — a maior coleção de cada um, depois a segunda de cada um... —, e a maior de
 * cada item entra sempre.
 */
export function colecoesDosItens(itens: readonly ResultadoBusca[], orcamento = ORCAMENTO_DOWNLOAD_BYTES) {
  const chave = (c: ColecaoDoItem) => `${c.catalogo}\u0000${c.nome}`;
  const vistas = new Set<string>();
  const ordenadas: ColecaoDoItem[] = [];
  let obrigatorias = 0;
  const maior = Math.max(0, ...itens.map((i) => i.colecoes.length));
  for (let posicao = 0; posicao < maior; posicao += 1) {
    for (const item of itens) {
      const c = item.colecoes[posicao];
      if (!c || vistas.has(chave(c))) continue;
      vistas.add(chave(c));
      ordenadas.push(c);
      if (posicao === 0) obrigatorias += 1;
    }
  }
  const { escolhidas, omitidas } = dentroDoOrcamento(ordenadas, orcamento, obrigatorias);
  return {
    programas: escolhidas.filter((c) => c.catalogo === 'ppg').map((c) => c.nome),
    cursosTcc: escolhidas.filter((c) => c.catalogo !== 'ppg').map((c) => c.nome),
    omitidas,
  };
}

/** As duas partes do catálogo no manifesto (`scripts/busca-index.mjs`). */
export type ParteBusca = 'nomes' | 'titulos' | 'extra';
const PARTES: Record<ParteBusca, { campo: 'busca' | 'buscaTitulos' | 'buscaExtra'; caminho: RegExp }> = {
  nomes: { campo: 'busca', caminho: /^\/data\/busca-[a-f0-9]{64}\.json\.gz$/ },
  titulos: { campo: 'buscaTitulos', caminho: /^\/data\/busca-titulos-[a-f0-9]{64}\.json\.gz$/ },
  extra: { campo: 'buscaExtra', caminho: /^\/data\/busca-extra-[a-f0-9]{64}\.json\.gz$/ },
};

export type ManifestoBusca = Awaited<ReturnType<typeof carregarManifestoColecoes>>
  & { files?: Record<string, string>; busca?: { path?: unknown }; buscaTitulos?: { path?: unknown }; buscaExtra?: { path?: unknown } };

export const lerManifestoBusca = (signal?: AbortSignal) => carregarManifestoColecoes(signal) as Promise<ManifestoBusca>;

/** Bytes comprimidos de cada coleção do manifesto, por `catálogo\u0000nome`. */
export function tamanhosDasColecoes(manifest: ManifestoBusca): Map<string, number> {
  const tamanhos = new Map<string, number>();
  for (const catalogo of ['ppg', 'tcc', 'extra'] as const) for (const c of manifest.collections[catalogo] ?? []) tamanhos.set(`${catalogo}\u0000${c.nome}`, c.bytes);
  return tamanhos;
}

/**
 * Baixa, descomprime e valida uma parte do catálogo. É o trabalho pesado —
 * centenas de milhares de itens —, e por isso quem o chama é o `busca.worker`;
 * a página recebe o resultado por `services/indice-busca`.
 */
export async function carregarParteBusca(parte: ParteBusca, manifest: ManifestoBusca, signal?: AbortSignal): Promise<IndiceBusca> {
  const { campo, caminho } = PARTES[parte];
  const path = manifest[campo]?.path;
  if (typeof path !== 'string' || !caminho.test(path)) throw new Error('A busca em todo o acervo está indisponível nesta versão da base.');
  const indice = await carregarJsonGz<IndiceBusca>(path, signal);
  if (indice?.schema !== 1 || !Array.isArray(indice.tipos) || !Array.isArray(indice.colecoes) || !Array.isArray(indice.itens)) {
    throw new Error('Catálogo de busca inválido.');
  }
  const tamanhos = tamanhosDasColecoes(manifest);
  indice.bytes = indice.colecoes.map(([nome, catalogo]) => tamanhos.get(`${catalogo}\u0000${nome}`) ?? 0);
  return indice;
}

/** As duas partes saem do mesmo acervo: mesmos tipos e mesmas coleções, na mesma ordem. */
function mesmaOrigem(a: IndiceBusca, b: IndiceBusca) {
  return a.tipos.length === b.tipos.length && a.tipos.every((t, i) => t === b.tipos[i])
    && a.colecoes.length === b.colecoes.length && a.colecoes.every(([n, c], i) => n === b.colecoes[i][0] && c === b.colecoes[i][1]);
}

/**
 * Acrescenta os títulos ao fim de `nomes`, no próprio objeto — a numeração do
 * catálogo inteiro é essa, e é a mesma do espelho no Supabase —, e estende as
 * chaves já calculadas, quando há. Devolve onde os títulos começam.
 */
export function anexarTitulos(nomes: IndiceBusca, titulos: IndiceBusca, prontas?: ChavesProntas): number {
  if (!mesmaOrigem(nomes, titulos)) throw new Error('As partes do catálogo de busca são de versões diferentes da base.');
  const inicio = nomes.itens.length;
  // Um laço, e não `push(...itens)`: dezenas de milhares de argumentos estouram a pilha.
  for (const item of titulos.itens) nomes.itens.push(item);
  if (prontas) {
    const novas = calcularChaves(titulos);
    for (const chave of novas.chaves) prontas.chaves.push(chave);
    for (const [i, chave] of novas.excecoes) prontas.excecoes.set(inicio + i, chave);
  }
  return inicio;
}

/** O catálogo inteiro, para quem não tem worker: as duas partes juntas. */
export async function carregarIndiceBusca(signal?: AbortSignal): Promise<IndiceBusca> {
  const manifest = await lerManifestoBusca(signal);
  const [nomes, titulos] = await Promise.all([carregarParteBusca('nomes', manifest, signal), carregarParteBusca('titulos', manifest, signal)]);
  anexarTitulos(nomes, titulos);
  return nomes;
}

/**
 * Chaves de busca já calculadas para um índice, por identidade do objeto.
 * `excecoes` guarda, para os poucos nomes com espaço nas pontas, a chave do
 * nome aparado; os demais têm as duas chaves iguais.
 */
export interface ChavesProntas { chaves: string[]; excecoes: Map<number, string> }
const chavesProntas = new WeakMap<IndiceBusca, ChavesProntas>();

/** Normaliza cada nome uma vez, com a mesma regra que `termoDoAcervo` e `itensDaEntidade` aplicam. */
export function calcularChaves(indice: IndiceBusca): ChavesProntas {
  const chaves = new Array<string>(indice.itens.length);
  const excecoes = new Map<number, string>();
  for (let i = 0; i < indice.itens.length; i++) {
    const nome = indice.itens[i][0];
    chaves[i] = chaveBusca(nome);
    const aparado = nome.trim();
    if (aparado !== nome) excecoes.set(i, chaveBusca(aparado));
  }
  return { chaves, excecoes };
}

/** Associa ao índice as chaves que o worker já calculou, para ninguém normalizar de novo. */
export function registrarChaves(indice: IndiceBusca, prontas: ChavesProntas) {
  chavesProntas.set(indice, prontas);
}

/** `chaveBusca(nome.trim())` do item, sem refazer a normalização quando ela já existe. */
function chaveAparada(indice: IndiceBusca, prontas: ChavesProntas | undefined, i: number): string {
  return prontas ? prontas.excecoes.get(i) ?? prontas.chaves[i] : chaveBusca(indice.itens[i][0].trim());
}

/** Normaliza uma única vez; cada tecla depois só compara strings prontas. */
export function prepararBusca(indice: IndiceBusca): BuscaPreparada {
  return { indice, chaves: chavesProntas.get(indice)?.chaves ?? indice.itens.map(([nome]) => chaveBusca(nome)) };
}

/**
 * Posições cujas chaves contêm todos os termos, com o nível de cada uma.
 *
 * A checagem de presença vem antes e num laço simples: quase todas as chaves
 * falham nela, e só as que passam pagam o `nivelBusca` completo — que devolve
 * -1 exatamente quando falta algum termo, então o resultado é o mesmo.
 * `candidatos` restringe a varredura a um superconjunto conhecido das respostas.
 */
export function casarNoAcervo(chaves: readonly string[], termos: readonly string[], candidatos?: readonly number[]): Array<[nivel: number, i: number]> {
  const achados: Array<[nivel: number, i: number]> = [];
  const total = candidatos ? candidatos.length : chaves.length;
  proxima: for (let k = 0; k < total; k++) {
    const i = candidatos ? candidatos[k] : k;
    const chave = chaves[i];
    for (let t = 0; t < termos.length; t++) if (!chave.includes(termos[t])) continue proxima;
    achados.push([nivelBusca(chave, termos), i]);
  }
  return achados;
}

/** Ordem da busca: nível, depois mais registros, depois a posição no índice. */
export function ordenarAchados(indice: IndiceBusca, achados: Array<[nivel: number, i: number]>, limite: number): ResultadoBusca[] {
  achados.sort((a, b) => a[0] - b[0] || indice.itens[b[1]][2] - indice.itens[a[1]][2] || a[1] - b[1]);
  return achados.slice(0, limite).map(([, i]) => paraResultado(indice, i));
}

/**
 * Sem acento e sem caixa, e com os termos em qualquer ordem: "Demo Richard", "Demo"
 * e "Richard" acham "Souza, Richard Demo". A ordem segue `nivelBusca`; empates vão
 * para o item com mais registros.
 */
export function buscarNoAcervo({ indice, chaves }: BuscaPreparada, consulta: string, limite = 50): ResultadoBusca[] {
  const termos = termosBusca(consulta);
  if (termos.join('').length < 2) return [];
  return ordenarAchados(indice, casarNoAcervo(chaves, termos), limite);
}

function paraResultado(indice: IndiceBusca, i: number): ResultadoBusca {
  const [nome, tipo, registros, cols] = indice.itens[i];
  return { nome, tipo: indice.tipos[tipo], registros, colecoes: cols.map((c) => colecaoDoIndice(indice, c)) };
}

/** A coleção `i` do catálogo, com o tamanho quando o manifesto o deu. */
export function colecaoDoIndice(indice: IndiceBusca, i: number): ColecaoDoItem {
  const [nome, catalogo] = indice.colecoes[i];
  const bytes = indice.bytes?.[i];
  return bytes ? { nome, catalogo, bytes } : { nome, catalogo };
}

/**
 * O item do acervo que corresponde a um termo solto, sem saber o tipo dele.
 *
 * As nuvens de palavras não sabem o que cada termo é: o mesmo desenho mistura
 * palavras-chave declaradas e palavras isoladas de títulos e resumos. A busca é
 * tolerante a acento e caixa — a nuvem do acervo já traz os termos
 * normalizados, a do dossiê traz o que estava no texto — e prefere os tipos
 * temáticos, porque um termo que também é sobrenome de alguém quase sempre foi
 * clicado como tema.
 *
 * Devolve `null` quando o termo não existe no acervo. É essa ausência que
 * distingue a palavra que vale a pena abrir daquela que só aparece dentro de
 * um título.
 */
const PREFERENCIA_DE_TIPO: readonly TipoBusca[] = ['Palavra-chave', 'Macrotema', 'Documento', 'Orientador', 'Co-orientador', 'Autor'];

export function termoDoAcervo(indice: IndiceBusca, nome: string): ResultadoBusca | null {
  // Trim dos dois lados, como em `itemDoAcervo`: o índice de orientações remove
  // espaços nas pontas, e um termo clicado pode chegar com eles.
  const alvo = chaveBusca(nome.trim());
  if (!alvo) return null;
  const prontas = chavesProntas.get(indice);
  let melhor = -1;
  let melhorPeso = Number.POSITIVE_INFINITY;
  for (let i = 0; i < indice.itens.length; i += 1) {
    const [, t, registros] = indice.itens[i];
    if (chaveAparada(indice, prontas, i) !== alvo) continue;
    const preferencia = PREFERENCIA_DE_TIPO.indexOf(indice.tipos[t]);
    // Tipo preferido primeiro; entre iguais, o que cobre mais registros.
    const peso = (preferencia < 0 ? PREFERENCIA_DE_TIPO.length : preferencia) * 1e9 - registros;
    if (peso < melhorPeso) { melhorPeso = peso; melhor = i; }
  }
  return melhor < 0 ? null : paraResultado(indice, melhor);
}

/** O item exato do catálogo. Compara sem espaços nas pontas, que o índice de orientações remove. */
export function itemDoAcervo(indice: IndiceBusca, tipo: TipoBusca, nome: string): ResultadoBusca | null {
  const t = indice.tipos.indexOf(tipo);
  const alvo = nome.trim();
  const i = indice.itens.findIndex(([n, ti]) => ti === t && n.trim() === alvo);
  return i < 0 ? null : paraResultado(indice, i);
}

/** No índice cada papel é um item à parte; o dossiê de `Pessoa` reúne os três. */
const PAPEIS_DA_PESSOA: readonly TipoBusca[] = ['Autor', 'Orientador', 'Co-orientador'];

/**
 * Tudo o que o índice guarda sob uma entidade do dossiê — o caminho de volta do
 * recorte carregado para o acervo inteiro.
 *
 * Compara pela chave de busca, e não pelo texto exato: o índice guarda
 * palavras-chave normalizadas ("ostras"), e o dossiê mostra a grafia do
 * registro ("Ostras"). É a mesma comparação do recorte, então o que se acha
 * aqui é o que o recorte vai reter depois de carregar.
 */
export function itensDaEntidade(indice: IndiceBusca, tipo: TipoBusca, nome: string): ResultadoBusca[] {
  const alvo = chaveBusca(nome.trim());
  if (!alvo) return [];
  const tipos = new Set((tipo === 'Pessoa' ? PAPEIS_DA_PESSOA : [tipo]).map((t) => indice.tipos.indexOf(t)).filter((t) => t >= 0));
  const prontas = chavesProntas.get(indice);
  const achados: ResultadoBusca[] = [];
  for (let i = 0; i < indice.itens.length; i += 1) {
    const t = indice.itens[i][1];
    if (tipos.has(t) && chaveAparada(indice, prontas, i) === alvo) achados.push(paraResultado(indice, i));
  }
  return achados;
}

/** Achado do catálogo extra (iniciação científica e eventos), que a busca mostra à parte dos itens de teses e TCCs. */
export const ehExtra = (i: ResultadoBusca) => i.colecoes.length > 0 && i.colecoes.every((c) => c.catalogo === 'extra');

const ehPapel = (i: ResultadoBusca) => PAPEIS_DA_PESSOA.includes(i.tipo);

function somarPapeis(nome: string, papeis: readonly ResultadoBusca[]): ResultadoBusca {
  const colecoes = new Map(papeis.flatMap((p) => p.colecoes).map((c) => [`${c.catalogo}\u0000${c.nome}`, c]));
  const porPapel = PAPEIS_DA_PESSOA.map((t): [TipoBusca, number] => [t, papeis.reduce((n, p) => n + (p.tipo === t ? p.registros : 0), 0)]).filter(([, n]) => n > 0);
  return { nome, tipo: 'Pessoa', registros: porPapel.reduce((t, [, n]) => t + n, 0), colecoes: [...colecoes.values()], papeis: porPapel };
}

/**
 * A lista de achados com cada pessoa uma vez só, no lugar do primeiro papel dela. O catálogo guarda
 * Autor, Orientador e Co-orientador como itens à parte; quem escolhia um deles carregava só aquele papel, e o
 * dossiê da pessoa oferecia o resto (17/12/2026). Grafias diferentes continuam em linhas separadas.
 */
export function juntarPapeis(itens: readonly ResultadoBusca[]): ResultadoBusca[] {
  const pessoas = new Map<string, ResultadoBusca[]>();
  for (const i of itens) if (ehPapel(i)) pessoas.set(i.nome.trim(), [...(pessoas.get(i.nome.trim()) ?? []), i]);
  return itens.flatMap((i) => {
    if (!ehPapel(i)) return [i];
    const papeis = pessoas.get(i.nome.trim())!;
    return papeis[0] === i ? [somarPapeis(i.nome, papeis)] : [];
  });
}

/**
 * A pessoa com todos os papéis que `achados` traz dela e todas as coleções deles, comparando pela chave de
 * busca, como o recorte. `nomes` são as grafias dela; a primeira nomeia o resultado.
 */
export function pessoaInteira(achados: readonly ResultadoBusca[], nomes: readonly string[]): ResultadoBusca | null {
  const alvos = new Set(nomes.map((n) => chaveBusca(n.trim())));
  const papeis = achados.filter((i) => ehPapel(i) && alvos.has(chaveBusca(i.nome.trim())));
  return papeis.length ? somarPapeis(nomes[0], papeis) : null;
}

/** O item do catálogo como a análise deve carregá-lo: um papel vira a pessoa inteira; o resto fica como é. */
export const itemInteiro = (indice: IndiceBusca, item: ResultadoBusca): ResultadoBusca =>
  ehPapel(item) ? pessoaInteira(itensDaEntidade(indice, 'Pessoa', item.nome), [item.nome]) ?? item : item;

/** Coleções a carregar para abrir o item, separadas pelos dois catálogos. */
export function colecoesDoItem(item: ResultadoBusca, orcamento = ORCAMENTO_DOWNLOAD_BYTES) {
  return colecoesDosItens([item], orcamento);
}
