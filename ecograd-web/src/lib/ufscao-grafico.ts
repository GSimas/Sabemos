/**
 * Os gráficos que o UFSCão escreve na resposta: o JSON é validado campo a campo e vira
 * opção do ECharts, com destaque no hover e, quando os dados permitem, outros tipos
 * para quem lê escolher.
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
import type { EChartsOption } from 'echarts';
import { removerAcentos } from './stopwords';
import { COR_DOS_DEMAIS, LEGENDA_NO_TOPO, numeroDoEixo, TEMA_GRAFICO } from './tema-grafico';

export const NOMES_DOS_TIPOS = {
  barras: 'Barras', barras_horizontais: 'Barras deitadas', linha: 'Linha', area: 'Área', pizza: 'Pizza', rosca: 'Rosca',
  blocos: 'Blocos', radar: 'Radar', mapa_calor: 'Mapa de calor', dispersao: 'Dispersão',
} as const;
export type TipoDeGrafico = keyof typeof NOMES_DOS_TIPOS;
/** Nomes que o modelo usa por hábito, já sem acento e com `_` no lugar de espaço e hífen. */
const APELIDOS: Record<string, TipoDeGrafico> = {
  bar: 'barras', barra: 'barras', colunas: 'barras', line: 'linha', linhas: 'linha', pie: 'pizza', donut: 'rosca', doughnut: 'rosca',
  treemap: 'blocos', heatmap: 'mapa_calor', mapa_de_calor: 'mapa_calor', scatter: 'dispersao', bolhas: 'dispersao', bubble: 'dispersao',
};

export interface PontoDoGrafico { nome: string; x: number; y: number; tamanho?: number }
export interface GraficoDaResposta {
  tipo: TipoDeGrafico;
  titulo: string;
  descricao?: string;
  unidade?: string;
  empilhado: boolean;
  /** Vazias na dispersão, em que cada série traz `pontos`. */
  categorias: string[];
  series: Array<{ nome: string; valores: Array<number | null>; pontos?: PontoDoGrafico[] }>;
  eixoX?: string;
  eixoY?: string;
  rotuloTamanho?: string;
}

const MAX_CATEGORIAS = 500;
const MAX_SERIES = 20;
const MAX_PONTOS = 2000;
const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** O modelo marca nomes do acervo com `[[ ]]`, que num rótulo não vira botão. */
const rotulo = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\[\[|\]\]/g, '').trim().slice(0, 300) : '');

function lerTipo(v: unknown): TipoDeGrafico | undefined {
  const t = removerAcentos(v).toLowerCase().trim().replace(/[\s-]+/g, '_');
  return Object.hasOwn(NOMES_DOS_TIPOS, t) ? t as TipoDeGrafico : Object.hasOwn(APELIDOS, t) ? APELIDOS[t] : undefined;
}

function lerPontos(v: unknown): PontoDoGrafico[] | null {
  if (!Array.isArray(v) || !v.length) return null;
  const pontos: PontoDoGrafico[] = [];
  for (const p of v as Array<Record<string, unknown> | null>) {
    if (!p || !numero(p.x) || !numero(p.y)) return null;
    const tamanho = p.tamanho ?? undefined;
    if (tamanho !== undefined && (!numero(tamanho) || tamanho < 0)) return null;
    pontos.push({ nome: rotulo(p.nome), x: p.x, y: p.y, ...(tamanho === undefined ? {} : { tamanho }) });
  }
  return pontos;
}

/**
 * Lê o JSON de um gráfico. Devolve `null` se algo não bate: número que não é
 * número ou série com tamanho diferente do das categorias desenharia um valor no
 * lugar de outro, e um gráfico errado convence mais que nenhum.
 */
