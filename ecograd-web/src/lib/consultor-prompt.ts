/**
 * Dossiê e system prompt do UFSCão, o consultor de IA (transcrição de `pages/2_Chat.py`).
 * Montado no navegador e enviado direto ao provedor escolhido pelo usuário (BYOK).
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
import { REGRA_HABILIDADES } from './ufscao-habilidades';
import { PERSONA_UFSCAO, REGRA_MARCAS, REGRAS_DE_SEGURANCA, cercarDadosDoAcervo } from './guardrails';
import { LIMITE_PEDIDO_CORTESIA } from './ia-contexto';
import { chaveBusca, termosBusca } from './utils';

export interface DocenteResumo { nome: string; total: number; temas: string[] }
export interface ItemCatalogo { titulo: string; autores: string[]; orientador: string; macrotema: string; conceitos: string[]; url?: string; ano?: number | null; nivel?: string; /** Só quando há o que ler (`resumoUtilizavel`). */ resumo?: string }
/** Contagens sobre TODOS os registros do recorte: sem elas, um gráfico sairia da amostra de títulos. */
export interface ContagensDoRecorte {
  /** Ano → registros por tipo de trabalho. */
  porAno: Array<[number, Record<string, number>]>;
  semAno: number;
  porMacrotema: Array<[string, number]>;
  porPalavra: Array<[string, number]>;
}
export interface DossieConsultor {
  nomePrograma: string;
  totalDocumentos: number;
  /** Top-10 orientadores por Degree Centrality. */
  lideresVolume: string[];
  /** Top-10 orientadores por Betweenness Centrality. */
  pontesInterdisciplinares: string[];
  /** Top-20 conceitos por Degree Centrality. */
  principaisConceitos: string[];
  docentes: DocenteResumo[];
  catalogo: ItemCatalogo[];
  contagens?: ContagensDoRecorte;
}

/**
 * Tetos do contexto enviado a cada pergunta.
 *
 * O dossiê antigo despejava 1.500 trabalhos e todos os orientadores em toda
 * mensagem — 75 a 80 mil tokens por pergunta, pagos pelo usuário, quase todos
 * sobre assuntos que a pergunta não tocava. Agora o recorte é escolhido **por
 * pergunta**: entra o que casa com ela, o resto vira amostra espaçada, e o
 * prompt declara os dois números para o modelo não confundir recorte com base.
 */
export const MAX_CATALOGO = 120;
/** Na cortesia quem paga é o projeto, e o pedido inteiro tem teto: um recorte grande não passava. */
export const MAX_CATALOGO_CORTESIA = 40;
export const MAX_DOCENTES = 40;
/** Na cortesia vão menos orientadores e menos temas de cada um: sem corte, só eles passavam de 30 mil caracteres. */
export const MAX_DOCENTES_CORTESIA = 15;
const MAX_TEMAS_CORTESIA = 8;
/**
 * Caracteres de resumo por pergunta: uns 7 resumos na cortesia e uns 15 com chave própria. Na cortesia eles
 * ficam só com o que sobra do teto do pedido, depois do resto do prompt e da conversa.
 */
export const MAX_RESUMOS = 28000;
export const MAX_RESUMOS_CORTESIA = 12000;
/** O mesmo corte de `resumos_das_obras`, no índice. */
const MAX_RESUMO = 3000;
/** Termos curtos e palavras de ligação casariam com tudo. */
const VAZIAS = new Set(['para', 'como', 'quais', 'quem', 'sobre', 'entre', 'mais', 'pode', 'essa', 'esse', 'isso', 'meu', 'minha', 'qual', 'onde', 'quando', 'porque', 'ainda', 'tambem', 'todos', 'toda', 'todas', 'trabalho', 'trabalhos', 'tese', 'teses', 'dissertacao', 'dissertacoes', 'professor', 'professores', 'orientador', 'orientadores', 'pesquisa', 'pesquisas', 'pesquisar', 'faca', 'resumo', 'resumos', 'achados', 'resultados', 'area', 'tema', 'temas',
  // Palavras de quem continua a conversa: sozinhas, não dizem sobre o que é a pergunta.
  'dele', 'dela', 'deles', 'delas', 'neles', 'nelas', 'eles', 'elas', 'esses', 'essas', 'este', 'esta', 'estes', 'estas', 'desse', 'dessa', 'desses', 'dessas', 'deste', 'desta', 'destes', 'destas', 'nesse', 'nessa', 'nesses', 'nessas', 'disso', 'aquele', 'aquela', 'aqueles', 'aquelas', 'cada', 'outro', 'outra', 'outros', 'outras', 'mesmo', 'mesma', 'dois', 'duas', 'tres', 'primeiro', 'primeira', 'primeiros', 'segundo', 'segunda', 'terceiro', 'terceira', 'ultimo', 'ultima',
  'metodo', 'metodos', 'metodologia', 'metodologias', 'conclusao', 'conclusoes', 'objetivo', 'objetivos', 'resultado', 'fontes', 'limites', 'limitacoes', 'contribuicao', 'contribuicoes', 'citado', 'citados', 'citadas', 'acima', 'anterior', 'anteriores', 'autor', 'autora', 'autores', 'orienta', 'orientou', 'usado', 'usados', 'usada', 'usadas', 'usam', 'usou', 'usaram', 'foram', 'dizem', 'chegaram',
  'agora', 'quero', 'queria', 'gostaria', 'preciso', 'encontre', 'busque', 'existe', 'existem', 'fala', 'falam', 'trata', 'tratam', 'melhor', 'explique', 'explica', 'detalhe', 'detalhes', 'detalhar', 'compare', 'comparar', 'resuma', 'resumir', 'fale', 'liste', 'mostre', 'monte', 'diferenca', 'diferencas', 'comum', 'tabela']);

