import { useCallback, useDeferredValue, useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { Check, Info, Rocket, Search, X } from 'lucide-react';
import { chaveBusca, cn, termosBusca } from '@/lib/utils';
import { ehExtra, juntarPapeis, type ResultadoBusca } from '@/lib/busca-global';
import { buscarNoIndice, completarIndiceDeBusca, prepararIndiceDeBusca } from '@/services/indice-busca';
import { configBuscaRemota } from '@/lib/config-indice';
import { carregarCobertura, type ColecaoCobertura } from '@/lib/colecoes';
import { abrirEscolhaDoAcervo, CHAVE_BUSCA_PENDENTE, colecoesDaEscolha, pessoaNoAcervo, recorteRemotoAtivo } from '@/services/abrir-item';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { useNavigation } from '@/services/navigation';
import { Progresso } from '@/components/ui/primitives';
import { Janela } from './Janela';
import { DetalhesCobertura, resumoCobertura } from './ColecoesPicker';
import { UnificarPessoas, ehPessoa, type Candidato } from './UnificarPessoas';
import { grupoDe, usePessoas } from '@/services/pessoas';

/** Com o índice ligado (ADR 006), a busca responde antes de o catálogo chegar. */
const BUSCA_REMOTA = !!configBuscaRemota();

// Um formatador só: `toLocaleString` monta um a cada chamada, e a lista re-renderiza a cada tecla.
const NUMERO = new Intl.NumberFormat('pt-BR');
const plural = (n: number, um: string, varios: string) => `${NUMERO.format(n)} ${n === 1 ? um : varios}`;
const ACERVO = { ppg: 'Pós-Graduação', tcc: 'Graduação', extra: 'Iniciação científica e eventos' } as const;
/** Coleções são poucas e grossas: um punhado no topo basta para não abafar os itens. */
const MAX_COLECOES = 8;

type Opcao =
  | { kind: 'item'; chave: string; nome: string; item: ResultadoBusca }
  | { kind: 'colecao'; chave: string; nome: string; colecao: ColecaoCobertura };

/** "108 registros", e na pessoa também quantos em cada papel. A mesma pessoa pode vir duas vezes, uma por catálogo. */
const contagem = (i: ResultadoBusca) => `${ehExtra(i) ? `${ACERVO.extra} · ` : ''}${plural(i.registros, 'registro', 'registros')}${i.papeis ? ` (${i.papeis.map(([p, n]) => `${p.toLowerCase()} ${NUMERO.format(n)}`).join(', ')})` : ''}`;

const chaveItem = (i: ResultadoBusca) => `${ehExtra(i) ? 'extra' : 'item'}:${i.tipo}:${i.nome}`;
const etiqueta = (o: Opcao) => (o.kind === 'colecao' ? 'Coleção' : o.item.tipo);
const chaveColecao = (c: { tipo: string; nome: string }) => `colecao:${c.tipo}:${c.nome}`;

/**
 * Busca da apresentação: acha itens soltos (documento, pessoa, palavra-chave) e
 * coleções inteiras sem carregar nada. A escolha é múltipla; carregar traz a
 * união das coleções de tudo que estiver selecionado, recortada nos itens
 * escolhidos. O catálogo (~5 MB) só é baixado quando o campo recebe foco.
 *
 * O campo é a âncora visual da tela e nunca sai do lugar, sem que nada da
 * seleção cubra o resto da apresentação: a bandeja acima tem altura reservada
 * (rola por dentro em vez de crescer), as ações à direita estão sempre montadas
 * (aparecer e sumir mudaria a largura do campo) e a única coisa flutuante é a
 * lista de resultados, que some assim que a escolha é feita.
 */
export function BuscaGlobal() {
  const [ativada, setAtivada] = useState(false);
  const [texto, setTexto] = useState('');
  const consulta = useDeferredValue(texto);
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const [escolhidos, setEscolhidos] = useState<Opcao[]>([]);
  /** Muda a cada escolha para reiniciar o anel do campo; é identidade, não contagem. */
  const [pulso, setPulso] = useState(0);
  const [envio, setEnvio] = useState<{ colecoes: number; omitidas: number } | null>(null);
  const campoId = useId();
  const listaId = useId();
  const statusId = useId();

  const carregada = useSabemosStore((s) => s.dadosCarregados);
  const carregando = useSabemosStore((s) => s.carregando);
  const mensagem = useSabemosStore((s) => s.mensagemCarregamento);
  const progresso = useSabemosStore((s) => s.progressoCarregamento);
  const erro = useSabemosStore((s) => s.erroCarregamento);
  // A apresentação não tem o painel de histórico; o aviso de link direto
  // ("carregue as coleções para abrir a página pedida") apareceria em lugar nenhum.
  const aviso = useNavigation((n) => n.notice);
  // Termo mandado de fora (um nome citado pelo UFSCão): entra no campo, com a lista aberta.
  const pendente = useSabemosStore((s) => s.ui[CHAVE_BUSCA_PENDENTE]) as string | undefined;
  useEffect(() => {
    if (!pendente) return;
    useSabemosStore.setState((s) => ({ ui: { ...s.ui, [CHAVE_BUSCA_PENDENTE]: undefined } }));
    setTexto(pendente); setAtivada(true); setAberta(true); setAtivo(-1);
    document.getElementById(campoId)?.focus();
  }, [pendente, campoId]);

  // O catálogo é baixado, descomprimido e normalizado no `busca.worker`; a
  // página só recebe as respostas de cada consulta.
  const catalogo = useQuery({
    queryKey: ['indice-busca-worker'],
    queryFn: ({ signal }) => prepararIndiceDeBusca(signal),
    enabled: ativada,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  // Os títulos de documento chegam depois do resto do catálogo; quando chegam,
  // a consulta é refeita no catálogo inteiro.
  const completo = useQuery({
    queryKey: ['indice-busca-completo'],
    queryFn: ({ signal }) => completarIndiceDeBusca(signal),
    enabled: !!catalogo.data,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  const cobertura = useQuery({
    queryKey: ['colecoes-cobertura', 5],
    queryFn: ({ signal }) => carregarCobertura(signal),
    enabled: ativada,
    staleTime: Infinity,
    retry: 1,
  });
  const buscavel = consulta.trim().length >= 2;
  const achados = useQuery({
    queryKey: ['busca-acervo', consulta, !!completo.data],
    queryFn: ({ signal }) => buscarNoIndice(consulta, 50, signal),
    // Sem o índice, espera a primeira parte do catálogo; com ele, o worker
    // pergunta ao Supabase e só espera o catálogo se o índice falhar.
    enabled: ativada && buscavel && (BUSCA_REMOTA || !!catalogo.data),
    staleTime: Infinity,
    gcTime: 60_000,
    // Enquanto a resposta da nova consulta não chega, a lista anterior fica.
    placeholderData: keepPreviousData,
  });
  // A resposta que corresponde à consulta atual, e não a que ficou de uma anterior.
  const respondida = !!achados.data && !achados.isPlaceholderData;

  // Nome e acervo de cada coleção já normalizados: a lista é filtrada a cada tecla.
  const chavesColecoes = useMemo(
    () => (cobertura.data?.colecoes ?? []).map((c) => chaveBusca(`${c.nome} ${ACERVO[c.tipo]}`)),
    [cobertura.data],
  );
  const resultados = useMemo<Opcao[]>(() => {
    if (!buscavel) return [];
    // Mesma regra de `correspondeBusca`: todos os termos, em qualquer ordem.
    const termos = termosBusca(consulta);
    // Coleções primeiro: são o recorte mais amplo e a lista de itens é longa.
    const colecoes = (cobertura.data?.colecoes ?? [])
      .filter((_, i) => termos.every((t) => chavesColecoes[i].includes(t)))
      .sort((a, b) => b.total - a.total)
      .slice(0, MAX_COLECOES)
      .map((colecao): Opcao => ({ kind: 'colecao', chave: chaveColecao(colecao), nome: colecao.nome, colecao }));
    // Cada pessoa uma vez, com os papéis somados: escolher alguém carrega tudo dela.
    // A iniciação científica e os eventos vêm depois e em linhas próprias: não somam aos registros de teses e TCCs.
    const itens = [...juntarPapeis(achados.data?.itens ?? []), ...(achados.data?.extras ?? [])].map((item): Opcao => ({ kind: 'item', chave: chaveItem(item), nome: item.nome, item }));
    return [...colecoes, ...itens];
  }, [buscavel, achados.data, cobertura.data, chavesColecoes, consulta]);

  useEffect(() => {
    if (ativo >= 0) document.getElementById(`${listaId}-${ativo}`)?.scrollIntoView({ block: 'nearest' });
  }, [ativo, listaId]);

  const marcados = useMemo(() => new Set(escolhidos.map((e) => e.chave)), [escolhidos]);
  const alternar = (o: Opcao) => {
    setEnvio(null);
    setPulso((n) => n + 1);
    setEscolhidos((atual) => atual.some((e) => e.chave === o.chave) ? atual.filter((e) => e.chave !== o.chave) : [...atual, o]);
  };

  const grupos = usePessoas((s) => s.grupos);
  // Cada pessoa escolhida, com todos os papéis e coleções dela no acervo inteiro. Se a consulta falhar,
  // vale o que a lista trouxe.
  const pessoas = useMemo(() => escolhidos.flatMap((e) => e.kind === 'item' && ehPessoa(e.item.tipo) && !ehExtra(e.item) ? [e.item.nome] : []), [escolhidos]);
  const inteiras = useQueries({
    queries: pessoas.map((nome) => ({
      queryKey: ['pessoa-no-acervo', nome, grupoDe(grupos, nome)?.grafias ?? []],
      queryFn: ({ signal }: { signal: AbortSignal }) => pessoaNoAcervo(nome, signal),
      staleTime: Infinity,
      retry: 1,
    })),
    combine: (r) => ({ itens: r.map((x) => x.data ?? null), pendente: r.some((x) => x.isPending) }),
  });
  const itemCompleto = useCallback((i: ResultadoBusca) => (ehExtra(i) ? i : inteiras.itens[pessoas.indexOf(i.nome)] ?? i), [inteiras, pessoas]);
  /** O item como será carregado: a pessoa, inteira; o resto, como veio na lista. */
  const itemDe = (e: Opcao & { kind: 'item' }) => ehPessoa(e.item.tipo) ? itemCompleto(e.item) : e.item;
  const escolha = useMemo(() => ({
    itens: escolhidos.flatMap((e) => e.kind === 'item' ? [ehPessoa(e.item.tipo) ? itemCompleto(e.item) : e.item] : []),
    colecoes: escolhidos.flatMap((e) => e.kind === 'colecao' ? [{ nome: e.colecao.nome, catalogo: e.colecao.tipo }] : []),
  }), [escolhidos, itemCompleto]);
  // Sempre todas as coleções em que os itens aparecem: a análise bate com os números da busca.
  const previa = useMemo(() => colecoesDaEscolha(escolha), [escolha]);
  const totalColecoes = previa.programas.length + previa.cursosTcc.length;
  const totalItens = escolha.itens.length;
  /** Itens servidos pelo índice: a análise traz todas as coleções deles, sem baixá-las. */
  const remoto = useMemo(() => recorteRemotoAtivo(escolha), [escolha]);
  /** Quantas coleções a análise vai cobrir. */
  const colecoesAlvo = totalColecoes;
  /** Volume comprimido que um conjunto de coleções vai baixar. */
  const mibDe = useCallback((p: { programas: string[]; cursosTcc: string[] }) => cobertura.data
    ? cobertura.data.colecoes.filter((c) => (c.tipo === 'ppg' ? p.programas : p.cursosTcc).includes(c.nome))
      .reduce((total, c) => total + c.downloadBytes, 0) / 1024 / 1024
    : null, [cobertura.data]);
  const downloadMiB = useMemo(() => mibDe(previa), [mibDe, previa]);
  // Só pessoas entram na fusão; coleções e temas ficam de fora.
  const candidatos = useMemo<Candidato[]>(
    () => escolhidos.flatMap((e) => e.kind === 'item' && ehPessoa(e.item.tipo) && !ehExtra(e.item) ? [{ nome: e.item.nome, tipo: e.item.tipo, registros: e.item.registros }] : []),
    [escolhidos],
  );
  /** O nome canônico para o qual esta grafia já aponta, quando houver fusão salva. */
  const fundidoEm = (e: Opcao) => {
    if (e.kind !== 'item' || !ehPessoa(e.item.tipo)) return null;
    const g = grupoDe(grupos, e.item.nome);
    return g && g.canonico !== e.item.nome ? g.canonico : null;
  };

  /** Carrega todas as coleções da escolha, sem perguntar quantas. */
  const carregar = () => {
    setAberta(false);
    const resultado = abrirEscolhaDoAcervo(escolha);
    setEnvio(resultado.carregando ? { colecoes: resultado.colecoes, omitidas: resultado.omitidas } : null);
  };

  const teclar = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = resultados.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAberta(true);
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      setAtivo((i) => (!n ? -1 : i < 0 ? (passo > 0 ? 0 : n - 1) : (i + passo + n) % n));
    } else if (e.key === 'Enter' && aberta && n > 0) {
      e.preventDefault();
      alternar(resultados[ativo >= 0 ? ativo : 0]);
    } else if (e.key === 'Escape' && aberta) {
      e.preventDefault();
      setAberta(false);
    }
  };

  const visivel = aberta && resultados.length > 0 && !carregando;
  // Com o índice ligado, nada a preparar antes da primeira consulta: ela já responde.
  const semResposta = !catalogo.data && !achados.data && (!BUSCA_REMOTA || achados.isFetching);
  const preparando = ativada && (!cobertura.data || semResposta) && !catalogo.isError && !cobertura.isError;
  // Resposta só da primeira parte do catálogo: faltam os títulos de documento.
  const parcial = respondida && !achados.data?.completo;
  const status = carregando
    ? `Carregando ${remoto ? 'o recorte de ' : ''}${plural(envio?.colecoes ?? colecoesAlvo, 'coleção', 'coleções')}. Aguarde o fim do carregamento para continuar.`
    : erro && envio !== null
      ? `Não foi possível carregar a seleção: ${erro}`
      : catalogo.isError && !respondida
        ? 'Não foi possível preparar a busca em todo o acervo. Recarregue a página para tentar de novo.'
        : preparando
          ? 'Preparando a busca em todo o acervo...'
          : parcial && escolhidos.length === 0 && texto.trim().length >= 2
            ? completo.isError
              ? 'Os títulos dos documentos não puderam ser carregados: a busca mostra pessoas, palavras-chave e macrotemas.'
              : 'Buscando em pessoas, palavras-chave e macrotemas. Os títulos dos documentos ainda estão chegando...'
          : texto.trim().length >= 2 && consulta === texto && respondida && resultados.length === 0
            ? 'Nenhum item ou coleção encontrado em todo o acervo.'
            : totalItens > 0
              // A honestidade do recorte começa aqui: o download é por coleção,
              // mas a análise será apenas dos itens escolhidos.
              ? `${plural(escolhidos.length, 'seleção', 'seleções')} · a análise mostrará só os documentos, pessoas e temas ${totalItens === 1 ? 'deste item' : 'destes itens'}, buscados em ${plural(colecoesAlvo, 'coleção', 'coleções')}${remoto ? ' pelo índice do acervo' : ''}.`
              : escolhidos.length > 0
                ? `${plural(escolhidos.length, 'seleção', 'seleções')} · ${plural(totalColecoes, 'coleção será carregada', 'coleções serão carregadas')} por inteiro.`
                : carregada
                  ? 'Busque itens ou coleções. Carregar substitui a análise atual pela nova seleção.'
                  : '';

  // O marco de busca nomeia o bloco para leitores de tela e dá ao tour guiado
  // um alvo que engloba campo, sugestões e o botão de carregar — durante o tour
  // só o que está dentro do recorte aceita clique.
  return (
    <div role="search" aria-label="Busca no acervo" className="mt-7 w-full max-w-2xl text-left">
      {/* Bandeja da seleção. A altura é fixa de propósito: reservar o espaço é o
          único jeito de, ao mesmo tempo, não empurrar a barra quando a seleção
          cresce e não cobrir nada da tela — um painel flutuante só troca um
          problema pelo outro. O que não couber rola aqui dentro, e o detalhe de
          cada item abre em janela, onde tem espaço para respirar. */}
      <div role="group" aria-label="Seleção atual"
        className={cn('flex h-32 flex-col rounded-lg border p-3', escolhidos.length ? 'border-eco-accent/40 bg-eco-accent/5' : 'border-dashed border-eco-border')}>
        {escolhidos.length === 0
          ? <p className="m-auto text-center text-xs text-slate-400">O que você escolher na busca aparece aqui. Nada é baixado até você confirmar.</p>
          : <>
            <div className="flex shrink-0 items-center justify-between gap-2">
              <p className="min-w-0 text-xs text-slate-300">
                {plural(escolhidos.length, 'seleção', 'seleções')} · {plural(colecoesAlvo, 'coleção', 'coleções')}
                {/* Em telas estreitas o volume quebraria a linha do resumo e comeria a altura das tags; ele está inteiro nos detalhes. */}
                {remoto ? <span className="hidden sm:inline"> · pelo índice</span> : downloadMiB !== null && <span className="hidden sm:inline"> · ~{downloadMiB.toFixed(2)} MiB</span>}
              </p>
              <Janela titulo="Detalhes da seleção" descricao="Cobertura, metadados e volume de cada item antes de carregar." larga
                trigger={<button type="button" className="btn shrink-0 px-2.5 py-1 text-xs"><Info size={13} className="shrink-0" /> Detalhes</button>}>
                <div className="space-y-2">
                  {escolhidos.map((e) => (
                    <div key={e.chave} className="eco-selecao-item rounded-lg border border-eco-border bg-eco-panel p-3">
                      <p className="flex items-start justify-between gap-3">
                        <span className="min-w-0 break-words text-sm font-semibold">{e.nome}</span>
                        <span className="shrink-0 rounded-full border border-eco-border px-2 py-0.5 text-[.7rem] text-eco-accent">{etiqueta(e)}</span>
                      </p>
                      {e.kind === 'colecao' ? <>
                        <p className="mt-1 text-sm text-slate-200">{ACERVO[e.colecao.tipo]} · {resumoCobertura(e.colecao)}</p>
                        {e.colecao.total === 0 && <p className="mt-1 text-xs text-amber-200">Sem registros neste recorte local. Isso não significa ausência de produção no repositório.</p>}
                        <details><summary className="min-h-11 cursor-pointer py-3 text-sm text-eco-accent">Conferir metadados de {e.nome}</summary><DetalhesCobertura c={e.colecao} /></details>
                      </> : (<>
                        <p className="mt-1 text-sm text-slate-200">
                          {contagem(itemDe(e))} · aparece em {plural(itemDe(e).colecoes.length, 'coleção', 'coleções')}
                          {itemDe(e).colecoes.length === 1 && `: ${itemDe(e).colecoes[0].nome}`}
                        </p>
                        {fundidoEm(e) && <p className="mt-1 text-xs text-eco-accent">Unificado em “{fundidoEm(e)}”: os trabalhos das duas grafias entram juntos.</p>}
                      </>)}
                    </div>
                  ))}
                  {remoto && <p className="text-xs text-slate-400">O índice do acervo traz só os registros destes itens, de todas as {plural(totalColecoes, 'coleção', 'coleções')}, sem baixá-las inteiras. Se ele não responder, as coleções são carregadas inteiras.</p>}
                  {downloadMiB !== null && !remoto && <p className="text-xs text-slate-400">Download aproximado: {downloadMiB.toFixed(2)} MiB comprimidos. Coleções podem conter registros sobrepostos; somar volumes não produz um total de trabalhos únicos.</p>}
                </div>
              </Janela>
            </div>
            <ul className="mt-2 flex min-h-0 flex-wrap content-start gap-1.5 overflow-y-auto overscroll-contain pr-1">
              {escolhidos.map((e) => (
                <li key={e.chave} className="eco-selecao-chip h-fit">
                  <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-eco-accent/40 bg-eco-accent/10 py-1 pl-2.5 pr-1 text-xs text-eco-accent">
                    <span className="min-w-0 break-words">{e.nome}</span>
                    <span className="shrink-0 text-[.65rem] text-slate-400">{e.kind === 'item' && ehExtra(e.item) ? ACERVO.extra : etiqueta(e)}</span>
                    <button type="button" disabled={carregando} onClick={() => alternar(e)} aria-label={`Remover ${e.nome}`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-60"><X size={12} /></button>
                  </span>
                </li>
              ))}
            </ul>
          </>}
      </div>

      {/* Rótulo só para leitor de tela: o placeholder e o marco de busca já dizem o que o campo faz. */}
      <label htmlFor={campoId} className="sr-only">Pesquise em todo o acervo</label>
      {/* `relative` só para a lista de resultados, que é a única coisa flutuante
          daqui: ela some ao escolher, e nada da seleção depende dela. */}
      <div className="relative mt-3">
        {/* Ações à direita, sempre montadas: aparecer e sumir mudaria a largura do campo. */}
        <div className="flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              id={campoId}
              role="combobox"
              aria-expanded={visivel}
              aria-controls={listaId}
              aria-autocomplete="list"
              aria-describedby={statusId}
              aria-activedescendant={visivel && ativo >= 0 ? `${listaId}-${ativo}` : undefined}
              autoComplete="off"
              spellCheck={false}
              value={texto}
              placeholder="Título, autor, orientador, palavra-chave, macrotema ou coleção"
              onFocus={() => { setAtivada(true); setAberta(true); }}
              onClick={() => setAberta(true)}
              onChange={(e) => { setTexto(e.target.value); setAtivada(true); setAberta(true); setAtivo(-1); }}
              onBlur={() => setAberta(false)}
              onKeyDown={teclar}
              disabled={carregando}
              data-glass
              // No celular o texto desce para 0,875rem, sem passar de 16 px para baixo (o
              // iOS amplia a página ao focar campo menor); a dica, menor ainda, termina em "…".
              className="input text-ellipsis pl-10 disabled:cursor-not-allowed disabled:opacity-60 max-sm:text-[length:max(16px,.875rem)] max-sm:placeholder:text-[.8rem]"
            />
            {/* Anel que confirma a escolha: remontado a cada seleção para reiniciar a animação. */}
            {pulso > 0 && <span key={pulso} aria-hidden="true" className="eco-selecao-pulso pointer-events-none absolute inset-0 rounded-lg border-2 border-eco-accent" />}
          </div>

          <button type="button" className="btn btn-primary min-h-11 shrink-0 px-3 sm:px-4" onClick={carregar}
            disabled={totalColecoes === 0 || carregando || inteiras.pendente}
            aria-label={remoto ? `Carregar o recorte de ${plural(colecoesAlvo, 'coleção', 'coleções')}` : `Carregar ${plural(totalColecoes, 'coleção', 'coleções')}`}
            title={totalColecoes === 0 ? 'Selecione um item ou uma coleção para carregar' : remoto ? `Carregar o recorte de ${plural(colecoesAlvo, 'coleção', 'coleções')}, pelo índice` : `Carregar ${plural(totalColecoes, 'coleção', 'coleções')}`}>
            <Rocket size={16} className="shrink-0" /> <span className="hidden sm:inline">Carregar</span>
          </button>
          <UnificarPessoas candidatos={candidatos} desabilitado={carregando} classe="btn min-h-11 shrink-0 px-3 sm:px-4"
            rotulo={<span className="sr-only sm:not-sr-only">Unificar</span>} />
        </div>

        {/* `data-acima-da-barra`: o trilho sobe acima da barra e do UFSCão enquanto a lista
            está aberta (navegacao.css); o z-35 sozinho fica preso no contexto do trilho. */}
        {visivel && (
          <ul id={listaId} data-acima-da-barra role="listbox" aria-multiselectable="true" aria-label="Resultados em todo o acervo" data-glass="denso" className="eco-vidro absolute left-0 right-0 top-full z-[35] mt-1 max-h-96 overflow-auto rounded-lg border border-eco-border p-1 shadow-xl">
            {resultados.map((o, i) => {
              const marcado = marcados.has(o.chave);
              return (
                // Combobox do ARIA APG: o foco fica no campo, que trata setas e Enter e
                // aponta a opção ativa por aria-activedescendant; a opção só recebe o clique.
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events
                <li
                  key={o.chave}
                  id={`${listaId}-${i}`}
                  role="option"
                  aria-selected={marcado}
                  // `onMouseDown` prevenido: sem isso o blur fecharia a lista antes do
                  // clique, e cada escolha exigiria reabrir o campo.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => alternar(o)}
                  onMouseEnter={() => setAtivo(i)}
                  className={cn('eco-selecao-opcao flex min-h-11 cursor-pointer gap-2 rounded-md px-3 py-2 text-sm', i === ativo && 'bg-eco-accent/10')}
                >
                  <span className={cn('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border', marcado ? 'eco-selecao-marca border-eco-accent bg-eco-action text-eco-on-action' : 'border-eco-border')}>
                    {marcado && <Check size={11} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words text-slate-100">{o.nome}</span>
                      <span className="shrink-0 rounded-full border border-eco-border px-2 py-0.5 text-[.7rem] text-eco-accent">{etiqueta(o)}</span>
                    </span>
                    <span className="block text-xs text-slate-400">
                      {o.kind === 'colecao'
                        ? `${ACERVO[o.colecao.tipo]} · ${resumoCobertura(o.colecao)}`
                        : `${contagem(o.item)} · ${o.item.colecoes.length === 1 ? o.item.colecoes[0].nome : plural(o.item.colecoes.length, 'coleção', 'coleções')}`}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {aviso && <p role="status" className="mt-2 text-xs text-amber-200">{aviso}</p>}
      <p id={statusId} role="status" className="mt-2 min-h-5 text-xs text-slate-300">{status}</p>
      {carregando && <div className="mt-2"><Progresso valor={progresso} texto={mensagem || 'Preparando o carregamento...'} /></div>}
    </div>
  );
}