export function lerGrafico(json: string): GraficoDaResposta | null {
  let b: Record<string, unknown>;
  try { b = JSON.parse(json.replace(/,\s*([\]}])/g, '$1')); } catch { return null; }
  if (!b || typeof b !== 'object') return null;
  const tipo = lerTipo(b.tipo);
  if (!tipo || !Array.isArray(b.series) || !b.series.length || b.series.length > MAX_SERIES) return null;
  const categorias = tipo !== 'dispersao' && Array.isArray(b.categorias) ? b.categorias.map(rotulo) : [];
  if (tipo !== 'dispersao' && (!categorias.length || categorias.length > MAX_CATEGORIAS)) return null;
  const series: GraficoDaResposta['series'] = [];
  for (const [i, s] of (b.series as Array<{ nome?: unknown; valores?: unknown; pontos?: unknown } | null>).entries()) {
    const nome = rotulo(s?.nome) || `Série ${i + 1}`;
    if (tipo === 'dispersao') {
      const pontos = lerPontos(s?.pontos);
      if (!pontos) return null;
      series.push({ nome, valores: [], pontos });
      continue;
    }
    const valores = s?.valores;
    if (!Array.isArray(valores) || valores.length !== categorias.length || !valores.every((v) => v === null || numero(v))) return null;
    series.push({ nome, valores: valores as Array<number | null> });
  }
  if (series.reduce((n, s) => n + (s.pontos?.length ?? 0), 0) > MAX_PONTOS) return null;
  const g: GraficoDaResposta = {
    tipo, categorias, series,
    titulo: rotulo(b.titulo) || 'Gráfico do UFSCão',
    descricao: rotulo(b.descricao) || undefined,
    unidade: rotulo(b.unidade) || undefined,
    empilhado: b.empilhado === true,
    eixoX: rotulo(b.eixo_x) || undefined,
    eixoY: rotulo(b.eixo_y) || undefined,
    rotuloTamanho: rotulo(b.tamanho) || undefined,
  };
  return cabe(g, tipo) ? g : null;
}

const semNegativos = (g: GraficoDaResposta) => g.series.every((s) => s.valores.every((v) => (v ?? 0) >= 0));
/** Categorias que são anos ou períodos têm ordem própria, e só entre elas uma linha faz sentido. */
const temporal = (g: GraficoDaResposta) => g.categorias.every((c) => /(^|\D)(1[89]|20)\d\d(\D|$)/.test(c));

/** Os dados cabem no tipo? Parte de um todo não tem valor negativo nem duas séries; radar precisa de três eixos. */
function cabe(g: GraficoDaResposta, tipo: TipoDeGrafico): boolean {
  if (tipo === 'dispersao' || g.tipo === 'dispersao') return tipo === g.tipo;
  if (tipo === 'pizza' || tipo === 'rosca' || tipo === 'blocos') return g.series.length === 1 && semNegativos(g) && g.series[0].valores.some(Boolean);
  if (tipo === 'radar') return g.categorias.length >= 3 && semNegativos(g);
  return true;
}

/** Os tipos entre os quais quem lê pode trocar, com os mesmos dados. O que o UFSCão escolheu está sempre lá. */
export function tiposPossiveis(g: GraficoDaResposta): TipoDeGrafico[] {
  const n = g.categorias.length;
  const ajuda: Partial<Record<TipoDeGrafico, boolean>> = {
    linha: temporal(g) && n > 1, area: temporal(g) && n > 1, pizza: !temporal(g) && n <= 12, rosca: !temporal(g) && n <= 12,
    blocos: !temporal(g) && n > 2, radar: !temporal(g) && n <= 12 && g.series.length > 1 && g.series.length <= 5, mapa_calor: g.series.length > 1,
  };
  return (Object.keys(NOMES_DOS_TIPOS) as TipoDeGrafico[]).filter((t) => t === g.tipo || (cabe(g, t) && (ajuda[t] ?? true)));
}

export const podeOrdenar = (g: GraficoDaResposta) => g.categorias.length > 1 && !temporal(g);
export const podeEmpilhar = (g: GraficoDaResposta, tipo: TipoDeGrafico) =>
  g.series.length > 1 && semNegativos(g) && ['barras', 'barras_horizontais', 'area'].includes(tipo);

/** Categorias do maior para o menor total. Cada valor segue a sua categoria. */
export function ordenarGrafico(g: GraficoDaResposta): GraficoDaResposta {
  const total = (i: number) => g.series.reduce((t, s) => t + (s.valores[i] ?? 0), 0);
  const ordem = g.categorias.map((_, i) => i).sort((a, b) => total(b) - total(a) || a - b);
  return { ...g, categorias: ordem.map((i) => g.categorias[i]), series: g.series.map((s) => ({ ...s, valores: ordem.map((i) => s.valores[i]) })) };
}

