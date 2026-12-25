/**
 * O corpo de uma resposta do UFSCão sobre o acervo, num lugar só.
 *
 * Existe porque a mesma resposta aparece em duas telas: na conversa da tela
 * inicial, onde nasce, e no painel flutuante das páginas de análise, que a herda
 * para a pergunta de seguimento fazer sentido (ADR 004, E1 — o flutuante
 * continua respondendo só sobre as coleções carregadas, mas não finge que a
 * conversa começou agora). Renderizar nos dois lugares pelo mesmo código é o que
 * impede a herdada de virar uma versão pior da original.
 */
import { useCallback, useEffect, useMemo, type MouseEvent } from 'react';
import { AcoesDaResposta } from './AcoesDaResposta';
import { TextoDoUFSCao } from './TextoDoUFSCao';
import { itemDoAcervo, itemInteiro, itensDaEntidade, termoDoAcervo, type IndiceBusca, type ResultadoBusca } from '@/lib/busca-global';
import { markdownParaHtml } from '@/lib/markdown';
import { dicionarioDeItens, realcarMencoes, type Mencao } from '@/lib/mencoes';
import {
  CHAVE_CONVERSA_ACERVO, TURNOS_HERDADOS, citacoesInvalidas, fontesDaAmostra, realcarCitacoes,
  type Fonte, type Panorama, type PanoramaExtras,
} from '@/lib/ufscao-acervo';
import { abrirEscolhaDoAcervo, buscarNaApresentacao } from '@/services/abrir-item';
import { Expander, Progresso } from '@/components/ui/primitives';
import type { Voto } from '@/lib/feedback';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { PAPEIS_PESSOA, type TipoBusca } from '@/types';

/** Qual item da conversa disparou um download, para a tela poder dizer isso. */
const CHAVE_ABRINDO = 'acervo.abrindo';
const CAMPOS_DE_PESSOA = new Set(['nome', 'orientador', 'orientando', 'rotulo', 'autor', 'pessoa', 'coorientador', 'co_orientador']);

/** O mínimo que este módulo precisa saber de uma resposta, sem depender do serviço. */
export interface RespostaRenderizavel {
  pergunta: string;
  texto: string;
  panorama: Panorama | null;
  extras?: PanoramaExtras | null;
  dados: { linhas: Record<string, unknown>[] } | null;
}

/**
 * O que o banco devolveu nesta resposta — pessoas, títulos, palavras-chave e
 * macrotemas — vira botão onde aparecer no texto. O resto que o modelo citar
 * só vira botão se ele o marcar com `[[ ]]`.
 */
export function itensDaResposta(r: RespostaRenderizavel): Mencao[] {
  const itens: Mencao[] = [];
  const item = (tipo: TipoBusca) => (nome: unknown) => { if (typeof nome === 'string' && nome.trim()) itens.push({ tipo, nome }); };
  const pessoa = (nome: unknown) => { if (typeof nome === 'string' && nome.includes(',')) itens.push({ tipo: 'Pessoa', nome }); };
  for (const [nome] of r.panorama?.principais_orientadores ?? []) pessoa(nome);
  for (const o of [...(r.panorama?.amostra ?? []), ...(r.extras?.amostra ?? [])]) {
    item('Documento')(o.titulo);
    (o.autores ?? []).forEach(pessoa);
    (o.orientador ?? '').split('; ').forEach(pessoa);
    (o.palavras_chave ?? []).forEach(item('Palavra-chave'));
  }
  for (const [nome] of r.panorama?.por_macrotema ?? []) item('Macrotema')(nome);
  (r.panorama?.palavras_chave_casadas ?? []).forEach(item('Palavra-chave'));
  for (const linha of r.dados?.linhas ?? []) {
    for (const [campo, valor] of Object.entries(linha)) {
      if (CAMPOS_DE_PESSOA.has(campo)) pessoa(valor);
      else if (campo === 'titulo') item('Documento')(valor);
      else if (campo === 'macrotema') item('Macrotema')(valor);
      else if (campo === 'palavra_chave') item('Palavra-chave')(valor);
    }
  }
  return itens;
}

/**
 * Abre no Motor de Busca o que a resposta citou. Sem base carregada, o item é
 * achado no catálogo global e as coleções dele são carregadas — o mesmo caminho
 * da busca da tela inicial. Fora dos títulos, a comparação tolera acento e
 * caixa: o modelo escreve "Da Silva" onde o acervo guarda "da Silva".
 */
