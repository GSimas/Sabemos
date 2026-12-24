import { ChartColumn, Table2 } from 'lucide-react';
import { useAparencia } from '@/services/aparencia';
import { adaptarGrafico } from '@/lib/aparencia-graficos';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { CanvasBoundary } from './CanvasBoundary';
import { preguicoso } from '@/lib/preguicoso';
const ECHARTS = preguicoso(() => import('./EChartsCanvas').then((m) => m.default));
// O 3D mora noutro pedaço: o `echarts-gl` só é baixado por quem abre um gráfico
// tridimensional, e não por todo mundo que abre um gráfico qualquer.
const ECHARTS_GL = preguicoso(() => import('./EChartsCanvas3D').then((m) => m.default));
import type { EChartsOption } from 'echarts';
import { useSessionField } from '@/hooks/useSessionField';
import { NOTA_EXPORTACAO, NOTA_FILTROS, Tabela, type LeituraDados } from './Tabela';
import { baixarGraficoECharts, ehExportavel, type FormatoImagem } from '@/lib/exportar-imagem';
import { BaixarImagem } from './BaixarImagem';
import { Dica } from './primitives';
import { useEmJanela } from './contexto-janela';
import { numeroDoEixo, TEMA_GRAFICO } from '@/lib/tema-grafico';
import { useCelular } from '@/hooks/useCelular';

// Os tokens moram em `lib/tema-grafico`, para que os construtores de opção
// puros possam usá-los sem depender de um componente. Reexportados aqui
// porque metade da aplicação já os importa deste módulo.
export { TEMA_GRAFICO, CORES_QUADRANTE, LEGENDA_NO_TOPO, numeroDoEixo } from '@/lib/tema-grafico';