/** Os mesmos dados em linhas e colunas, para a vista de tabela. */
export function tabelaDoGrafico(g: GraficoDaResposta): { linhas: Array<Record<string, unknown>>; colunas: Array<{ chave: string; rotulo: string }> } {
  if (g.tipo === 'dispersao') {
    const comTamanho = g.series.some((s) => s.pontos?.some((p) => p.tamanho !== undefined));
    const [x, y] = escritaDosEixos(g);
    return {
      linhas: g.series.flatMap((s) => (s.pontos ?? []).map((p) => ({ nome: p.nome || '-', serie: s.nome, x: x(p.x), y: y(p.y), tamanho: p.tamanho }))),
      colunas: [{ chave: 'nome', rotulo: 'Ponto' }, ...(g.series.length > 1 ? [{ chave: 'serie', rotulo: 'Grupo' }] : []),
        { chave: 'x', rotulo: g.eixoX ?? 'Eixo X' }, { chave: 'y', rotulo: g.eixoY ?? 'Eixo Y' }, ...(comTamanho ? [{ chave: 'tamanho', rotulo: g.rotuloTamanho ?? 'Tamanho' }] : [])],
    };
  }
  return {
    linhas: g.categorias.map((categoria, i) => ({ categoria, ...Object.fromEntries(g.series.map((s, j) => [`s${j}`, s.valores[i]])) })),
    colunas: [{ chave: 'categoria', rotulo: 'Categoria' }, ...g.series.map((s, j) => ({ chave: `s${j}`, rotulo: g.unidade && g.series.length === 1 ? `${s.nome} (${g.unidade})` : s.nome }))],
  };
}

/** Quantas categorias aparecem de uma vez: acima disso, o gráfico ganha uma barra para percorrer o resto. */
const JANELA = { barras: 30, barras_horizontais: 20, linha: 60, area: 60 } as const;
const janela = (g: GraficoDaResposta) => {
  const n = JANELA[g.tipo as keyof typeof JANELA];
  return n && g.categorias.length > n ? n : 0;
};

/** Altura do desenho: nas barras deitadas, cada linha precisa do próprio espaço. */
export const alturaDoGrafico = (g: GraficoDaResposta) => {
  if (g.tipo === 'barras_horizontais') return Math.max(220, 90 + (janela(g) || g.categorias.length) * (g.empilhado ? 26 : Math.max(26, 14 * g.series.length)));
  if (g.tipo === 'mapa_calor') return Math.max(260, 120 + 30 * g.series.length);
  return janela(g) || g.tipo === 'dispersao' ? 360 : 320;
};

const texto = { color: TEMA_GRAFICO.texto, fontSize: 11 };
const eixoFino = { lineStyle: { color: TEMA_GRAFICO.eixo } };
const grade = { lineStyle: { color: TEMA_GRAFICO.grade } };
/** Rótulo sobre a própria cor do dado: branco com contorno escuro, porque nenhuma tinta única lê bem nas oito cores. */
const sobreACor = { color: '#FFFFFF', textBorderColor: '#07110F', textBorderWidth: 3, fontSize: 11 };
/** O nome do eixo fica fora da área que o ECharts reserva aos números: a folga acompanha o maior deles. */
const folgaDoNome = (maior: number) => 16 + 6 * numeroDoEixo(Math.round(maior)).length;
const sombra = { shadowBlur: 16, shadowColor: 'rgba(0, 0, 0, 0.45)' };
const apagado = { itemStyle: { opacity: 0.25 }, lineStyle: { opacity: 0.2 }, areaStyle: { opacity: 0.05 }, label: { opacity: 0.35 } };
/** `id` estável e transição universal: ao trocar de tipo, a barra vira fatia, que vira ponto. */
const movimento = (i: number) => ({
  // Sem o realce pela legenda: ao desligar uma série por ela, o ECharts deixava as outras apagadas de vez.
  id: `s${i}`, legendHoverLink: false, universalTransition: { enabled: true }, animationDuration: 600, animationDurationUpdate: 600, animationEasing: 'cubicOut' as const,
  animationDelay: (j: number) => Math.min(j * 25, 500), stateAnimation: { duration: 220, easing: 'cubicOut' as const }, blur: apagado,
});
const barraDeZoom = {
  type: 'slider' as const, brushSelect: false, showDetail: false, borderColor: TEMA_GRAFICO.eixo, backgroundColor: 'transparent',
  fillerColor: 'rgba(140, 150, 190, 0.25)', handleStyle: { color: TEMA_GRAFICO.texto, borderColor: TEMA_GRAFICO.eixo },
  moveHandleStyle: { color: TEMA_GRAFICO.eixo }, dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }, selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } },
};
/** Pinça do trackpad ou Ctrl com a roda: a roda sozinha continua rolando a conversa. */
const zoomNoDesenho = { type: 'inside' as const, zoomOnMouseWheel: 'ctrl' as const, moveOnMouseWheel: false, preventDefaultMouseMove: false };