/** Sem a pontuação: "juvenal?" não casaria com nada, e a última palavra costuma ser o assunto. */
const termosDaPergunta = (pergunta: string) => termosBusca(pergunta.replace(/[^\p{L}\p{N}-]+/gu, ' ')).filter((t) => t.length >= 4 && !VAZIAS.has(t));

/** Quantos termos da pergunta aparecem no item. */
const pontuar = (texto: string, termos: readonly string[]) => {
  const chave = chaveBusca(texto);
  return termos.reduce((n, t) => n + (chave.includes(t) ? 1 : 0), 0);
};

/** Amostra espaçada: preserva a variedade do conjunto sem escolher pelas pontas. */
function amostraEspacada<T>(itens: readonly T[], quantidade: number): T[] {
  if (itens.length <= quantidade) return [...itens];
  const salto = itens.length / quantidade;
  return Array.from({ length: quantidade }, (_, i) => itens[Math.floor(i * salto)]);
}

/** Uma mensagem da conversa, como vai ao provedor. */
export interface MensagemDaConversa { role: string; content: string }

/** "E os métodos deles?" não tem assunto próprio: vale o da última pergunta que tinha. */
const assuntoDe = (pergunta: string, conversa: readonly MensagemDaConversa[]) => (termosDaPergunta(pergunta).length
  ? pergunta
  : [...conversa].reverse().find((m) => m.role === 'user' && termosDaPergunta(m.content).length)?.content ?? pergunta);

/** "Deles", "esses", "citados": a pergunta aponta para o que já foi dito. Sem "deste": "deste recorte" não aponta. */
const RETOMADA = /\b([dn]?el[ea]s|del[ea]|[dn]?ess[ea]s|citad[oa]s?|acima|anterior(es)?)\b/;

/** Quantas respostas atrás ainda valem como assunto da conversa. */
const RESPOSTAS_LEMBRADAS = 3;
/** Título mais curto que isto apareceria no texto por acaso. */
const TITULO_RECONHECIVEL = 20;