export function Grafico({
  option,
  leitura,
  altura = 360,
  larguraMinima = 0,
  onEvents,
  onReady,
  rodape,
  mesclar = false,
  tridimensional = false,
  descricaoEmDica: descricaoEmDicaPedida,
  dicaExtra,
  mesmaAltura = false,
}: {
  option: EChartsOption;
  leitura: LeituraDados;
  altura?: number;
  larguraMinima?: number;
  onEvents?: Record<string, (params: unknown) => void>;
  onReady?: (instancia: unknown) => void;
  /**
   * Conteúdo abaixo do desenho — tipicamente uma legenda em HTML, que não é
   * sobreposta pelo gráfico nem cortada como a legenda interna do ECharts.
   * Só aparece na vista de gráfico: na tabela não haveria a que se referir.
   */
  rodape?: ReactNode;
  /**
   * Mescla a nova opção na anterior em vez de substituí-la. Preserva o zoom e o
   * arrasto (`roam`) quando só o estilo muda, como no destaque de um nó.
   */
  mesclar?: boolean;
  /**
   * Usa o renderizador WebGL do `echarts-gl`, que traz órbita e zoom do mouse
   * embutidos. A imagem exportada é o enquadramento atual da órbita, na
   * resolução da tela (ver `baixarGraficoECharts`).
   */
  tridimensional?: boolean;
  /** Mostra a descrição numa dica "i" ao lado do título, em vez do parágrafo. */
  descricaoEmDica?: boolean;
  /** Instruções a mais, na mesma dica da descrição (só com `descricaoEmDica`). */
  dicaExtra?: ReactNode;
  /** A tabela ocupa a altura do gráfico e rola por dentro: trocar de vista não muda o tamanho do bloco. */
  mesmaAltura?: boolean;
}) {
  const { claro, reduzir, estilo } = useAparencia();
  const cristal = estilo === 'cristal';
  const celular = useCelular();
  // Dentro de uma janela de bloco, a descrição vai para a dica mesmo sem pedido.
  const emJanela = useEmJanela();
  const descricaoEmDica = descricaoEmDicaPedida ?? emJanela;
  const [vista, setVistaGuardada] = useSessionField('grafico.' + leitura.titulo, 'grafico');
  // Só a troca pelo seletor anima (`.eco-vista-entra`): a vista restaurada da sessão aparece parada.
  const [trocou, setTrocou] = useState(false);
  const setVista = (v: string) => { if (v !== vista) { setTrocou(true); setVistaGuardada(v); } };
  // Instância do ECharts, guardada para exportar a imagem. O `onReady` do
  // chamador continua sendo chamado: a exportação não toma o lugar dele.
  const instancia = useRef<unknown>(null);
  const aoMontar = useCallback((eci: unknown) => {
    instancia.current = eci;
    onReady?.(eci);
  }, [onReady]);
  const baixar = useCallback((formato: FormatoImagem) => {
    const eci = instancia.current;
    if (ehExportavel(eci)) baixarGraficoECharts(eci, leitura.titulo, formato, { webgl: tridimensional });
  }, [leitura.titulo, tridimensional]);
  // No celular o título desenhado dentro do canvas repete o da seção, logo acima, e
  // tira altura do gráfico: sai, e o grid sobe para o lugar dele.
  const opcaoDoTamanho = useMemo<EChartsOption>(() => {
    const titulo = option.title as { text?: string } | undefined;
    if (!celular || !titulo || Array.isArray(titulo) || titulo.text !== leitura.titulo) return option;
    const grid = option.grid as { top?: number } | undefined;
    return { ...option, title: { show: false },
      ...(grid && !Array.isArray(grid) && typeof grid.top === 'number' ? { grid: { ...grid, top: Math.min(grid.top, 12) } } : {}) };
  }, [option, celular, leitura.titulo]);
  const opcaoFinal = useMemo<EChartsOption>(
    () => adaptarGrafico({
      backgroundColor: 'transparent',
      textStyle: { color: TEMA_GRAFICO.texto, fontFamily: '"Manrope Variable", Manrope, system-ui, sans-serif' },
      color: TEMA_GRAFICO.paleta,
      ...opcaoDoTamanho,
      animation: !reduzir,
      aria: { enabled: true, label: { description: `${leitura.titulo}. ${leitura.descricao ?? ''} Dados completos disponíveis na vista em tabela.` } },
      // A legenda só liga e desliga séries em quem pede (`selectedMode: true` na opção).
      legend: { selectedMode: false, ...(opcaoDoTamanho.legend as object) },
      tooltip: {
        backgroundColor: TEMA_GRAFICO.fundoTooltip,
        borderColor: '#2C3834',
        textStyle: { color: TEMA_GRAFICO.texto },
        ...(opcaoDoTamanho.tooltip as object),
        renderMode: 'richText',
        confine: true,
      },
    }, claro, reduzir, cristal),
    [opcaoDoTamanho, leitura.titulo, leitura.descricao, claro, reduzir, cristal],
  );

  // No celular os rótulos encurtam ("Gráfico", "Tabela") para caberem na mesma linha
  // que o botão de imagem: por extenso, os três empilhavam numa coluna.
  const seletor = <div className="flex gap-2" role="group" aria-label={`Visualização de ${leitura.titulo}`}>
    <button type="button" className="btn" aria-pressed={vista !== 'tabela'} onClick={() => setVista('grafico')}><ChartColumn size={14} className="shrink-0" aria-hidden /> <span className="sm:hidden">Gráfico</span><span className="max-sm:hidden">Ver gráfico</span></button>
    <button type="button" className="btn" aria-pressed={vista === 'tabela'} onClick={() => setVista('tabela')}><Table2 size={14} className="shrink-0" aria-hidden /> <span className="sm:hidden">Tabela</span><span className="max-sm:hidden">Ver dados em tabela</span></button>
  </div>;
  return (
    <section className="min-w-0 space-y-3" aria-label={leitura.titulo}>
      {descricaoEmDica && leitura.descricao
        ? <div className="flex items-center gap-2"><p className="text-sm font-medium">{leitura.titulo}</p><Dica rotulo={`Como ler: ${leitura.titulo}`}><p>{leitura.descricao}</p>{dicaExtra}{mesmaAltura && <p>{NOTA_FILTROS} {NOTA_EXPORTACAO}</p>}</Dica></div>
        : <><p className="text-sm font-medium">{leitura.titulo}</p>
          <p className="text-xs leading-relaxed text-slate-300">{leitura.descricao}</p></>}
      {/* Na vista de tabela, o seletor entra na própria tabela: assim o "Baixar
          dados" dela fica na mesma linha, logo à direita de "Ver dados em tabela". */}
      {vista !== 'tabela' && <div className="flex flex-wrap items-center gap-2">{seletor}<BaixarImagem titulo={leitura.titulo} onBaixar={baixar} /></div>}
      {/* `descricao` fica de fora: o Grafico já a mostra acima, nas duas vistas. */}
      {vista === 'tabela' ? <div className={trocou ? 'eco-vista-tabela' : undefined}><Tabela {...leitura} descricao={undefined} aninhada acoes={seletor} {...(mesmaAltura ? { alturaDoCorpo: altura, notasNaDica: true } : {})} /></div> : <div className={cn('space-y-3', trocou && 'eco-vista-entra')}><div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Gráfico ${leitura.titulo}; alternativa disponível no botão Ver dados em tabela`}><div style={{minWidth:larguraMinima}}>
    <CanvasBoundary aoTentarDeNovo={tridimensional ? ECHARTS_GL.renovar : ECHARTS.renovar}>{tridimensional ? <ECHARTS_GL.Componente
      option={opcaoFinal}
      style={{ height: altura, width: '100%' }}
      opts={{ renderer: 'canvas' }}
      notMerge={!mesclar}
      lazyUpdate
      onEvents={onEvents}
      onChartReady={aoMontar}
    /> : <ECHARTS.Componente
      option={opcaoFinal}
      style={{ height: altura, width: '100%' }}
      opts={{ renderer: 'canvas' }}
      notMerge={!mesclar}
      lazyUpdate
      onEvents={onEvents}
      onChartReady={aoMontar}
    />}</CanvasBoundary></div></div>{rodape}</div>}
    </section>
  );
}

/** Ordena um ranking para exibição (menor embaixo, maior no topo). */
function ordenarRanking(dados: ReadonlyArray<[string, number]>): Array<[string, number]> {
  return [...dados].sort((a, b) => a[1] - b[1]);
}

/** Barras horizontais para os rankings Top-10 do Dashboard. */
export function barrasHorizontais(
  dados: ReadonlyArray<[string, number]>,
  titulo: string,
  cor = TEMA_GRAFICO.paleta[0],
  unidade = 'Ocorrências (n)',
  larguraRotulo = 190,
): EChartsOption {
  const ordenado = ordenarRanking(dados);
  return {
    title: { text: titulo, left: 'center', textStyle: { fontSize: 13, color: TEMA_GRAFICO.texto } },
    // O nome do eixo vai centrado sob os números: na ponta (padrão) ele passava da
    // margem direita e saía cortado, porque `containLabel` reserva espaço para os
    // rótulos dos ticks, não para o nome do eixo. O `bottom` é a altura dele.
    grid: { left: 8, right: 48, top: 40, bottom: 28, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      name: unidade,
      nameLocation: 'middle',
      nameGap: 26,
      nameTextStyle: { color: TEMA_GRAFICO.texto, fontSize: 11 },
      minInterval: 1,
      // Estreito, os números do eixo encostavam uns nos outros ("0 200400600"): menos
      // marcas, e o ECharts esconde o rótulo que ainda colidir.
      ...(larguraRotulo < 190 ? { splitNumber: 3 } : {}),
      axisLabel: { hideOverlap: true, formatter: numeroDoEixo },
      axisLine: { lineStyle: { color: TEMA_GRAFICO.eixo } },
      splitLine: { lineStyle: { color: TEMA_GRAFICO.grade } },
    },
    yAxis: {
      type: 'category',
      data: ordenado.map(([nome]) => nome),
      axisLine: { lineStyle: { color: TEMA_GRAFICO.eixo } },
      axisLabel: { color: TEMA_GRAFICO.texto, fontSize: 11, width: larguraRotulo, overflow: 'truncate' },
    },
    series: [
      {
        type: 'bar',
        data: ordenado.map(([, v]) => v),
        itemStyle: { color: cor, borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: 'right', color: TEMA_GRAFICO.texto, fontSize: 11, formatter: ({ value }) => numeroDoEixo(Number(value)) },
      },
    ],
  };
}


/** Superfície mínima da instância ECharts usada pelo ranking clicável. */
interface InstanciaECharts {
  getZr: () => { on: (evento: string, handler: (e: { offsetX: number; offsetY: number }) => void) => void };
  convertFromPixel: (alvo: { gridIndex: number }, pixel: [number, number]) => number[] | null;
  containPixel: (alvo: { gridIndex: number }, pixel: [number, number]) => boolean;
}

/**
 * Ranking Top-N clicável.
 *
 * O clique é resolvido no nível do zrender e convertido de pixel para índice de
 * categoria, em vez de depender do evento `click` de série do ECharts: com
 * `tooltip.trigger: 'axis'` o hit-test da barra não dispara, e o clique se
 * perderia silenciosamente. Assim qualquer ponto dentro do grid — barra, rótulo
 * ou o espaço da linha — leva à entidade correta.
 *
 * A correspondência é sempre por índice: os rótulos exibidos são truncados e não
 * servem para identificar a entidade.
 */
/**
 * `onReady` que transforma clique numa barra horizontal em seleção do item.
 *
 * O ECharts não entrega o índice da categoria num clique fora da barra desenhada,
 * então a conversão é por pixel: a linha do cursor no eixo Y é o índice na lista
 * já ordenada. Handlers e dados ficam em refs porque o zrender é registrado uma
 * única vez, na criação do gráfico, e precisa enxergar sempre a versão atual.
 */
export function useCliqueEmBarra(dados: ReadonlyArray<[string, number]>, onSelecionar: (nome: string) => void) {
  const ordenadoRef = useRef<Array<[string, number]>>([]);
  ordenadoRef.current = ordenarRanking(dados);
  const onSelecionarRef = useRef(onSelecionar);
  onSelecionarRef.current = onSelecionar;
  return useCallback((instancia: unknown) => {
    const inst = instancia as InstanciaECharts;
    inst.getZr().on('click', (evento) => {
      const pixel: [number, number] = [evento.offsetX, evento.offsetY];
      // Ignora cliques fora da área de plotagem (título, margens)
      if (!inst.containPixel({ gridIndex: 0 }, pixel)) return;
      const convertido = inst.convertFromPixel({ gridIndex: 0 }, pixel);
      const indice = Math.round(convertido?.[1] ?? -1);
      const alvo = ordenadoRef.current[indice];
      if (alvo) onSelecionarRef.current(alvo[0]);
    });
  }, []);
}

export function RankingClicavel({
  dados,
  titulo,
  cor,
  onSelecionar,
  descricaoEmDica: descricaoEmDicaPedida,
  altura = 330,
}: {
  dados: ReadonlyArray<[string, number]>;
  titulo: string;
  cor?: string;
  onSelecionar: (nome: string) => void;
  altura?: number;
  /** Descrição e convite ao clique numa dica "i", em vez de letra miúda. */
  descricaoEmDica?: boolean;
}) {
  const ordenado = useMemo(() => ordenarRanking(dados), [dados]);
  const aoCriar = useCliqueEmBarra(dados, onSelecionar);
  const emJanela = useEmJanela();
  const descricaoEmDica = descricaoEmDicaPedida ?? emJanela;
  // No celular o ranking cabe na tela em vez de rolar de lado: rótulos mais curtos
  // (o nome inteiro está na dica da barra e na tabela) e sem largura mínima.
  const celular = useCelular();

  const option = useMemo<EChartsOption>(() => {
    const base = barrasHorizontais(ordenado, titulo, cor, undefined, celular ? 110 : 190);
    return {
      ...base,
      // O cursor sinaliza que o gráfico é navegável
      series: [{ ...((base.series as unknown[])[0] as object), cursor: 'pointer' }],
    } as EChartsOption;
  }, [ordenado, titulo, cor, celular]);

  const descricao = 'Barras: ocorrências no recorte carregado (n). Frequência não mede mérito. Use a tabela para ler nomes completos, exportar ou abrir uma entidade por teclado.'
    + (descricaoEmDica ? ' Clique em qualquer barra para abrir o dossiê da entidade no Motor de Busca.' : '');
  return <Grafico descricaoEmDica={descricaoEmDica} leitura={{ titulo, descricao, linhas: [...dados].map(([nome, valor]) => ({ nome, valor })), colunas: [{ chave: 'nome', rotulo: 'Nome completo' }, { chave: 'valor', rotulo: 'Ocorrências (n)' }], onAbrir: (l) => onSelecionar(String(l.nome)) }} option={option} altura={altura} larguraMinima={celular ? 0 : 460} onReady={aoCriar} />;
}
