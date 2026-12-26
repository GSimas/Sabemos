import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eraser, Layers, Maximize2, Minimize2, Send, Settings, Square, User, X } from 'lucide-react';
import { AcoesDaResposta } from '@/components/chat/AcoesDaResposta';
import { ConfiguracaoIA } from '@/components/chat/ConfiguracaoIA';
import { OfertaDeCortesia } from '@/components/chat/OfertaDeCortesia';
import { JanelaRetratoUFSCao, RetratoUFSCao } from '@/components/chat/RetratoUFSCao';
import { ConversaAcervo } from '@/components/layout/ConversaAcervo';
import { Aviso, Expander } from '@/components/ui/primitives';
import type { IndiceBusca } from '@/lib/busca-global';
import { carregarIndiceBusca } from '@/services/indice-busca';
import { AnuncioDeResposta } from '@/components/ui/AnuncioDeResposta';
import { estadoDoIndice, indiceConfigurado } from '@/lib/indice-remoto';
import { Habilidades } from '@/components/chat/Habilidades';
import { TextoDoUFSCao } from '@/components/chat/TextoDoUFSCao';
import {
  AberturaEmCurso, CorpoDaResposta, FontesDaResposta, fontesDaResposta,
} from '@/components/chat/RespostaDoAcervo';
import { ehCortesia, lerConfigIA, provedorPorId, validarConfigIA } from '@/lib/provedores-ia';
import { LOTES_SIMULTANEOS } from '@/lib/chat-sintese';
import {
  CHAVE_CONVERSA_ACERVO, TETO_APROFUNDAR,
  type Aprofundamento, type Turno as TurnoDaConversa,
} from '@/lib/ufscao-acervo';
import { contandoPergunta } from '@/lib/uso';
import { baixarArquivo, formatarDuracao, formatarNumero } from '@/lib/utils';
import {
  aprofundarTema, cotaCortesia, perguntarAoAcervo, prepararAprofundamento,
  type Etapa, type PreparoAprofundamento, type RespostaAcervo,
} from '@/services/ufscao-acervo';
import type { ConfigIA } from '@/lib/provedores-ia';
import { useSessionField } from '@/hooks/useSessionField';

const ETAPAS: Record<Etapa, string> = {
  planejando: 'O UFSCão está entendendo a pergunta',
  consultando: 'O UFSCão está farejando o acervo inteiro',
  escrevendo: 'O UFSCão está escrevendo',
};

/**
 * UFSCão na tela inicial, sobre o acervo inteiro (ADR 004, fase A). O modelo do
 * usuário planeja, o índice apura e o modelo escreve citando a amostra; cada
 * citação abre a obra no Motor de Busca. Sem índice no ar, a conversa volta às
 * respostas determinísticas do catálogo, como pede a decisão D1.
 */