/** Ano não leva ponto de milhar: um eixo só de anos é escrito como 2024, não 2.024. */
function escritaDosEixos(g: GraficoDaResposta): [(v: number) => string, (v: number) => string] {
  const pontos = g.series.flatMap((s) => s.pontos ?? []);
  const escrita = (k: 'x' | 'y') => (pontos.every((p) => Number.isInteger(p[k]) && p[k] >= 1800 && p[k] <= 2100) ? String : numeroDoEixo);
  return [escrita('x'), escrita('y')];
}

function dispersao(g: GraficoDaResposta): EChartsOption {
  const [x, y] = escritaDosEixos(g);
  const maior = Math.max(0, ...g.series.flatMap((s) => (s.pontos ?? []).map((p) => p.tamanho ?? 0)));
  const varias = g.series.length > 1;
  const eixo = (nome: string | undefined, escrita: (v: number) => string, nameGap: number) => ({
    type: 'value' as const, scale: true, name: nome, nameLocation: 'middle' as const, nameGap, nameTextStyle: texto,
    ...(escrita === String ? { minInterval: 1 } : {}), axisLine: eixoFino, axisLabel: { ...texto, hideOverlap: true, formatter: escrita }, splitLine: grade,
  });
  return {
    grid: { left: g.eixoY ? 26 : 8, right: 20, top: varias ? 52 : 20, bottom: g.eixoX ? 62 : 40, containLabel: true },
    legend: varias ? { ...LEGENDA_NO_TOPO, type: 'scroll', selectedMode: true } : { show: false },
    tooltip: {
      trigger: 'item',
      formatter: (p: unknown) => {
        const { ponto, seriesName } = { seriesName: (p as { seriesName: string }).seriesName, ponto: (p as { data: { ponto: PontoDoGrafico } }).data.ponto };
        return [ponto.nome || seriesName, ...(varias && ponto.nome ? [seriesName] : []), `${g.eixoX ?? 'X'}: ${x(ponto.x)}`, `${g.eixoY ?? 'Y'}: ${y(ponto.y)}`,
          ...(ponto.tamanho === undefined ? [] : [`${g.rotuloTamanho ?? 'Tamanho'}: ${numeroDoEixo(ponto.tamanho)}`])].join('\n');
      },
    },
    dataZoom: [{ ...barraDeZoom, xAxisIndex: 0, height: 16, bottom: 6, filterMode: 'none' }, { ...zoomNoDesenho, xAxisIndex: 0, yAxisIndex: 0, filterMode: 'none' }],
    xAxis: eixo(g.eixoX, x, 28),
    yAxis: eixo(g.eixoY, y, folgaDoNome(Math.max(...g.series.flatMap((s) => (s.pontos ?? []).map((p) => Math.abs(p.y)))))),
    series: g.series.map((s, i) => ({
      ...movimento(i), name: s.nome, type: 'scatter' as const,
      data: (s.pontos ?? []).map((ponto) => ({ name: ponto.nome, value: [ponto.x, ponto.y], ponto, symbolSize: maior && ponto.tamanho !== undefined ? 8 + 32 * Math.sqrt(ponto.tamanho / maior) : 11 })),
      itemStyle: { opacity: 0.85 },
      emphasis: { scale: 1.5, focus: varias ? 'series' as const : 'self' as const, itemStyle: { opacity: 1, ...sombra },
        label: { show: true, position: 'top' as const, ...sobreACor, formatter: '{b}' } },
    })),
  };
}

