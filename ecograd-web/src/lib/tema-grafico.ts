/**
 * Tokens visuais dos gráficos.
 *
 * Ficam em `lib`, e não no componente do gráfico, porque os construtores de
 * opção também vivem aqui — e são usados tanto pela tela quanto pela montagem
 * do relatório em PDF, que não monta React nenhum. `components/ui/Chart`
 * reexporta os dois nomes, então quem já os importava de lá segue funcionando.
 */

/** Tokens compartilhados por todos os gráficos (tema escuro, paleta Scientata). */
export const TEMA_GRAFICO = {
  texto: '#CBD2CE',
  eixo: '#4D5954',
  grade: '#16241F',
  fundoTooltip: '#0D1C17',
  // Nomes das cores de série, na ordem: a cor que aparece em cada estilo e tema está em `aparencia-graficos.ts`.
  // Fora do `Grafico` (legenda em HTML), passe pelo `corDoEstilo`.
  paleta: ['#B8FF4A', '#53D7D0', '#E9A13B', '#6A7DFF', '#E56D45', '#8FCF3E', '#55BADC', '#F5BD59'],
};

/** Legenda no topo: marcas curtas, para quatro séries caberem em duas linhas no celular. Pede `grid.top` de 52. */
export const LEGENDA_NO_TOPO = { top: 4, itemWidth: 14, itemHeight: 10, itemGap: 12, textStyle: { color: TEMA_GRAFICO.texto, fontSize: 11 } };

/** O que não tem cor própria: “Demais”, sem grupo. */
export const COR_DOS_DEMAIS = '#6E7B75';

/** Número do eixo com ponto de milhar: o ECharts escreve "1,000". */
export const numeroDoEixo = (v: number) => v.toLocaleString('pt-BR');

/** Cores semânticas dos quadrantes do Radar: os matizes do Streamlit, no tom da Scientata. */
export const CORES_QUADRANTE: Record<string, string> = {
  '↗ Tendência': '#8FCF3E',
  '↖ Sinal Fraco': '#E9A13B',
  '↘ Mainstream': '#55BADC',
  '↙ Base/Declínio': '#E56D45',
};