/** `aoFechar`/`aoAlternarCheia`: no painel flutuante, fechar e tela cheia entram no cabeçalho desta conversa. */
export function UFSCaoAcervo({ aoFechar, cheia = false, aoAlternarCheia }: { aoFechar?: () => void; cheia?: boolean; aoAlternarCheia?: () => void }) {
  const [conversa, setConversa] = useSessionField<RespostaAcervo[]>(CHAVE_CONVERSA_ACERVO, []);
  const [entrada, setEntrada] = useState('');
  const [perguntaAtual, setPerguntaAtual] = useState('');
  const [etapa, setEtapa] = useState<Etapa | null>(null);
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  /** A resposta sendo refeita no lugar dela. */
  const [refeita, setRefeita] = useState<number | null>(null);
  const [config, setConfig] = useState(lerConfigIA);
  const configurado = !!config && !validarConfigIA(config);
  const [configurando, setConfigurando] = useState(false);
  const [semIA, setSemIA] = useSessionField('ufscao.acervo.semIA', false);
  const [retrato, setRetrato] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const clienteQuery = useQueryClient();
  // Quantas perguntas de cortesia restam para este IP. Consultar não gasta cota,
  // e sem resposta da função a tela só não oferece a cortesia.
  const cota = useQuery({ queryKey: ['cortesia'], queryFn: ({ signal }) => cotaCortesia(signal), staleTime: 60 * 1000, retry: 0 });
  const cortesia = ehCortesia(config);
  const estado = useQuery({ queryKey: ['indice-estado'], queryFn: estadoDoIndice, enabled: indiceConfigurado(), staleTime: 5 * 60 * 1000, retry: 0 });
  const catalogo = useQuery({ queryKey: ['indice-busca'], queryFn: ({ signal }) => carregarIndiceBusca(signal), staleTime: Infinity, gcTime: Infinity, retry: 1 });

  // Os dois ramos abaixo usam o mesmo cabeçalho: no painel flutuante é ele que
  // traz a tela cheia e o Fechar, e sem índice a janela ficava sem os dois.
  const cabecalho = (subtitulo: string, acoes?: ReactNode) => <div className={`flex items-center gap-2 ${aoFechar ? 'sticky top-0 z-10 -mx-4 border-b border-eco-border bg-eco-bg/70 px-4 py-2 backdrop-blur-xl' : ''}`}>
    <button type="button" className="eco-retrato shrink-0 rounded-full" aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={() => setRetrato(true)}>
      <RetratoUFSCao tamanho={36} className="text-eco-accent" />
    </button>
    <div className="min-w-0 flex-1">
      <p className="font-semibold max-sm:text-sm sm:truncate">UFSCão <span className="font-normal text-slate-400 max-sm:hidden">· sobre o acervo inteiro</span></p>
      <p className="truncate text-xs text-slate-400">{subtitulo}</p>
    </div>
    {acoes}
    {aoAlternarCheia && <button type="button" className="btn h-10 w-10 px-0" aria-label={cheia ? 'Restaurar o tamanho do UFSCão' : 'Expandir o UFSCão para a tela cheia'} title={cheia ? 'Restaurar tamanho (Esc)' : 'Tela cheia'} onClick={aoAlternarCheia}>{cheia ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}
    {aoFechar && <button type="button" className="btn h-10 w-10 px-0" aria-label="Fechar o UFSCão" title="Fechar" onClick={aoFechar}><X size={16} /></button>}
  </div>;

  if (!indiceConfigurado() || estado.data?.disponivel === false || semIA) {
    return <div className="mt-6 space-y-3 text-left">
      {cabecalho('Respostas do catálogo, sem IA')}
      {!semIA && <Aviso tipo="aviso">O UFSCão precisa do índice do acervo, que não está disponível agora{estado.data?.motivo ? `: ${estado.data.motivo}` : '.'} As respostas abaixo vêm do catálogo, sem IA.</Aviso>}
      {semIA && <button type="button" className="btn text-xs" onClick={() => setSemIA(false)}>Voltar ao UFSCão</button>}
      <ConversaAcervo />
      <JanelaRetratoUFSCao aberta={retrato} onOpenChange={setRetrato} />
    </div>;
  }

  /** Com `anterior`, refaz aquela resposta no lugar dela; ela só sai quando a nova chega inteira. */
  const enviar = async (texto: string, anterior?: RespostaAcervo) => {
    const pergunta = texto.trim();
    if (!pergunta || etapa || !config || !configurado) return;
    setErro(null); setParcial(''); setRefeita(anterior?.id ?? null);
    if (!anterior) { setEntrada(''); setPerguntaAtual(pergunta); }
    const request = new AbortController();
    controle.current = request;
    try {
      const turnos = (anterior ? conversa.slice(0, conversa.findIndex((r) => r.id === anterior.id)) : conversa).map((r) => ({ pergunta: r.pergunta, plano: r.plano, resposta: r.texto }));
      const resposta = await contandoPergunta(cortesia ? 'cortesia' : 'propria', request.signal, () => perguntarAoAcervo(
        config, pergunta, turnos, setEtapa, setParcial, request.signal, undefined, estado.data?.atualizado === false));
      // O aprofundamento custou dezenas de chamadas e responde à mesma pergunta: continua no turno.
      setConversa((c) => (anterior ? c.map((x) => (x.id === anterior.id ? { ...resposta, id: x.id, aprofundamento: x.aprofundamento } : x)) : [...c, resposta]));
      setParcial('');
      if (cortesia) void clienteQuery.invalidateQueries({ queryKey: ['cortesia'] });
    } catch (e) {
      if (anterior) setParcial(''); else setEntrada(pergunta);
      const destino = anterior ? 'A resposta anterior foi mantida.' : 'A pergunta voltou para a caixa de texto.';
      setErro(`${request.signal.aborted ? 'Resposta interrompida por você.' : e instanceof Error ? e.message : 'Não consegui responder.'} ${destino}`);
    } finally {
      setEtapa(null);
      setRefeita(null);
      if (controle.current === request) controle.current = null;
    }
  };

  const provedor = !config ? ''
    : cortesia ? `Cortesia do Sabemos${cota.data ? ` · restam ${cota.data.restantes} de ${cota.data.total} perguntas` : ''}`
    : `${provedorPorId(config.provedor).nome} · ${config.modelo}`;

  return <div className="mt-6 space-y-4 text-left">
    {cabecalho(configurado ? provedor : 'Configure seu provedor de IA para conversar', <>
      {conversa.length > 0 && !etapa && <button type="button" className="btn h-10 w-10 px-0" aria-label="Limpar conversa" title="Limpar conversa" onClick={() => { setConversa([]); setErro(null); }}><Eraser size={16} /></button>}
      {configurado && <button type="button" className="btn h-10 w-10 px-0" aria-pressed={configurando} aria-label="Provedor e chave de API" title="Provedor e chave de API" onClick={() => setConfigurando((v) => !v)}><Settings size={16} /></button>}
    </>)}

    {(!configurado || configurando) ? <div className="card space-y-3">
      <ConfiguracaoIA inicial={cortesia ? null : config} onSalvo={(c) => { setConfig(c); setConfigurando(false); }} onEsquecer={() => setConfig(lerConfigIA())}>
        {!configurado && <OfertaDeCortesia onAceitar={(c) => { setConfig(c); setConfigurando(false); }} />}
      </ConfiguracaoIA>
      {!configurado && <p className="text-xs text-slate-400">Sem chave de API, dá para <button type="button" className="underline" onClick={() => setSemIA(true)}>responder pelo catálogo, sem IA</button>: contagens e listas, sem texto escrito.</p>}
    </div> : <>
      {estado.data?.atualizado === false && <Aviso tipo="aviso">
        <p>O índice do acervo foi gerado de uma versão anterior das bases{estado.data.geradoEm ? ` (${new Date(estado.data.geradoEm).toLocaleDateString('pt-BR')})` : ''} e pode estar atrás do que a busca mostra. Trabalhos coletados depois disso podem faltar nas respostas.</p>
      </Aviso>}
      {conversa.length === 0 && <Aviso tipo="aviso">
        <p><strong>O UFSCão é uma inteligência artificial</strong> e pode errar. Ele consulta o índice do acervo inteiro, escreve com o modelo do provedor que você configurou e cita as obras em que se baseou. Confira as fontes antes de usar a resposta.</p>
        <p className="mt-2">{cortesia
          ? `Estas ${cota.data?.total ?? 10} perguntas são por conta do Sabemos, que paga o modelo e conta quantas você usou. Depois delas, é só configurar seu provedor. O Sabemos não guarda a conversa, só o que você enviar como feedback.`
          : 'A pergunta e os dados apurados vão direto do seu navegador para o provedor, com a sua chave; o Sabemos não guarda a conversa, só o que você enviar como feedback.'}</p>
      </Aviso>}

      {conversa.map((r, i) => <Turno key={r.id} resposta={r} indice={catalogo.data} config={config}
        ocupado={!!etapa} aoAbrirRetrato={() => setRetrato(true)} emCurso={etapa && refeita === r.id ? { etapa, parcial } : null}
        aoRefazer={() => void enviar(r.pergunta, r)} aoVotar={(voto) => setConversa((c) => c.map((x) => (x.id === r.id ? { ...x, voto } : x)))}
        turnos={conversa.slice(0, i).map((a) => ({ pergunta: a.pergunta, plano: a.plano, resposta: a.texto }))}
        aoAprofundar={(aprofundamento) => setConversa((c) => c.map((x) => (x.id === r.id ? { ...x, aprofundamento } : x)))} />)}

      {etapa && refeita === null && <>
        <Balao papel="user">{perguntaAtual}</Balao>
        {parcial
          ? <Balao papel="assistant" aoAbrirRetrato={() => setRetrato(true)}><TextoDoUFSCao texto={parcial} escrevendo /></Balao>
          /* O `role="status"` fica no texto, e não no parágrafo inteiro: dentro
             da região viva, o rótulo do botão do retrato seria lido junto da
             etapa a cada troca. O botão continua no fluxo de foco. */
          : <p className="eco-farejando text-sm text-slate-400">
            <button type="button" className="eco-retrato shrink-0 rounded-full" aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={() => setRetrato(true)}>
              <RetratoUFSCao tamanho={22} />
            </button>
            <span role="status">{ETAPAS[etapa]}</span>
            <span aria-hidden className="flex items-center gap-1"><span className="ponto" /><span className="ponto" /><span className="ponto" /></span></p>}
      </>}
      {erro && <Aviso tipo="erro">
        <p role="status">{erro}</p>
        {cortesia && <button type="button" className="btn mt-2 text-xs" onClick={() => setConfigurando(true)}><Settings size={14} className="shrink-0" aria-hidden /> Configurar meu provedor de IA</button>}
      </Aviso>}
      {/* Interrompida ou cortada pela rede no meio: o que já foi escrito fica à vista até a próxima pergunta. */}
      {erro && parcial && !etapa && <Balao papel="assistant" aoAbrirRetrato={() => setRetrato(true)}>
        <p className="mb-2 text-xs text-slate-400">Texto parcial, até onde a resposta chegou:</p>
        <TextoDoUFSCao texto={parcial} />
      </Balao>}
      <AberturaEmCurso />

      <Habilidades pedido="noAcervo" disabled={!!etapa} aoEscolher={(t) => { setEntrada(t); campo.current?.focus(); }} />
      <form className="flex items-end gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void enviar(entrada); }}>
        <textarea ref={campo} value={entrada} onChange={(e) => setEntrada(e.target.value)} rows={2} maxLength={2000}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(entrada); } }}
          placeholder="Pergunte sobre temas, pessoas, programas ou períodos do acervo…" aria-label="Pergunta para o UFSCão"
          className="input min-h-[56px] min-w-0 flex-1 resize-none" disabled={!!etapa} />
        {etapa
          ? <button type="button" className="btn h-11 w-11 shrink-0 px-0" onClick={() => controle.current?.abort()} aria-label="Interromper resposta" title="Interromper resposta"><Square size={16} /></button>
          : <button type="submit" className="btn btn-primary h-11 w-11 shrink-0 px-0" aria-label="Enviar" title="Enviar" disabled={!entrada.trim()}><Send size={16} /></button>}
      </form>
      {conversa.length > 0 && !etapa && <button type="button" className="btn text-xs" onClick={() => baixarArquivo(JSON.stringify(conversa, null, 2), 'sabemos-ufscao-acervo.json')}>Exportar conversa</button>}
    </>}
    {/* Fora do ramo acima: o retrato do cabeçalho abre mesmo com o formulário
        de chave aberto, como no painel flutuante. */}
    <JanelaRetratoUFSCao aberta={retrato} onOpenChange={setRetrato} />
    {/* Último filho e fora do fluxo: não mexe no espaçamento da conversa. */}
    <AnuncioDeResposta total={conversa.length} ultima={conversa.at(-1)?.texto} />
  </div>;
}

