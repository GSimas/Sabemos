import { colecoesDosItens, ehExtra, pessoaInteira, type ColecaoDoItem, type ResultadoBusca } from '@/lib/busca-global';
import { buscarNoIndice } from './indice-busca';
import type { Documento, TipoBusca } from '@/types';
import { mesmaSelecao } from '@/lib/selecao';
import { canonizar, grupoDe, usePessoas } from './pessoas';
import { mesmoRecorte, somarAoRecorte, type ItemRecorte } from '@/lib/recorte';
import { referenciaDocumento } from '@/lib/resultados';
import { PAPEIS_PESSOA } from '@/types';
import { carregarDados } from './calculos';
import { configRecorteRemoto } from '@/lib/config-indice';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { navigatePage } from './navigation';

/** A grafia exata de um nome entre as pessoas carregadas, sem contar espaços nas pontas; `null` se não estiver. */
export function nomeCarregado(docs: readonly Documento[], alvo: string): string | null {
  for (const d of docs) {
    for (const n of d.autores) if (n.trim() === alvo) return n;
    if (d.orientador?.trim() === alvo) return d.orientador;
    for (const n of d.co_orientadores) if (n.trim() === alvo) return n;
  }
  return null;
}

/**
 * Abre o dossiê de uma pessoa pelo nome dela no RI, o que a produção da CAPES traz em `sabemos`. Vale a grafia
 * unificada e o nome exato como está carregado. Fora da análise, o dossiê diz que não há registros e oferece
 * carregar a pessoa do acervo (somando à análise ou só ela), sem trocar nada sem perguntar.
 */
export function abrirPessoaPeloNome(nome: string): void {
  const alvo = canonizar(usePessoas.getState().mapa, nome).trim();
  const { docs, navegarPara } = useSabemosStore.getState();
  navegarPara('Pessoa', nomeCarregado(docs, alvo) ?? alvo);
}

const ehPessoa = (tipo: TipoBusca) => tipo === 'Pessoa' || (PAPEIS_PESSOA as readonly string[]).includes(tipo);

/**
 * A pessoa escolhida na busca com tudo o que o acervo tem dela: todos os papéis, sob todas as grafias
 * unificadas. A lista mostrada corta em 50 itens e pode não ter trazido um papel; a busca pelo nome exato
 * traz, porque ele vem antes de qualquer outro.
 */
export async function pessoaNoAcervo(nome: string, signal?: AbortSignal): Promise<ResultadoBusca | null> {
  const nomes = [...new Set([nome, ...(grupoDe(usePessoas.getState().grupos, nome)?.grafias ?? [])])];
  const achados = await Promise.all(nomes.map((n) => buscarNoIndice(n, 50, signal)));
  return pessoaInteira(achados.flatMap((a) => a.itens), nomes);
}

/** O que a busca da apresentação tem selecionado: itens soltos e coleções inteiras. */
export interface EscolhaAcervo {
  itens: readonly ResultadoBusca[];
  colecoes: readonly Pick<ColecaoDoItem, 'nome' | 'catalogo'>[];
}

/**
 * União das coleções a carregar: as escolhidas diretamente mais as dos itens.
 * Por padrão vêm todas as coleções em que os itens aparecem, para a análise bater
 * com os números da busca. Um `orcamento` em bytes limita o que os itens puxam,
 * somados; coleção escolhida de propósito entra sempre, fora dele. `omitidas`
 * conta as coleções dos itens que ficaram de fora.
 */
export function colecoesDaEscolha({ itens, colecoes }: EscolhaAcervo, orcamento = Infinity) {
  const programas = new Set<string>();
  const cursosTcc = new Set<string>();
  for (const c of colecoes) (c.catalogo === 'ppg' ? programas : cursosTcc).add(c.nome);
  // O que já vem inteiro por escolha direta não gasta o orçamento dos itens.
  const jaVem = (c: Pick<ColecaoDoItem, 'nome' | 'catalogo'>) => (c.catalogo === 'ppg' ? programas : cursosTcc).has(c.nome);
  const resto = itens.map((i) => ({ ...i, colecoes: i.colecoes.filter((c) => !jaVem(c)) }));
  const escolha = colecoesDosItens(resto, orcamento);
  escolha.programas.forEach((n) => programas.add(n));
  escolha.cursosTcc.forEach((n) => cursosTcc.add(n));
  return { programas: [...programas], cursosTcc: [...cursosTcc], omitidas: escolha.omitidas };
}

/**
 * Com o recorte servido pelo índice (ADR 005), itens não pagam o download das
 * coleções: o banco devolve só os registros deles, de todas as coleções. Se o
 * índice não responder, as coleções inteiras são baixadas.
 */
