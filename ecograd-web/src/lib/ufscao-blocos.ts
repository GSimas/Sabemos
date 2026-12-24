/**
 * Blocos que o UFSCão escreve no meio da resposta e a tela desenha: diagrama
 * (cerca `mermaid`) e gráfico (cerca `grafico`, com um JSON pequeno). Tabela não
 * precisa de bloco: é Markdown, e `markdownParaHtml` já a resolve.
 *
 * Tudo aqui é texto de modelo: o diagrama perde endereços e estilos antes de chegar
 * ao Mermaid, e o JSON do gráfico é validado em `ufscao-grafico.ts`.
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */

export interface ParteDaResposta {
  tipo: 'texto' | 'mermaid' | 'grafico';
  conteudo: string;
  /** A cerca ainda não fechou: a resposta está sendo escrita ou foi interrompida ali. */
  aberta?: boolean;
}

const CERCA = /^\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const BLOCOS: Record<string, 'mermaid' | 'grafico'> = { mermaid: 'mermaid', grafico: 'grafico', 'gráfico': 'grafico', chart: 'grafico' };

/** Separa a resposta em texto corrido e blocos desenháveis. Cerca de outra linguagem continua no texto. */
export function partesDaResposta(markdown: string): ParteDaResposta[] {
  const partes: ParteDaResposta[] = [];
  let linhas: string[] = [];
  let cerca: { marca: string; tipo?: 'mermaid' | 'grafico' } | null = null;
  const guardar = (tipo: ParteDaResposta['tipo'], aberta?: boolean) => {
    const conteudo = linhas.join('\n');
    linhas = [];
    if (tipo !== 'texto' || conteudo.trim()) partes.push({ tipo, conteudo, ...(aberta ? { aberta } : {}) });
  };
  for (const linha of markdown.split('\n')) {
    const marca = CERCA.exec(linha);
    if (!cerca) {
      const tipo = marca ? BLOCOS[marca[2].toLowerCase()] : undefined;
      if (marca) cerca = { marca: marca[1], tipo };
      if (tipo) guardar('texto'); else linhas.push(linha);
    } else if (marca && !marca[2] && marca[1].startsWith(cerca.marca)) {
      if (cerca.tipo) guardar(cerca.tipo); else linhas.push(linha);
      cerca = null;
    } else linhas.push(linha);
  }
  guardar(cerca?.tipo ?? 'texto', !!cerca?.tipo);
  return partes;
}

/** Só o texto corrido: um `[12]` dentro do JSON de um gráfico não é citação. */
export const textoSemBlocos = (markdown: string) =>
  partesDaResposta(markdown).filter((p) => p.tipo === 'texto').map((p) => p.conteudo).join('\n');

/**
 * Conserta os deslizes de escrita que o modelo repete e que o Mermaid recusa:
 * - linha do tempo: dois-pontos no nome da `section` derruba o desenho inteiro, e "Temas: x" dentro de um
 *   acontecimento o partiria em dois;
 * - fluxograma: rótulo com parênteses fora de aspas.
 */
function consertarMermaid(codigo: string): string {
  const tipo = /^\s*(timeline|flowchart|graph)\b/.exec(codigo)?.[1];
  if (tipo === 'timeline') {
    return codigo.split('\n').map((linha) => {
      if (/^\s*(?:timeline|title|accTitle|accDescr)\b/.test(linha)) return linha;
      if (/^\s*section\s/.test(linha)) return linha.replace(/\s*:\s*/g, ' – ').replace(/ – $/, '');
      const fimDoPeriodo = linha.indexOf(':') + 1;
      return linha.slice(0, fimDoPeriodo) + linha.slice(fimDoPeriodo).replace(/(\S):[ \t]+/g, '$1 – ');
    }).join('\n');
  }
  if (!tipo) return codigo;
  // Só o que está fora de aspas: dentro delas, colchete e barra são texto.
  return codigo.split(/("[^"\n]*")/).map((parte, i) => (i % 2 ? parte : parte
    .replace(/([\w-])\[([^[\]"\n(/\\][^[\]"\n]*)\]/g, '$1["$2"]')
    .replace(/([\w-])\{([^{}"\n]+)\}/g, '$1{"$2"}')
    .replace(/\|([^|"\n]+)\|/g, '|"$1"|'))).join('');
}

/**
 * Código do diagrama pronto para o Mermaid. Saem:
 * - configuração (`%%{…}%%` e o cabeçalho `---`) e cores: quem manda no tema é o
 *   aplicativo, e a cor do modelo fica ilegível no outro tema;
 * - endereços: um nó de imagem ou um `url()` faria o navegador chamar um site
 *   escolhido pelo texto da resposta, que pode ter vindo de um resumo do acervo.
 */
export const limparMermaid = (codigo: string) => consertarMermaid(codigo
  .replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '')
  .replace(/%%\{[\s\S]*?\}%%/g, '')
  .replace(/^[ \t]*(?:style|classDef|linkStyle|click)[ \t].*$/gm, '')
  .replace(/(?:https?:)?\/\/[^\s"'<>)}\]]+/gi, '')
  .replace(/"\[\[([^"]*?)\]\]"/g, '"$1"')
  .trim());