function Balao({ papel, children, aoAbrirRetrato }: { papel: 'user' | 'assistant'; children: ReactNode; aoAbrirRetrato?: () => void }) {
  const usuario = papel === 'user';
  return <div className={`flex gap-2 ${usuario ? 'flex-row-reverse' : ''}`}>
    {usuario
      ? <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-eco-action text-eco-on-action"><User size={14} /></span>
      : <button type="button" className="eco-retrato flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-eco-border text-eco-accent"
        aria-label="Ver o retrato do UFSCão" title="Ver o retrato do UFSCão" onClick={aoAbrirRetrato}>
        <RetratoUFSCao tamanho={28} />
      </button>}
    <div className={`min-w-0 flex-1 break-words rounded-xl border border-eco-border px-3 py-2 text-sm ${usuario ? 'bg-eco-accent/10' : 'bg-eco-panel/70'}`}>{children}</div>
  </div>;
}

function Turno({ resposta: r, indice, config, ocupado, emCurso, turnos, aoAprofundar, aoRefazer, aoVotar, aoAbrirRetrato }: {
  resposta: RespostaAcervo;
  indice: IndiceBusca | undefined;
  config: ConfigIA | null;
  ocupado: boolean;
  /** Esta resposta está sendo refeita: em que etapa, e o texto novo até aqui. */
  emCurso: { etapa: Etapa; parcial: string } | null;
  turnos: TurnoDaConversa[];
  aoAprofundar: (a: Aprofundamento) => void;
  aoRefazer: () => void;
  aoVotar: (voto: 'boa' | 'ruim') => void;
  aoAbrirRetrato: () => void;
}) {
  const fontes = useMemo(() => fontesDaResposta(r), [r]);
  return <div className="space-y-2">
    <Balao papel="user">{r.pergunta}</Balao>
    <Balao papel="assistant" aoAbrirRetrato={aoAbrirRetrato}>
      {emCurso && <p role="status" className="mb-2 text-xs text-slate-400">{ETAPAS[emCurso.etapa]}…</p>}
      {emCurso?.parcial ? <TextoDoUFSCao texto={emCurso.parcial} escrevendo /> : <>
        <CorpoDaResposta resposta={r} fontes={fontes} indice={indice} />
        <FontesDaResposta fontes={fontes} total={r.extras?.amostra?.length ? undefined : r.panorama?.obras} rotulo="Fontes consultadas" indice={indice} />
        <ComoApurei resposta={r} />
      </>}
      <AcoesDaResposta texto={r.texto} pergunta={r.pergunta} tela="acervo" modelo={r.modelo} fontes={fontes} voto={r.voto} aoVotar={aoVotar} aoRefazer={aoRefazer}
        dicaRefazer={ehCortesia(config) ? 'Refazer a resposta (gasta outra pergunta da cortesia)' : undefined} ocupado={ocupado} refazendo={!!emCurso} />
      <Aprofundar resposta={r} indice={indice} config={config} ocupado={ocupado} turnos={turnos} aoAprofundar={aoAprofundar} />
    </Balao>
  </div>;
}