export function recorteRemotoAtivo(escolha: EscolhaAcervo): boolean {
  // O índice não tem iniciação científica nem eventos: uma escolha só deles baixa as coleções, que são pequenas.
  return escolha.itens.some((i) => !ehExtra(i)) && !!configRecorteRemoto();
}

/**
 * O recorte que a escolha define: a análise fica restrita aos itens pedidos, e
 * não às coleções inteiras que precisaram ser baixadas para alcançá-los. Uma
 * escolha só de coleções não recorta nada — ali o recorte É a coleção.
 *
 * Papéis de pessoa levam junto as outras grafias do grupo unificado: os
 * documentos gravados sob a grafia antiga são da mesma pessoa.
 */
export function recorteDaEscolha({ itens, colecoes }: EscolhaAcervo): ItemRecorte[] {
  if (itens.length === 0) return [];
  const grupos = usePessoas.getState().grupos;
  return [
    // A pessoa escolhida nos dois catálogos é um item só do recorte.
    ...itens.filter((i, n) => itens.findIndex((o) => o.tipo === i.tipo && o.nome === i.nome) === n).map((i): ItemRecorte => {
      const grafias = ehPessoa(i.tipo) ? grupoDe(grupos, i.nome)?.grafias : undefined;
      return grafias?.length ? { tipo: i.tipo, nome: i.nome, grafias } : { tipo: i.tipo, nome: i.nome };
    }),
    // Coleção escolhida de propósito entra inteira, ao lado dos itens.
    ...colecoes.map((c): ItemRecorte => ({ tipo: 'Coleção', nome: c.nome })),
  ];
}

/**
 * O dossiê que representa a escolha, quando existe um.
 *
 * Um item sozinho abre o próprio dossiê. Vários itens de pessoa que apontam
 * para o mesmo nome canônico — porque têm papéis diferentes, ou porque as
 * grafias foram unificadas — abrem o dossiê de `Pessoa`, que reúne os papéis.
 * Com coleções na escolha, ou com itens que não convergem, nenhum dossiê a
 * representaria: a análise abre no Dashboard.
 */
function alvoUnico({ itens, colecoes }: EscolhaAcervo): { tipo: TipoBusca; nome: string } | null {
  if (colecoes.length > 0 || itens.length === 0) return null;
  const mapa = usePessoas.getState().mapa;
  if (itens.length === 1) return { tipo: itens[0].tipo, nome: ehPessoa(itens[0].tipo) ? canonizar(mapa, itens[0].nome) : itens[0].nome };
  if (!itens.every((i) => ehPessoa(i.tipo))) return null;
  const nomes = new Set(itens.map((i) => canonizar(mapa, i.nome)));
  return nomes.size === 1 ? { tipo: 'Pessoa', nome: [...nomes][0] } : null;
}

function abrir(escolha: EscolhaAcervo) {
  const unico = alvoUnico(escolha);
  useSabemosStore.setState((s) => ({
    apresentacaoVista: true,
    ...(unico
      ? {
        rota: 'busca' as const,
        buscaTipo: unico.tipo,
        buscaTermo: unico.nome,
        ui: { ...s.ui, 'dossie.documento': undefined, 'busca.categoria': 'tudo' },
      }
      : { rota: 'dashboard' as const }),
  }));
}

/**
 * Abre a escolha da apresentação. Se a análise atual não tem exatamente essas
 * coleções, carrega as novas (substituindo a análise) e abre ao terminar.
 * Sempre com todas as coleções dos itens, sem perguntar: pelo índice, só os
 * registros deles; sem ele (ou se ele falhar), as coleções inteiras.
 */
export function abrirEscolhaDoAcervo(escolha: EscolhaAcervo): { carregando: boolean; colecoes: number; omitidas: number } {
  const { programas, cursosTcc, omitidas } = colecoesDaEscolha(escolha);
  const colecoes = programas.length + cursosTcc.length;
  if (colecoes === 0) return { carregando: false, colecoes, omitidas };
  const recorte = recorteDaEscolha(escolha);
  const s = useSabemosStore.getState();
  // Mesmas coleções com outro recorte é outra base: só reaproveita quando os dois batem.
  if (s.dadosCarregados && mesmaSelecao({ programas, cursosTcc }, { programas: s.programasSelecionados, cursosTcc: s.cursosTccSelecionados })
    && mesmoRecorte(recorte, s.recorte)) {
    abrir(escolha);
    return { carregando: false, colecoes, omitidas };
  }
  carregarDados(programas, cursosTcc, alvoUnico(escolha) ? 'trabalhos' : 'panorama', () => {
    if (useSabemosStore.getState().dadosCarregados) abrir(escolha);
  }, recorte);
  return { carregando: true, colecoes, omitidas };
}