export function opcaoDoGrafico(g: GraficoDaResposta): EChartsOption {
  if (g.tipo === 'dispersao') return dispersao(g);
  const varias = g.series.length > 1;
  const legenda = varias ? { ...LEGENDA_NO_TOPO, type: 'scroll' as const, selectedMode: true } : { show: false };
  const comUnidade = (v: unknown) => (numero(v) ? `${numeroDoEixo(v)}${g.unidade === '%' ? '%' : ''}` : 'sem dado');

  if (g.tipo === 'pizza' || g.tipo === 'rosca') {
    const porcento = (p: { percent?: number }) => `${numeroDoEixo(p.percent ?? 0)}%`;
    return {
      tooltip: { trigger: 'item', formatter: (p: unknown) => { const f = p as { name: string; value: number; percent: number }; return `${f.name}\n${g.unidade ?? g.series[0].nome}: ${comUnidade(f.value)} (${numeroDoEixo(f.percent)}%)`; } },
      legend: { ...LEGENDA_NO_TOPO, type: 'scroll', selectedMode: true },
      series: [{
        ...movimento(0), name: g.series[0].nome, type: 'pie', radius: g.tipo === 'rosca' ? ['35%', '62%'] : '62%', center: ['50%', '58%'],
        itemStyle: { borderColor: TEMA_GRAFICO.fundoTooltip, borderWidth: 2, borderRadius: 4 },
        label: { ...texto, formatter: porcento }, labelLine: eixoFino,
        emphasis: { focus: 'self', scaleSize: 12, itemStyle: sombra, label: { fontSize: 14, fontWeight: 'bold', formatter: (p: { name: string; percent?: number }) => `${p.name}\n${porcento(p)}` } },
        data: g.categorias.map((name, i) => ({ name, value: g.series[0].valores[i] ?? 0 })),
      }],
    };
  }

  if (g.tipo === 'blocos') {
    const { categorias, series: [{ nome, valores }] } = ordenarGrafico(g);
    return {
      legend: legenda,
      tooltip: { trigger: 'item', formatter: (p: unknown) => { const f = p as { name: string; value: number }; return `${f.name}\n${g.unidade ?? nome}: ${comUnidade(f.value)}`; } },
      series: [{
        ...movimento(0), name: nome, type: 'treemap', roam: false, nodeClick: false, breadcrumb: { show: false }, left: 0, right: 0, top: 8, bottom: 8,
        itemStyle: { borderColor: TEMA_GRAFICO.fundoTooltip, borderWidth: 0, gapWidth: 3 },
        label: { ...sobreACor, position: 'insideTopLeft', formatter: (p: { name: string; value: unknown }) => `${p.name}\n${comUnidade(p.value)}` },
        emphasis: { focus: 'self', itemStyle: { borderColor: TEMA_GRAFICO.texto, ...sombra } },
        // Do maior para o menor: os oito primeiros têm cor, o resto divide o cinza, e o nome está no bloco.
        data: categorias.map((name, i) => ({ name, value: valores[i] ?? 0, itemStyle: { color: TEMA_GRAFICO.paleta[i] ?? COR_DOS_DEMAIS } })),
      }],
    };
  }

  if (g.tipo === 'radar') {
    const max = Math.max(1e-9, ...g.series.flatMap((s) => s.valores.map((v) => v ?? 0)));
    return {
      legend: legenda,
      tooltip: { trigger: 'item', formatter: (p: unknown) => { const f = p as { name: string; dataIndex: number }; return [f.name, ...g.categorias.map((c, i) => `${c}: ${comUnidade(g.series[f.dataIndex].valores[i])}`)].join('\n'); } },
      radar: { center: ['50%', '56%'], radius: '64%', indicator: g.categorias.map((name) => ({ name, max })), axisName: { ...texto, width: 110, overflow: 'break' as const },
        axisLine: eixoFino, splitLine: { lineStyle: { color: TEMA_GRAFICO.eixo } }, splitArea: { show: false } },
      series: [{
        ...movimento(0), type: 'radar', symbolSize: 6, areaStyle: { opacity: 0.12 }, lineStyle: { width: 2.5 },
        emphasis: { focus: 'self', lineStyle: { width: 4 }, areaStyle: { opacity: 0.35 } },
        // O radar não sabe pular um eixo: sem dado, o ponto fica no centro, e a dica diz "sem dado".
        data: g.series.map((s) => ({ name: s.nome, value: s.valores.map((v) => v ?? 0) })),
      }],
    };
  }

  if (g.tipo === 'mapa_calor') {
    const celulas = g.series.flatMap((s, j) => s.valores.flatMap((v, i) => (v === null ? [] : [[i, j, v]])));
    const todos = celulas.map((c) => c[2]);
    const [min, max] = [Math.min(...todos, 0), Math.max(...todos, 1)];
    // Da cor do fundo à da série: metade das células pede a tinta do texto, e a outra metade, a do painel.
    const tinta = (v: number) => ((v - min) / (max - min) < 0.55 ? TEMA_GRAFICO.texto : TEMA_GRAFICO.fundoTooltip);
    return {
      legend: { show: false },
      tooltip: { trigger: 'item', formatter: (p: unknown) => { const [i, j, v] = (p as { value: number[] }).value; return `${g.series[j].nome}\n${g.categorias[i]}: ${comUnidade(v)}`; } },
      grid: { left: 8, right: 16, top: 12, bottom: 52, containLabel: true },
      xAxis: { type: 'category', data: g.categorias, axisLine: eixoFino, axisLabel: { ...texto, hideOverlap: true } },
      yAxis: { type: 'category', inverse: true, data: g.series.map((s) => s.nome), axisLine: eixoFino, axisLabel: { ...texto, width: 130, overflow: 'truncate' } },
      // `calculable`: as duas alças filtram as células por valor.
      visualMap: { type: 'continuous', calculable: true, min, max, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 110, itemWidth: 12,
        textStyle: texto, formatter: (v: unknown) => numeroDoEixo(Math.round(Number(v) * 100) / 100), inRange: { color: [TEMA_GRAFICO.grade, TEMA_GRAFICO.paleta[0]] } },
      series: [{
        ...movimento(0), type: 'heatmap', data: celulas.map((value) => ({ value, label: { color: tinta(value[2]) } })), itemStyle: { borderColor: TEMA_GRAFICO.fundoTooltip, borderWidth: 2, borderRadius: 3 },
        label: { show: g.categorias.length <= 15, fontSize: 11, formatter: (p: unknown) => numeroDoEixo((p as { value: number[] }).value[2]) },
        emphasis: { itemStyle: { borderColor: TEMA_GRAFICO.texto, ...sombra } },
      }],
    };
  }

  const deitado = g.tipo === 'barras_horizontais';
  const barras = deitado || g.tipo === 'barras';
  const empilhado = g.empilhado && podeEmpilhar(g, g.tipo);
  const visiveis = janela(g);
  const categoria = {
    type: 'category' as const, data: g.categorias, inverse: deitado, boundaryGap: barras,
    axisLine: eixoFino,
    axisLabel: { ...texto, hideOverlap: true, ...(deitado ? { width: 130, overflow: 'truncate' as const } : {}) },
  };
  const maior = Math.max(...g.categorias.map((_, i) => (empilhado ? g.series.reduce((t, s) => t + (s.valores[i] ?? 0), 0) : Math.max(...g.series.map((s) => s.valores[i] ?? 0)))));
  const valor = {
    type: 'value' as const, ...(deitado ? { splitNumber: 3 } : {}), name: g.unidade, nameLocation: 'middle' as const, nameGap: deitado ? 26 : folgaDoNome(maior), nameTextStyle: texto,
    axisLabel: { ...texto, hideOverlap: true, formatter: numeroDoEixo },
    splitLine: grade,
  };
  // No tempo, a janela abre no trecho mais recente; num ranking, no topo.
  const fim = temporal(g) ? g.categorias.length - 1 : visiveis - 1;
  const trecho = { startValue: fim - visiveis + 1, endValue: fim };
  return {
    grid: { left: !deitado && g.unidade ? 24 : 8, right: deitado && visiveis ? 34 : 20, top: varias ? 52 : 16, bottom: (deitado && g.unidade ? 28 : 8) + (visiveis && !deitado ? 30 : 0), containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: barras ? 'shadow' : 'line' }, valueFormatter: comUnidade },
    legend: legenda,
    ...(visiveis ? { dataZoom: [deitado ? { ...barraDeZoom, yAxisIndex: 0, width: 16, right: 4, ...trecho } : { ...barraDeZoom, xAxisIndex: 0, height: 16, bottom: 6, ...trecho }, { ...zoomNoDesenho, ...(deitado ? { yAxisIndex: 0 } : { xAxisIndex: 0 }), ...trecho }] } : {}),
    xAxis: deitado ? valor : categoria,
    yAxis: deitado ? categoria : valor,
    series: g.series.map((s, i) => ({
      ...movimento(i), name: s.nome, data: s.valores,
      ...(empilhado ? { stack: 'total' } : {}),
      ...(barras
        ? { type: 'bar' as const, barMaxWidth: 36, itemStyle: { borderRadius: empilhado ? 0 : deitado ? [0, 4, 4, 0] : [4, 4, 0, 0] }, emphasis: { focus: varias ? 'series' as const : 'self' as const, itemStyle: sombra } }
        : { type: 'line' as const, symbolSize: 8, showSymbol: g.categorias.length <= 12, lineStyle: { width: 2.5 }, emphasis: { focus: 'series' as const, scale: 1.8, lineStyle: { width: 4 } }, ...(g.tipo === 'area' ? { areaStyle: { opacity: 0.18 } } : {}) }),
    })),
  };
}