export function abrirNoMotor(indice: IndiceBusca | undefined, tipo: TipoBusca, nome: string, url?: string | null, daFonte?: ResultadoBusca) {
  const itens: ResultadoBusca[] = daFonte ? [daFonte] : !indice ? []
    : tipo === 'Documento' ? [itemDoAcervo(indice, 'Documento', nome)].filter((i): i is ResultadoBusca => !!i)
    : itensDaEntidade(indice, tipo, nome).slice(0, tipo === 'Pessoa' || (PAPEIS_PESSOA as readonly string[]).includes(tipo) ? 1 : undefined).map((i) => itemInteiro(indice, i));
  if (itens.length) {
    const r = abrirEscolhaDoAcervo({ itens, colecoes: [] });
    // Abrir um item pode exigir baixar as coleções dele, o que leva segundos.
    // Sem marcar isso, o clique na citação não produz nada visível e parece quebrado.
    if (r.carregando) useSabemosStore.setState((s) => ({ ui: { ...s.ui, [CHAVE_ABRINDO]: { nome, colecoes: r.colecoes } } }));
    return r;
  }
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
  else buscarNaApresentacao(nome);
  return { carregando: false, colecoes: 0, omitidas: 0 };
}

/**
 * Abre a obra de uma citação. A iniciação científica e os eventos não estão no catálogo principal, e nem precisam:
 * a fonte já traz a coleção, que é o que falta para carregar a obra.
 */
const abrirFonte = (indice: IndiceBusca | undefined, f: Fonte) => abrirNoMotor(indice, 'Documento', f.titulo, f.url,
  f.documentoId.startsWith('extra:') ? { nome: f.titulo, tipo: 'Documento', registros: 1, colecoes: [{ nome: f.colecao, catalogo: 'extra' }] } : undefined);

/**
 * Clique num nome da resposta. `Termo` é o que o modelo marcou sem que o
 * contexto o trouxesse: o tipo sai do acervo inteiro, e o que nem lá existe
 * vai para a busca da apresentação.
 */
export function abrirMencao(indice: IndiceBusca | undefined, tipo: string, nome: string, url?: string | null) {
  const achado = tipo === 'Termo' && indice ? termoDoAcervo(indice, nome) : null;
  if (tipo === 'Termo' && !achado) { buscarNaApresentacao(nome); return; }
  const real = (achado?.tipo ?? tipo) as TipoBusca;
  const papel = (PAPEIS_PESSOA as readonly string[]).includes(real) ? 'Pessoa' : real;
  abrirNoMotor(indice, papel, achado?.nome ?? nome, url);
}

/**
 * O que acontece depois do clique numa citação ou num nome: as coleções do item
 * são baixadas antes de o Motor de Busca abrir. Uma linha por superfície, e não
 * uma por turno — o carregamento é do aplicativo inteiro, não da resposta.
 */
export function AberturaEmCurso() {
  const abrindo = useSabemosStore((s) => s.ui[CHAVE_ABRINDO]) as { nome: string; colecoes: number } | undefined;
  const carregando = useSabemosStore((s) => s.carregando);
  const progresso = useSabemosStore((s) => s.progressoCarregamento);
  const mensagem = useSabemosStore((s) => s.mensagemCarregamento);
  useEffect(() => {
    if (!carregando && abrindo) useSabemosStore.setState((s) => ({ ui: { ...s.ui, [CHAVE_ABRINDO]: undefined } }));
  }, [carregando, abrindo]);
  if (!abrindo) return null;
  const quantas = `${abrindo.colecoes} ${abrindo.colecoes === 1 ? 'coleção' : 'coleções'}`;
  return <div className="info mt-3 text-xs">
    <Progresso valor={progresso} texto={mensagem || `Abrindo “${abrindo.nome}”: baixando ${quantas} do acervo…`} />
  </div>;
}

/**
 * Texto da resposta com `[n]` e nomes do acervo clicáveis. `fontes` vem de fora
 * porque a resposta aprofundada cita outra lista que a leitura padrão.
 */
export function CorpoDaResposta({ resposta: r, fontes, indice }: {
  resposta: RespostaRenderizavel;
  fontes: readonly Fonte[];
  indice: IndiceBusca | undefined;
}) {
  const dic = useMemo(() => dicionarioDeItens(itensDaResposta(r)), [r]);
  const paraHtml = useCallback((t: string) => realcarMencoes(realcarCitacoes(markdownParaHtml(t), fontes), dic), [fontes, dic]);
  const invalidas = useMemo(() => citacoesInvalidas(r.texto, fontes.length), [r.texto, fontes.length]);

  const clique = (e: MouseEvent<HTMLDivElement>) => {
    const alvo = (e.target as HTMLElement).closest<HTMLElement>('[data-fonte],[data-mencao]');
    if (!alvo) return;
    const { fonte, mencao, nome } = alvo.dataset;
    if (fonte) { const f = fontes.find((x) => x.numero === Number(fonte)); if (f) abrirFonte(indice, f); return; }
    if (!mencao || !nome) return;
    const citada = mencao === 'Documento' ? fontes.find((f) => f.titulo === nome) : undefined;
    if (citada) abrirFonte(indice, citada); else abrirMencao(indice, mencao, nome);
  };

  return <>
    <TextoDoUFSCao texto={r.texto} paraHtml={paraHtml} aoClicar={clique} />
    {invalidas.length > 0 && <p className="erro mt-2 text-xs">A resposta cita {invalidas.map((n) => `[${n}]`).join(', ')}, que não existe entre as fontes consultadas. Desconsidere essas citações.</p>}
  </>;
}