/** Os trabalhos da resposta mais recente que citou algum, pelo link ou pelo título, na ordem em que aparecem nela. */
export function citadosNaConversa(catalogo: readonly ItemCatalogo[], conversa: readonly MensagemDaConversa[]): ItemCatalogo[] {
  const respostas = conversa.filter((m) => m.role === 'assistant').slice(-RESPOSTAS_LEMBRADAS).reverse();
  if (!respostas.length) return [];
  const titulos = catalogo.map((i) => chaveBusca(i.titulo));
  for (const { content } of respostas) {
    const texto = chaveBusca(content);
    // Endereço inteiro, e não trecho: `.../2345` está contido em `.../23456`.
    const links = new Map([...content.matchAll(/https?:\/\/[^\s)\]<>"|]+/g)].reverse().map((m) => [m[0].replace(/[.,;:]+$/, ''), m.index]));
    const achados = catalogo.flatMap((item, i) => {
      const onde = (item.url && links.get(item.url)) ?? (titulos[i].length >= TITULO_RECONHECIVEL ? texto.indexOf(titulos[i]) : -1);
      return typeof onde === 'number' && onde >= 0 ? [{ item, onde }] : [];
    });
    if (achados.length) return achados.sort((a, b) => a.onde - b.onde).map((a) => a.item);
  }
  return [];
}

export interface SelecaoCatalogo { itens: ItemCatalogo[]; relevantes: number; total: number }

/**
 * Trabalhos enviados nesta pergunta: primeiro os que casam com ela, do que casa
 * mais para o que casa menos; o que sobrar de cota vira amostra espaçada do
 * restante, para o modelo ainda enxergar o conjunto.
 *
 * Os trabalhos já citados na conversa entram junto: na frente, quando a pergunta
 * não traz assunto próprio ou aponta para eles; senão, depois dos que casam com
 * ela inteira, para a mudança de assunto não gastar resumo com o assunto velho.
 */
export function selecionarCatalogo(catalogo: readonly ItemCatalogo[], pergunta: string, limite = MAX_CATALOGO, conversa: readonly MensagemDaConversa[] = []): SelecaoCatalogo {
  const termos = termosDaPergunta(assuntoDe(pergunta, conversa));
  const citados = citadosNaConversa(catalogo, conversa);
  const total = catalogo.length;
  if (!termos.length && !citados.length) return { itens: amostraEspacada(catalogo, limite), relevantes: 0, total };
  const pontuados = catalogo.map((item, ordem) => ({
    item, ordem,
    ponto: pontuar([item.titulo, item.orientador, item.macrotema, item.conceitos.join(' '), item.autores.join(' ')].join(' · '), termos),
  }));
  const casam = pontuados.filter((p) => p.ponto > 0).sort((a, b) => b.ponto - a.ponto || a.ordem - b.ordem);
  const retoma = !termosDaPergunta(pergunta).length || RETOMADA.test(chaveBusca(pergunta));
  const inteiros = retoma ? 0 : casam.filter((p) => p.ponto === termos.length).length;
  // O Set tira o repetido e guarda a primeira posição.
  const relevantes = new Set([...casam.slice(0, inteiros).map((p) => p.item), ...citados, ...casam.slice(inteiros).map((p) => p.item)]);
  const escolhidos = [...relevantes].slice(0, limite);
  const restantes = catalogo.filter((item) => !relevantes.has(item));
  return { itens: [...escolhidos, ...amostraEspacada(restantes, limite - escolhidos.length)], relevantes: relevantes.size, total };
}

/** Orientadores enviados: os que a pergunta cita ou cujo tema casa, depois os de maior volume. */
export function selecionarDocentes(docentes: readonly DocenteResumo[], pergunta: string, limite = MAX_DOCENTES): DocenteResumo[] {
  const termos = termosDaPergunta(pergunta);
  if (!termos.length) return docentes.slice(0, limite);
  const pontuados = docentes.map((d, ordem) => ({ d, ordem, ponto: pontuar([d.nome, d.temas.join(' ')].join(' · '), termos) }));
  const casam = pontuados.filter((p) => p.ponto > 0).sort((a, b) => b.ponto - a.ponto || a.ordem - b.ordem).map((p) => p.d);
  const resto = pontuados.filter((p) => p.ponto === 0).map((p) => p.d);
  return [...casam, ...resto].slice(0, limite);
}

/**
 * Os resumos que vão junto, na ordem da seleção: os que casam com a pergunta primeiro. A mesma obra em duas
 * coleções entra uma vez.
 * ponytail: a seleção casa com os metadados, não com o texto do resumo; se fizer falta, buscar no worker.
 */
export function selecionarResumos(itens: readonly ItemCatalogo[], teto = MAX_RESUMOS): Array<{ titulo: string; resumo: string }> {
  const saida: Array<{ titulo: string; resumo: string }> = [];
  const vistos = new Set<string>();
  let resto = teto;
  for (const { titulo, resumo } of itens) {
    if (!resumo || vistos.has(resumo)) continue;
    const texto = resumo.length > MAX_RESUMO ? `${resumo.slice(0, MAX_RESUMO)} [resumo cortado aqui por tamanho]` : resumo;
    const tamanho = texto.length + titulo.length + 20;
    if (tamanho > resto) break;
    vistos.add(resumo);
    saida.push({ titulo, resumo: texto.replace(/\s+/g, ' ') });
    resto -= tamanho;
  }
  return saida;
}

function montarDossie(d: DossieConsultor, pergunta: string, cortesia: boolean, ocupado: number, conversa: readonly MensagemDaConversa[]): string {
  let ctx = `=== DOSSIÊ INSTITUCIONAL: ${d.nomePrograma.toUpperCase()} ===\n`;
  ctx += `Registros na seleção local: ${d.totalDocumentos}\n`;
  ctx += `Perfis agregados de orientadores fornecidos: ${d.docentes.length} (zero significa ausência desses perfis no contexto, não ausência de orientadores ou vínculo ativo)\n\n`;

  ctx += '--- MÉTRICAS DE REDE (SNA) ---\n';
  ctx += `Orientadores por grau na rede (não é contagem de orientações): ${d.lideresVolume.join(', ')}\n`;
  ctx += `Orientadores por intermediação na rede: ${d.pontesInterdisciplinares.join(', ')}\n`;
  ctx += `Principais Conceitos Pesquisados: ${d.principaisConceitos.join(', ')}\n\n`;

  ctx += 'Nenhuma contagem deste dossiê informa atividade atual, credenciamento ou disponibilidade de vagas. Campos e listas vazios são informação ausente, não evidência negativa.\n';

  if (d.contagens) {
    const pares = (p: Array<[string, number]>) => p.map(([k, v]) => `${k}: ${v}`).join('; ') || 'nenhum';
    ctx += '--- CONTAGENS (apuradas sobre TODOS os registros do recorte, e não sobre a lista de trabalhos abaixo; a unidade é registro) ---\n';
    ctx += `Por ano e tipo: ${d.contagens.porAno.map(([ano, tipos]) => `${ano} (${Object.entries(tipos).map(([t, n]) => `${t} ${n}`).join(', ')})`).join('; ')}. Sem ano: ${d.contagens.semAno}. Os últimos anos ainda estão em coleta: não são queda.\n`;
    ctx += cercarDadosDoAcervo(`Por macrotema: ${pares(d.contagens.porMacrotema)}\nPalavras-chave mais frequentes: ${pares(d.contagens.porPalavra)}`) + '\n\n';
  }

  const assunto = assuntoDe(pergunta, conversa);
  const termos = termosDaPergunta(assunto);
  const docentes = selecionarDocentes(d.docentes, assunto, cortesia ? MAX_DOCENTES_CORTESIA : MAX_DOCENTES);
  ctx += `--- PERFIL DE ORIENTAÇÃO (${docentes.length} de ${d.docentes.length} orientadores, escolhidos pelo assunto da pergunta) ---\n`;
  for (const doc of docentes) {
    // Os temas que casam primeiro: é por eles que o orientador foi escolhido.
    const temas = cortesia ? [...doc.temas].sort((a, b) => pontuar(b, termos) - pontuar(a, termos)).slice(0, MAX_TEMAS_CORTESIA) : doc.temas;
    const fora = doc.temas.length - temas.length;
    ctx += `- ${doc.nome} | ${doc.total} orientações | temas: ${temas.join(', ')}${fora ? ` e mais ${fora}` : ''}\n`;
  }

  const { itens, relevantes, total } = selecionarCatalogo(d.catalogo, pergunta, cortesia ? MAX_CATALOGO_CORTESIA : MAX_CATALOGO, conversa);
  ctx += `\n--- TRABALHOS (${itens.length} de ${total} registros do recorte carregado) ---\n`;
  ctx += relevantes > 0
    ? `Os ${Math.min(relevantes, itens.length)} primeiros casam com o assunto da pergunta ou foram citados nas últimas respostas (de ${relevantes} assim no recorte); os demais são amostra espaçada do restante. Não conclua que um trabalho ausente não existe: a lista é seleção, não a base inteira.\n`
    : 'A pergunta não trouxe termos para selecionar; esta é uma amostra espaçada do recorte. Não conclua que um trabalho ausente não existe.\n';
  const linhas = itens.map((item) => {
    const pks = item.conceitos.slice(0, 4).join(', ');
    const link = item.url ? ` | L: ${item.url}` : '';
    return `T: ${item.titulo} |${item.ano ? ` Ano: ${item.ano} |` : ''}${item.nivel ? ` Tipo: ${item.nivel} |` : ''} A: ${item.autores[0] ?? ''} | O: ${item.orientador} | M: ${item.macrotema} | C: ${pks}${link}`;
  });
  // Título e palavra-chave vieram do depósito no repositório, sem revisão pensando
  // em modelo de linguagem: entram cercados, como dado.
  ctx += cercarDadosDoAcervo(linhas.join('\n'));

  // 500 de folga: o cabeçalho desta seção e as marcas da cerca.
  const sobra = LIMITE_PEDIDO_CORTESIA - ocupado - ctx.length - 500;
  const resumos = selecionarResumos(itens, cortesia ? Math.min(MAX_RESUMOS_CORTESIA, sobra) : MAX_RESUMOS);
  ctx += `\n\n--- RESUMOS (${resumos.length} dos ${itens.length} trabalhos listados acima, na mesma ordem) ---\n`;
  ctx += resumos.length
    ? cercarDadosDoAcervo(resumos.map((r) => `T: ${r.titulo}\nResumo: ${r.resumo}`).join('\n\n'))
    : itens.some((i) => i.resumo)
      ? 'Nenhum resumo coube neste pedido: a conversa e o recorte ocuparam o espaço. Se a pergunta depende deles, diga isso e sugira limpar a conversa ou carregar menos coleções.'
      : 'Nenhum dos trabalhos listados tem resumo utilizável no acervo.';

  return ctx;
}

/** `conversa`: as mensagens que vão junto. Dizem de que trabalhos se fala, e quanto espaço sobra na cortesia. */
export function promptConsultor(d: DossieConsultor, pergunta = '', turnosHerdados = 0, cortesia = false, conversa: readonly MensagemDaConversa[] = []): string {
  const regras = `
${PERSONA_UFSCAO}

Nesta tela você é também analista de inteligência de redes, sobre o(s) programa(s) carregado(s): ${d.nomePrograma}. A decisão final é sempre de quem pergunta.

${REGRAS_DE_SEGURANCA}

O QUE VOCÊ RECEBEU
Um contexto parcial: contagens do recorte inteiro, uma seleção de trabalhos e de orientadores, e estatísticas de rede. Número sobre o recorte sai das CONTAGENS e dos perfis; nunca conte a lista de trabalhos para dar um total. O catálogo pode conter TCCs. Você recebeu o resumo de parte dos trabalhos, na seção RESUMOS, e nunca o texto integral. Perguntas sobre objetivo, método, resultados ou achados se respondem por esses resumos: atribua cada afirmação ao trabalho e diga que ela vem do resumo. Se o resumo não traz o resultado, diga isso. De trabalho listado sem resumo você só tem os metadados: não deduza o conteúdo pelo título. Não afirme cobertura completa nem qualidade científica a partir de centralidade. Jamais interprete zero perfis agregados como nenhum docente ativo identificado.

SUA MISSÃO:
1. Auxiliar futuros mestrandos e doutorandos a refinarem suas propostas de pesquisa.
2. Sugerir orientadores relacionados ao tema, explicando os indícios e limites com base na ideia do candidato, cruzando a ideia dele com as 'Especialidades' dos professores listados.
3. Sugerir teses/dissertações anteriores para o aluno ler e se inspirar. SEMPRE que recomendar um trabalho que possua um LINK no catálogo, você DEVE formatar o título como um hiperlink Markdown clicável. Exemplo: [Título da Tese](https://link-da-tese.ufsc.br).
4. Explicar a dinâmica da rede do programa (quem são os líderes de pesquisa, quem atua como ponte interdisciplinar).

REGRAS DE CONDUTA:
- Baseie suas recomendações EXCLUSIVAMENTE nos dados fornecidos no Dossiê abaixo.
- Use a sintaxe Markdown para criar hiperlinks nos títulos dos documentos recomendados.
${REGRA_MARCAS}
- Se a ideia de projeto do candidato fugir completamente do escopo do programa, seja honesto e diga que o programa pode não ser o melhor encaixe, ou sugira uma adaptação para os 'Principais Conceitos Pesquisados'.

${REGRA_HABILIDADES}

${turnosHerdados > 0 ? `
CONVERSA HERDADA DA TELA INICIAL:
As primeiras ${turnosHerdados} trocas desta conversa vieram da tela inicial e foram respondidas sobre o ACERVO INTEIRO da UFSC, por um índice com o texto dos resumos. O dossiê abaixo é outro recorte: só as coleções que estão carregadas agora, com o resumo de parte dos trabalhos.
- Use essas trocas para entender o assunto e resolver o que a pergunta atual retoma (\"e depois de 2020?\", \"e esse orientador?\").
- Não as trate como fonte: não repita os números delas nem reaproveite as citações [n], que se referiam a outra lista de obras.
- Trabalho citado lá pode não estar no dossiê daqui. Se a resposta depende dele, diga que ele veio da conversa sobre o acervo inteiro e não está no recorte carregado.
` : ''}
DOSSIÊ DE CONHECIMENTO (BASE DE DADOS):
`;
  return `${regras}${montarDossie(d, pergunta, cortesia, regras.length + conversa.reduce((n, m) => n + m.content.length, 0), conversa)}\n`;
}
