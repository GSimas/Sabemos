# ADR 008: iniciação científica e eventos entram num catálogo à parte

**Status:** implementado.

**Data:** 25/12/2026.

## Contexto

O Repositório Institucional guarda, além de teses, dissertações e TCCs, dois conjuntos com autor e resumo: os
trabalhos do Programa de Iniciação Científica e Tecnológica e os anais de eventos. O pedido foi trazê-los **sem
distorcer os indicadores**: um vídeo de sete minutos do Seminário de Iniciação Científica não é um TCC, e orientar um
bolsista não é formar um mestre.

## Decisão

Um terceiro catálogo, `extra`, ao lado de `ppg` e `tcc`, com dois tipos: **Iniciação Científica** e **Trabalho em
Evento**.

- **Dados:** `coleta/coletar_extras.py` grava lotes em `coletas/extra/`, fora das duas bases. O `sync-data.mjs` os lê à
  parte (`aplicarExtras`) e gera arquivos por coleção e um catálogo de busca próprio (`busca-extra-<sha>.json.gz`).
- **Coleções:** a iniciação científica tem uma por departamento ou área, somando as edições; cada série de evento é uma.
  Todo nome começa por `Iniciação Científica: ` ou `Evento: `. É esse prefixo que distingue a coleção na seleção.
- **Números do acervo:** panorama, orientações e catálogo de busca principal continuam só com teses, dissertações e TCCs, e
  também tudo o que o índice no Supabase conta. O panorama diz quantos registros ficaram de fora.
- **Análise:** os tipos novos só entram quando a pessoa os escolhe. Na busca aparecem em linhas próprias, depois das
  outras. Se a análise mistura os dois, o Dashboard avisa, e a produção por ano separa os tipos. A genealogia e a lista
  de orientados não contam a iniciação científica.
- **UFSCão e servidor MCP:** o índice guarda os tipos novos em tabelas próprias (`trabalho_extra` e
  `trabalho_extra_pessoa`, em `ecograd-web/indice/extras.sql`), e não em `registro`. Toda pergunta de tema busca também
  neles (`panorama_extras`), e o resultado vai ao modelo num bloco separado, com total próprio e a regra de nunca somar.
  Perguntas de contagem usam duas views do schema `consulta`. No MCP há uma ferramenta própria,
  `iniciacao_cientifica_e_eventos`.
- **Carga:** `npm run indice:carregar` executa o `extras.sql` e enche as tabelas na mesma transação. Aplicar o arquivo
  sem os dados deixaria uma view vazia no dicionário, e o UFSCão responderia "zero".

## Alternativas descartadas

- **Acrescentar `extra` à coluna `catalogo` de `registro`.** Cada função, view, perfil e métrica do índice precisaria de
  um filtro, e esquecer um deles mudaria um número sem erro nenhum.
- **Juntar à base de TCCs com outro nível.** Bastaria um arquivo, mas todo total do site mudaria, e cada indicador
  precisaria lembrar de filtrar.
- **Terceira lista na seleção.** Mudaria o formato das sessões salvas e cerca de 29 arquivos. As coleções novas dividem
  a lista `cursosTcc` com os TCCs, e a função `ehColecaoExtra` diz qual é qual.

## O que entrou

| | Registros | Coleções | Período |
|---|---|---|---|
| Iniciação científica | 7.208 | 90 | 2017–2026, quase tudo de 2020 em diante |
| Eventos | 8.240 | 14 | 2000–2026 |

O maior evento é o Colóquio Internacional de Gestão Universitária (4.492), seguido do ENSUS (1.826).
Ficaram fora 362 depósitos em dobro, os volumes inteiros de anais, os itens sem autor e os eventos com poucos itens.

## Limites

- **O arquivo da iniciação científica é vídeo**, não PDF: só 44 trabalhos têm PDF. A leitura é o resumo e o link.
- **No índice, a busca dos tipos novos é só por termos.** Não há vetor deles, então a busca por significado não os
  alcança, e a leitura aprofundada do UFSCão continua só com teses, dissertações e TCCs.
- **Nomes não são unificados** com os da base: a mesma pessoa aparece em duas linhas, uma por catálogo.
- **A coleta não é semanal.** O Seminário é anual: rodar `python coleta/coletar_extras.py ic` (e `eventos`) quando houver
  edição nova. Cada passada leva cerca de um minuto e meio e só grava o que falta.
- Palavras-chave de eventos existem em cerca de metade dos registros, e parte dos anais está em espanhol ou inglês.