/**
 * "Aprofundar" sobre o índice (ADR 004, fase C). A leitura padrão citou a
 * amostra que o banco escolheu; aqui o modelo lê **todas** as obras do tema
 * com resumo utilizável, em lotes. É muito mais caro, e quem paga é quem
 * pergunta: por isso a conta aparece inteira antes, e só um clique depois dela
 * gasta a chave. O resultado fica guardado no turno, para não se perder.
 */
function Aprofundar({ resposta: r, indice, config, ocupado, turnos, aoAprofundar }: {
  resposta: RespostaAcervo;
  indice: IndiceBusca | undefined;
  config: ConfigIA | null;
  ocupado: boolean;
  turnos: TurnoDaConversa[];
  aoAprofundar: (a: Aprofundamento) => void;
}) {
  const [preparo, setPreparo] = useState<PreparoAprofundamento | null>(null);
  const [estado, setEstado] = useState<'ocioso' | 'preparando' | 'lendo'>('ocioso');
  const [progresso, setProgresso] = useState<{ feitos: number; lotes: number } | null>(null);
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const controle = useRef<AbortController | null>(null);
  useEffect(() => () => controle.current?.abort(), []);
  // Resposta refeita traz outro plano: a conta mostrada era do anterior.
  useEffect(() => setPreparo(null), [r.plano]);

  const feito = r.aprofundamento;
  const p = r.panorama;
  const cortesia = ehCortesia(config);
  // Só vale aprofundar o que o banco contou e a leitura padrão não cobriu: tema
  // amplo demais não tem total, e aí não há conjunto para ler inteiro.
  const cabe = !!r.plano?.grupos && !!p && !p.amplo_demais && p.obras > (p.amostra ?? []).length;
  if (!cabe && !feito) return null;

  const executar = async (tarefa: (request: AbortController, ativa: ConfigIA) => Promise<void>) => {
    if (!config) { setErro('Configure o provedor de IA para aprofundar.'); return; }
    const request = new AbortController();
    controle.current = request;
    setErro(null);
    try {
      await tarefa(request, config);
    } catch (e) {
      setErro(request.signal.aborted ? 'Leitura interrompida por você.' : e instanceof Error ? e.message : 'Não consegui aprofundar.');
    } finally {
      setEstado('ocioso');
      setProgresso(null);
      if (controle.current === request) controle.current = null;
    }
  };

  const propor = () => void executar(async (request) => {
    setEstado('preparando');
    setPreparo(await prepararAprofundamento(r.plano!, request.signal));
  });

  const ler = (pronto: PreparoAprofundamento) => void executar(async (request, ativa) => {
    setEstado('lendo');
    setPreparo(null);
    setParcial('');
    const { texto, modelo } = await contandoPergunta('aprofundada', request.signal, () => aprofundarTema(ativa, r.pergunta, r.panorama!, pronto, turnos,
      (feitos, lotes) => setProgresso({ feitos, lotes }), setParcial, request.signal));
    aoAprofundar({ texto, modelo, leitura: pronto.leitura, fontes: pronto.obras.map(({ numero, documentoId, titulo, ano, colecao, url }) => ({ numero, documentoId, titulo, ano, colecao, url })) });
    setParcial('');
  });

  return <div className="mt-3 space-y-2 border-t border-eco-border pt-3 text-xs">
    {/* Aprofundar lê até 400 resumos numa tacada: é dezenas de perguntas em custo,
        e por isso fica fora da cortesia — quem quiser, traz a própria chave. */}
    {!feito && cortesia && <p className="text-slate-400">Ler todos os resumos do tema é muito mais caro que uma pergunta: configure seu provedor de IA para aprofundar.</p>}
    {!feito && !cortesia && estado === 'ocioso' && !preparo && <button type="button" className="btn text-xs" disabled={ocupado} onClick={propor}>
      <Layers size={14} className="shrink-0" aria-hidden /> Aprofundar: ler todos os resumos do tema
    </button>}

    {estado === 'preparando' && <p role="status" className="text-slate-400">Vendo quantas obras do tema têm resumo para ler…</p>}

    {preparo && estado === 'ocioso' && <div className="info space-y-2" role="region" aria-label="Custo de aprofundar">
      <p>
        Aprofundar lê <strong>{formatarNumero(preparo.leitura.lidas)} resumos</strong>
        {preparo.leitura.lidas < preparo.leitura.comResumo
          ? <> — os de maior aderência entre os {formatarNumero(preparo.leitura.comResumo)} do tema, porque a leitura para em {formatarNumero(TETO_APROFUNDAR)} obras</>
          : <> de {formatarNumero(preparo.leitura.obras)} obras ({formatarNumero(preparo.leitura.obras - preparo.leitura.comResumo)} não têm resumo utilizável)</>}
        , em {preparo.plano.lotes.length} {preparo.plano.lotes.length === 1 ? 'lote' : 'lotes'}: <strong>{preparo.plano.chamadas} chamadas</strong> ao seu provedor, até {LOTES_SIMULTANEOS} ao mesmo tempo.
      </p>
      <p>
        Estimativa: ~{formatarNumero(preparo.plano.tokensEntrada)} tokens de entrada e ~{formatarNumero(preparo.plano.tokensSaida)} de saída, cobrados na sua conta.
        Tempo: {formatarDuracao(preparo.plano.segundos)}. É ordem de grandeza: custo e tempo reais variam com o provedor e o modelo.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary text-xs" onClick={() => ler(preparo)} disabled={!preparo.plano.lotes.length}>
          <Layers size={14} className="shrink-0" aria-hidden /> Aprofundar agora
        </button>
        <button type="button" className="btn text-xs" onClick={() => setPreparo(null)}>Cancelar</button>
      </div>
    </div>}

    {estado === 'lendo' && <div className="space-y-2">
      <p role="status" className="text-slate-400">
        {progresso && progresso.feitos < progresso.lotes
          ? `Lendo os resumos em lotes: ${progresso.feitos} de ${progresso.lotes} concluídos.`
          : 'Lotes lidos. Escrevendo a síntese sobre as notas…'}
      </p>
      {parcial && <TextoDoUFSCao texto={parcial} escrevendo />}
      <button type="button" className="btn text-xs" onClick={() => controle.current?.abort()}>
        <Square size={14} className="shrink-0" aria-hidden /> Interromper
      </button>
    </div>}

    {erro && <p role="alert" className="erro">{erro}</p>}
    {feito && <RespostaAprofundada aprofundamento={feito} indice={indice} />}
    {/* Refazer aqui passa de novo pela conta: são dezenas de chamadas. */}
    {feito && <AcoesDaResposta texto={feito.texto} pergunta={r.pergunta} tela="aprofundada" modelo={feito.modelo} fontes={feito.fontes} voto={feito.voto}
      aoVotar={(voto) => aoAprofundar({ ...feito, voto })} aoRefazer={cabe && !cortesia ? propor : undefined} dicaRefazer="Refazer a leitura aprofundada (mostra o custo antes)" ocupado={ocupado || estado !== 'ocioso'} />}
  </div>;
}