/** Lista recolhível das obras que a resposta podia citar. */
export function FontesDaResposta({ fontes, total, rotulo, indice }: {
  fontes: readonly Fonte[];
  total?: number;
  rotulo: string;
  indice: IndiceBusca | undefined;
}) {
  if (!fontes.length) return null;
  return <details className="mt-3 text-xs">
    <summary className="cursor-pointer text-slate-300">{rotulo} ({fontes.length}{total ? ` de ${total.toLocaleString('pt-BR')} obras encontradas` : ''})</summary>
    <ol className="mt-2 space-y-1">
      {fontes.map((f) => <li key={f.numero}>
        <button type="button" className="text-left text-eco-accent underline" onClick={() => abrirFonte(indice, f)}>[{f.numero}] {f.titulo}</button>
        {' '}<span className="text-slate-400">· {f.ano ?? 'sem ano'} · {f.colecao}{f.origem === 'significado' ? ' · achada por significado' : ''}</span>
        {f.url && <a href={f.url} target="_blank" rel="noopener noreferrer" className="ml-1" title="Fonte original, em nova aba">↗<span className="sr-only"> (abre a fonte original)</span></a>}
      </li>)}
    </ol>
  </details>;
}

export const fontesDaResposta = (r: RespostaRenderizavel) => fontesDaAmostra(r.panorama, r.extras);

/** Guarda o voto na conversa da tela inicial, que as duas telas mostram. */
const votarNoAcervo = (id: number, voto: Voto) => useSabemosStore.setState((s) => ({
  ui: { ...s.ui, [CHAVE_CONVERSA_ACERVO]: ((s.ui[CHAVE_CONVERSA_ACERVO] as RespostaHerdada[] | undefined) ?? []).map((r) => (r.id === id ? { ...r, voto } : r)) },
}));

/** Um turno da tela inicial como o painel flutuante precisa ve-lo. */
interface RespostaHerdada extends RespostaRenderizavel {
  id: number;
  modelo?: string;
  voto?: Voto;
  aprofundamento?: { fontes: Fonte[] };
}

/**
 * A conversa da tela inicial, mostrada no painel flutuante das páginas de
 * análise. Só leitura: ela pertence à outra superfície, e continuar a partir
 * dela é papel do campo de pergunta do painel, que responde sobre as coleções
 * carregadas. Vem recolhida porque o assunto do painel é a análise atual.
 */
export function ConversaHerdada({ indice }: { indice: IndiceBusca | undefined }) {
  const conversa = useSabemosStore((s) => s.ui[CHAVE_CONVERSA_ACERVO]) as RespostaHerdada[] | undefined;
  if (!conversa?.length) return null;
  const levados = Math.min(conversa.length, TURNOS_HERDADOS);
  return <Expander titulo={`Conversa da tela inicial (${conversa.length} ${conversa.length === 1 ? 'pergunta' : 'perguntas'})`} persistir={false}>
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-slate-400">
        Estas respostas vieram da tela inicial e cobrem o <strong>acervo inteiro</strong>, pelo índice.
        O UFSCão daqui responde sobre as <strong>coleções carregadas</strong>: {levados === conversa.length ? 'elas vão' : `as ${levados} últimas vão`} junto
        com a sua próxima pergunta, para o seguimento fazer sentido, mas as contagens e os números continuam valendo só para o recorte de cada resposta.
      </p>
      {conversa.map((r) => <div key={r.id} className="space-y-1 border-l-2 border-eco-border pl-3">
        <p className="text-xs font-semibold text-slate-300">{r.pergunta}</p>
        <div className="text-sm">
          <CorpoDaResposta resposta={r} fontes={r.aprofundamento?.fontes ?? fontesDaResposta(r)} indice={indice} />
          {/* Sem refazer: a conversa é da tela inicial, e só lá ela continua. */}
          <AcoesDaResposta texto={r.texto} pergunta={r.pergunta} tela="acervo" modelo={r.modelo} voto={r.voto} fontes={fontesDaResposta(r)} aoVotar={(voto) => votarNoAcervo(r.id, voto)} />
        </div>
      </div>)}
    </div>
  </Expander>;
}