/** O item de recorte de uma entidade do dossiê, com as grafias unificadas da pessoa. */
function itemRecorte(tipo: TipoBusca, nome: string): ItemRecorte {
  const grafias = ehPessoa(tipo) ? grupoDe(usePessoas.getState().grupos, nome)?.grafias : undefined;
  return grafias?.length ? { tipo, nome, grafias } : { tipo, nome };
}

/** Carrega a análise pedida e volta ao dossiê da entidade; se nada muda, só volta. */
function carregarEAbrirDossie(analise: { programas: string[]; cursosTcc: string[]; recorte: ItemRecorte[] }, tipo: TipoBusca, nome: string, mudou: boolean): boolean {
  const irAoDossie = () => useSabemosStore.setState((s) => ({
    apresentacaoVista: true, rota: 'busca' as const, buscaTipo: tipo, buscaTermo: nome,
    ui: { ...s.ui, 'dossie.documento': undefined },
  }));
  if (!mudou) { irAoDossie(); return false; }
  carregarDados(analise.programas, analise.cursosTcc, 'trabalhos', () => {
    if (useSabemosStore.getState().dadosCarregados) irAoDossie();
  }, analise.recorte);
  return true;
}

/**
 * Soma à análise ativa tudo o que o acervo tem sobre uma entidade do dossiê:
 * baixa as coleções dela que faltam e a acrescenta ao recorte. Devolve se
 * começou um carregamento.
 */
export function somarEntidadeAAnalise(tipo: TipoBusca, nome: string, colecoes: { programas: string[]; cursosTcc: string[] }): boolean {
  const s = useSabemosStore.getState();
  const soma = somarAoRecorte({ programas: s.programasSelecionados, cursosTcc: s.cursosTccSelecionados, recorte: s.recorte }, itemRecorte(tipo, nome), colecoes);
  return carregarEAbrirDossie(soma, tipo, nome, soma.mudou);
}

/** Troca a análise ativa por tudo o que o acervo tem sobre uma entidade do dossiê. */
export function analisarSoAEntidade(tipo: TipoBusca, nome: string, colecoes: { programas: string[]; cursosTcc: string[] }): boolean {
  const s = useSabemosStore.getState();
  const recorte = [itemRecorte(tipo, nome)];
  const mudou = !mesmaSelecao(colecoes, { programas: s.programasSelecionados, cursosTcc: s.cursosTccSelecionados }) || !mesmoRecorte(recorte, s.recorte);
  return carregarEAbrirDossie({ ...colecoes, recorte }, tipo, nome, mudou);
}

/**
 * Abandona o recorte e recarrega as mesmas coleções inteiras — o caminho de
 * volta para quem quer comparar o item com o resto da produção.
 */
export function ampliarParaColecoesInteiras(): void {
  const s = useSabemosStore.getState();
  if (!s.recorte.length || s.carregando) return;
  carregarDados(s.programasSelecionados, s.cursosTccSelecionados, 'panorama', undefined, []);
}

/**
 * Abre o dossiê de um registro exato numa única mudança de estado, sem entrada
 * a mais no histórico. `indice` é a posição em `docs`: é o que distingue dois
 * registros de mesmo título em coleções diferentes.
 */
export function abrirRegistro(docs: readonly Documento[], indice: number): void {
  const ref = referenciaDocumento(docs, indice);
  if (!ref) return;
  useSabemosStore.setState((s) => ({
    apresentacaoVista: true,
    rota: 'busca' as const,
    buscaTipo: 'Documento' as const,
    buscaTermo: ref.titulo,
    ui: { ...s.ui, 'dossie.documento': ref },
  }));
}

/** Termo que a busca da apresentação deve assumir na próxima montagem. */
export const CHAVE_BUSCA_PENDENTE = 'inicio.busca.pendente';

/**
 * Leva um termo solto para a busca da apresentação, já digitado. É o destino do
 * nome que o UFSCão citou e que não é item exato do acervo — um tema com as
 * palavras dele, por exemplo: a busca mostra o que o acervo tem de parecido, e
 * quem clicou escolhe, em vez de o Sabemos adivinhar a obra.
 */
export function buscarNaApresentacao(termo: string) {
  useSabemosStore.setState((s) => ({ ui: { ...s.ui, [CHAVE_BUSCA_PENDENTE]: termo } }));
  navigatePage('inicio');
}
