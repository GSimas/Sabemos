import { TEMA_GRAFICO } from './tema-grafico';

/*
 * As oito cores de série em cada estilo e tema, na ordem de `TEMA_GRAFICO.paleta`. Foram calculadas, não escolhidas a
 * olho: todo par é distinto para a visão comum e para protanopia e deuteranopia, e toda cor tem 3:1 sobre o painel.
 * `tests/cores-graficos.test.ts` cobra isso: cor nova só entra se passar lá. A troca é por cor, então paleta,
 * quadrantes do Radar e grupos das redes mudam juntos.
 */
const SERIES = {
  verde: {
    escuro: ['#B8FF4A', '#28D9E1', '#F7A555', '#863CE5', '#E80F02', '#178146', '#2D98FD', '#D274B2'],
    claro: ['#236E5E', '#219ABB', '#994F09', '#9B63FE', '#FA5612', '#09A24B', '#123BDC', '#801381'],
  },
  cristal: {
    escuro: ['#AFB2FF', '#2FD6B8', '#FAAF31', '#A14AC4', '#C4540F', '#2A6BFF', '#0A9DBB', '#F5278A'],
    claro: ['#2342B8', '#007D64', '#BE8812', '#8E00FB', '#A3040A', '#7B7AFF', '#2E9EC2', '#EC1582'],
  },
};
const series = (cores: string[]) => Object.fromEntries(TEMA_GRAFICO.paleta.map((c, i) => [c, cores[i]]));

/** Texto, eixos e fundos do Cristal: os azuis e cinzas-azulados do Minimal, do Scientata Lab. */
const CRISTAL: Record<'claro' | 'escuro', Record<string, string>> = {
  claro: { ...series(SERIES.cristal.claro),
    '#CBD2CE': '#40558F', '#DEE2DC': '#0B2574', '#4D5954': '#9FB0EE', '#16241F': '#DBE3F8',
    '#0D1C17': '#FFFFFF', '#2C3834': '#CAD5F5', '#FFFFFF': '#0B2574' },
  escuro: { ...series(SERIES.cristal.escuro),
    '#CBD2CE': '#B7C2E6', '#DEE2DC': '#E6EBFD', '#4D5954': '#4B5A92', '#16241F': '#232A54',
    '#0D1C17': '#161C38', '#2C3834': '#364273' },
};
const VERDE: Record<'claro' | 'escuro', Record<string, string>> = {
  claro: { ...series(SERIES.verde.claro),
    '#CBD2CE': '#2A3732', '#DEE2DC': '#16241F', '#4D5954': '#6E7B75',
    '#16241F': '#D4D3CB', '#0D1C17': '#F8F7F2', '#2C3834': '#7A827C', '#FFFFFF': '#2A3732' },
  escuro: series(SERIES.verde.escuro),
};
/** Escala contínua (mapa de cobertura) tem ordem própria: não segue as cores de série. No Cristal, vai a azul, não a verde. */
const ESCALA_CRISTAL: Record<string, string> = { '#F5BD59': '#F2B35B', '#C8E26A': '#A9BDFF', '#8FCF3E': '#5B7BEF' };

/** Escala de um matiz só, do fundo à primeira cor da série (mapa de calor do UFSCão): esta segue o tema. */
const DA_SERIE = [TEMA_GRAFICO.grade, TEMA_GRAFICO.paleta[0]];

/** A cor que um traço do Verde Luminoso escuro ganha no tema e estilo atuais. */
export function corDoEstilo(cor: string, claro: boolean, cristal = false): string {
  const tabela = (cristal ? CRISTAL : VERDE)[claro ? 'claro' : 'escuro'];
  return tabela[cor.toUpperCase()] ?? cor;
}

/** Adapt drawing styles only. Values, labels, series order, categories and callbacks stay intact. */
export function adaptarGrafico<T>(opcao: T, claro: boolean, reduzir: boolean, cristal = false): T {
  const cor = (v: string) => corDoEstilo(v, claro, cristal);
  const visitar = (v: unknown, chave = ''): unknown => {
    if (chave === 'inRange') return JSON.parse(JSON.stringify(v), (_, x) => (DA_SERIE.includes(x as string) ? cor(x as string) : cristal ? ESCALA_CRISTAL[x as string] ?? x : x));
    if (typeof v === 'string' && ['color', 'backgroundColor', 'borderColor'].includes(chave)) return v.toUpperCase() === '#FFFFFF' ? v : cor(v);
    if (reduzir && chave === 'animation') return false;
    if (Array.isArray(v)) return v.map(x => visitar(x, chave));
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k,x]) => [k,visitar(x,k)]));
    return v;
  };
  const resultado = visitar(opcao) as Record<string, unknown>;
  if (resultado && Array.isArray(resultado.series)) {
    const cores = TEMA_GRAFICO.paleta.length;
    const lista = resultado.series as Array<Record<string, unknown>>;
    // Acabaram as cores: barras e setores ganham textura, e linhas, tracejado. Repetir a cor sozinha confundiria duas séries.
    const partes = Math.max(lista.filter((x) => x.type === 'bar').length, ...lista.map((x) => (x.type === 'pie' && Array.isArray(x.data) ? x.data.length : 0)));
    if (partes > cores) resultado.aria = { ...(resultado.aria as object), enabled: true, decal: { show: true } };
    resultado.series = lista.map((item, i) => {
      if (item.type === 'wordCloud') return { ...item, textStyle: { ...(item.textStyle as object), color: cor('#CBD2CE') } };
      // O contorno é da cor do painel: claro, ele cobria a cor dos pontos pequenos. Barra não tem contorno, que apagaria
      // os segmentos de um ou dois pixels.
      if (item.type === 'scatter') return { ...item, itemStyle: { borderColor: cor('#0D1C17'), borderWidth: 1.5, ...(item.itemStyle as object) } };
      if (item.type === 'line' && i >= cores) return { ...item, lineStyle: { ...(item.lineStyle as object), type: 'dashed' } };
      return item;
    });
  }
  return resultado as T;
}