function RespostaAprofundada({ aprofundamento: a, indice }: { aprofundamento: Aprofundamento; indice: IndiceBusca | undefined }) {
  // A aprofundada cita outra lista que a leitura padrão, e não tem panorama
  // próprio: os números dela estão em `leitura`, logo acima do texto.
  const resposta = useMemo(() => ({ pergunta: '', texto: a.texto, panorama: null, dados: null }), [a.texto]);
  const parcial = a.leitura.lidas < a.leitura.comResumo;
  return <div className="space-y-2">
    <p className="uppercase tracking-wide text-slate-400">
      Resposta aprofundada · {formatarNumero(a.leitura.lidas)} resumos lidos
      {parcial ? ` dos ${formatarNumero(a.leitura.comResumo)} do tema` : ` de ${formatarNumero(a.leitura.obras)} obras`}
    </p>
    <CorpoDaResposta resposta={resposta} fontes={a.fontes} indice={indice} />
    <FontesDaResposta fontes={a.fontes} rotulo="Obras lidas" indice={indice} />
  </div>;
}

function ComoApurei({ resposta: r }: { resposta: RespostaAcervo }) {
  if (!r.plano || r.plano.tipo === 'conversa' || r.plano.tipo === 'fora') return null;
  const colunas = r.dados?.linhas[0] ? Object.keys(r.dados.linhas[0]) : [];
  return <div className="mt-2 text-xs">
    <Expander titulo="Como apurei" persistir={false}>
      <div className="space-y-2 text-slate-300">
        {r.planoImprovisado && <p>O modelo não devolveu um plano legível; a pergunta inteira foi buscada como tema.</p>}
        {r.plano.grupos && <p>Busca de tema: {r.plano.grupos.map((g) => `(${g.join(' ou ')})`).join(' e ')}
          {r.plano.colecao ? ` · coleção "${r.plano.colecao}"` : ''}{r.plano.ano_min ? ` · desde ${r.plano.ano_min}` : ''}{r.plano.ano_max ? ` · até ${r.plano.ano_max}` : ''}.
          {r.panorama && ` ${r.panorama.obras.toLocaleString('pt-BR')} obras encontradas no título, resumo ou palavras-chave; ${(r.panorama.amostra ?? []).length} foram lidas, com cota por coleção.`}
          {r.panorama?.busca_por_significado && ` A busca por significado acrescentou ${r.panorama.obras_so_por_significado ?? 0} obras próximas que não usam esses termos; elas podem estar na amostra, mas não entram nas contagens.`}
          {r.semSignificado && ' A busca por significado não respondeu, e a amostra ficou só com os termos.'}
          {r.panorama?.amplo_demais && ' O tema é amplo demais para contar as obras dentro do limite do banco: a amostra veio só por significado, e a resposta não traz números.'}
          {r.extras && (r.extras.falhou ? ' A busca na iniciação científica e nos eventos não respondeu.'
            : ` À parte, ${r.extras.trabalhos.toLocaleString('pt-BR')} trabalhos de iniciação científica e de eventos usam os termos; ${(r.extras.amostra ?? []).length} foram lidos. Eles não entram na conta das obras.`)}</p>}
        {r.erroPanorama && <p className="erro">A busca do tema falhou: {r.erroPanorama}</p>}
        {r.dados && <>
          <p>Consulta executada no índice, somente leitura ({r.dados.linhas.length} linhas{r.dados.truncado ? ', truncado' : ''}):</p>
          <pre className="overflow-x-auto rounded border border-eco-border p-2"><code>{r.dados.sql}</code></pre>
          {colunas.length > 0 && <div className="eco-tabela-markdown"><table className="w-full">
            <thead><tr>{colunas.map((c) => <th key={c} className="p-1 text-left">{c}</th>)}</tr></thead>
            <tbody>{r.dados.linhas.slice(0, 20).map((l, i) => <tr key={i}>{colunas.map((c) => <td key={c} className="p-1 align-top">{typeof l[c] === 'object' ? JSON.stringify(l[c]) : String(l[c] ?? '')}</td>)}</tr>)}</tbody>
          </table></div>}
        </>}
        {r.erroSql && <p className="erro">A consulta SQL falhou: {r.erroSql}</p>}
      </div>
    </Expander>
  </div>;
}
