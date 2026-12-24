/**
 * Habilidades do UFSCão, num lugar só: cada uma é um botão na conversa (o pedido
 * pronto, para quem pergunta completar ou só enviar) e uma linha do prompt (como
 * o modelo a executa). Uma habilidade nova é um item a mais nesta lista.
 *
 * Importa por caminho relativo: os testes compilam com um tsconfig próprio que
 * não resolve o atalho `@/`.
 */
export interface Habilidade {
  id: string;
  nome: string;
  /** Pedido na análise carregada: já vale para o recorte inteiro. */
  noRecorte: string;
  /** Pedido sobre o acervo inteiro: termina onde a pessoa escreve o assunto. */
  noAcervo: string;
  /** Como executar, para o modelo. */
  instrucao: string;
}

export const HABILIDADES: readonly Habilidade[] = [
  { id: 'tabela', nome: 'Tabela', noRecorte: 'Monte uma tabela com os principais orientadores deste recorte, o número de orientações e os temas de cada um.', noAcervo: 'Monte uma tabela com os principais trabalhos, ano, orientador e coleção sobre ',
    instrucao: 'tabela Markdown, uma linha por item, com todas as linhas que o contexto sustenta.' },
  { id: 'grafico', nome: 'Gráfico', noRecorte: 'Faça um gráfico da produção por ano deste recorte e explique o que ele mostra.', noAcervo: 'Faça um gráfico da produção por ano sobre ',
    instrucao: 'bloco `grafico` no tipo que serve ao pedido e, depois dele, a leitura: o que sobe, o que cai, o que é exceção.' },
  { id: 'diagrama', nome: 'Diagrama', noRecorte: 'Desenhe um mapa mental dos macrotemas deste recorte e das palavras-chave de cada um.', noAcervo: 'Desenhe um mapa mental dos subtemas de ',
    instrucao: 'bloco `mermaid` no formato que serve ao pedido: `mindmap` para temas, `flowchart` para relações e processos, `timeline` para cronologia.' },
  { id: 'comparar', nome: 'Comparar', noRecorte: 'Compare os dois orientadores com mais trabalhos neste recorte: temas, volume e trabalhos de cada um.', noAcervo: 'Compare, em volume, períodos, programas e temas, ',
    instrucao: 'tabela lado a lado com os mesmos critérios para cada item, gráfico se houver número comparável, e um parágrafo com as diferenças. Sem apontar vencedor nem julgar qualidade.' },
  { id: 'linha-do-tempo', nome: 'Linha do tempo', noRecorte: 'Faça uma linha do tempo dos trabalhos e temas deste recorte, por período.', noAcervo: 'Faça uma linha do tempo das pesquisas sobre ',
    instrucao: 'diagrama `timeline` por período, com trabalhos do contexto em cada um, e a evolução contada em texto.' },
  { id: 'orientacao', nome: 'Mapa de orientação', noRecorte: 'Desenhe um mapa de quem orientou quem nos trabalhos deste recorte, agrupado por tema.', noAcervo: 'Desenhe um mapa de quem orientou quem nos trabalhos sobre ',
    instrucao: '`flowchart LR` de orientador para orientando, só com vínculos que estão no contexto.' },
  { id: 'revisao', nome: 'Síntese do tema', noRecorte: 'Escreva uma síntese completa do que este recorte pesquisa: temas, fases, métodos citados nos títulos e trabalhos de referência para começar.', noAcervo: 'Escreva uma síntese completa, com fontes, do que o acervo pesquisa sobre ',
    instrucao: 'texto longo em seções com subtítulos: panorama, frentes de pesquisa, evolução, pessoas e programas, limites dos dados. Cada afirmação apoiada em trabalho do contexto.' },
  { id: 'lacunas', nome: 'Lacunas e tendências', noRecorte: 'Que temas cresceram, quais diminuíram e que combinações de temas quase não aparecem neste recorte?', noAcervo: 'Que temas cresceram, quais diminuíram e o que quase não aparece no acervo sobre ',
    instrucao: 'compare períodos com números do contexto. Lacuna é "pouco ou nada no que recebi", nunca "ninguém pesquisou".' },
  { id: 'projeto', nome: 'Refinar projeto', noRecorte: 'Me ajude a refinar meu projeto de pesquisa. Minha ideia é: ', noAcervo: 'Me ajude a refinar meu projeto de pesquisa. Minha ideia é: ',
    instrucao: 'devolva a pergunta de pesquisa em até três formulações, os trabalhos próximos, quem já orientou o assunto e o que ainda falta definir. Termine com as perguntas que a pessoa precisa responder.' },
  { id: 'leitura', nome: 'Roteiro de leitura', noRecorte: 'Monte um roteiro de leitura com os trabalhos deste recorte, do introdutório ao específico, dizendo por que ler cada um.', noAcervo: 'Monte um roteiro de leitura, do introdutório ao específico, sobre ',
    instrucao: 'lista numerada em etapas, com o motivo de cada trabalho estar ali.' },
];

/**
 * Regra de prompt das duas telas. O exemplo do gráfico é o formato que
 * `lerGrafico` aceita, e `ufscao-blocos.test.ts` confere que aceita mesmo.
 */
export const REGRA_HABILIDADES = `HABILIDADES (use a que o pedido pede, mesmo sem ser nomeada; combine quando ajudar, e nenhuma quando uma frase basta)
${HABILIDADES.map((h) => `- **${h.nome}:** ${h.instrucao}`).join('\n')}

COMO DESENHAR (o Sabemos desenha estes blocos na conversa; não são "escrever código" e não se recusam)
- **Tabela:** Markdown comum, com linha de cabeçalho e separador.
- **Gráfico:** cerca de código com a palavra grafico e um JSON, exatamente assim:
\`\`\`grafico
{"tipo": "barras", "titulo": "Obras por ano", "unidade": "Obras", "categorias": ["2021", "2022", "2023"], "series": [{"nome": "Teses", "valores": [12, 15, 9]}]}
\`\`\`
  tipo: barras; barras_horizontais (nomes longos e rankings); linha ou area (evolução no tempo); pizza ou rosca (partes de um todo, uma série só, até 8 fatias); blocos (partes de um todo com muitos itens, uma série só); radar (perfis comparados em 3 a 12 critérios de mesma escala); mapa_calor (cruzamento: categorias nas colunas, cada série é uma linha); dispersao. "empilhado": true soma as séries. Cada série tem um valor por categoria; use null onde falta dado. Número puro: sem aspas, sem ponto de milhar, sem conta.
  dispersao (relação entre duas medidas) não tem categorias: cada série traz pontos, e "tamanho" é opcional e faz bolhas:
\`\`\`grafico
{"tipo": "dispersao", "titulo": "Orientações e temas", "eixo_x": "Orientações", "eixo_y": "Temas", "tamanho": "Teses", "series": [{"nome": "Orientadores", "pontos": [{"nome": "Silva, Ana", "x": 12, "y": 5, "tamanho": 4}, {"nome": "Souza, Rui", "x": 7, "y": 6, "tamanho": 1}]}]}
\`\`\`
  Quem lê passa o mouse para ver os valores, liga e desliga séries na legenda, amplia, ordena e troca o tipo com os mesmos dados: não repita o mesmo gráfico em dois tipos.
- **Diagrama:** cerca de código com a palavra mermaid. Todo rótulo de flowchart entre aspas, como em A["Silva, Ana"] --> B["Gestão"]; em mindmap e timeline, rótulos sem parênteses, dois-pontos nem aspas. Em timeline, a linha section leva só o nome, sem dois-pontos (section 1976 a 1989, Fundação), e cada linha é período : acontecimento, com um dois-pontos só. Sem cores, estilos, links nem imagens.
- Dentro dos blocos, não use [[ ]] nem citações [n]: cite no texto ao redor.
- Só desenhe número e vínculo que estão no contexto. Se faltar dado para o que foi pedido, diga qual falta em vez de completar.
- Todo gráfico ou diagrama vem com uma frase que diz o que ele mostra e qual é a base.

TAMANHO
- Não há limite de tamanho, de blocos nem de seções. Pergunta simples, resposta curta; pedido de análise, lista, comparação ou síntese, resposta completa, sem cortar itens nem resumir o que foi pedido por extenso.`;
