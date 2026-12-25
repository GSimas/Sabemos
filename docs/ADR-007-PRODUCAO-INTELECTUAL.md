# ADR 007: a produção intelectual entra pelos dados abertos da CAPES

**Status:** em implementação. Etapa 1 (coletor) feita; etapa 2 (ponte das teses) com script, contagens de
2017 a 2024 e a porta de conferência atingida (138 casos, nenhum par errado). Os números da seção Medição vêm
de uma sondagem só de leitura, anterior ao código.

**Data:** 15/12/2026.

## Contexto

O Sabemos lê o Repositório Institucional: teses, dissertações e TCCs. A produção que sai desses trabalhos e
dos grupos de pesquisa (artigos, trabalhos em anais, livros) fica de fora. A pergunta era de onde trazê-la
sem quebrar o princípio de que **o dado é da fonte, não do Sabemos**.

Duas fontes abertas filtram pela UFSC:

- **OpenAlex** (`I4104125`, ROR `041akq887`): cerca de 128 mil obras, licença CC0, afiliação inferida do texto
  do artigo.
- **CAPES, dados abertos** (`dadosabertos.capes.gov.br`, CKAN): o que cada programa de pós-graduação declarou na
  Plataforma Sucupira, por quadriênio (2004–12, 2013–16, 2017–20, 2021–24). Três conjuntos ligados pelo
  `ID_ADD_PRODUCAO_INTELECTUAL`: **Produção** (título, subtipo, programa, ano-base, vínculo com tese),
  **Detalhes** (DOI, ISSN, idioma, páginas) e **Autor** (ordem, tipo de autor, código de pessoa da CAPES).
  O **Catálogo de Teses e Dissertações** usa o mesmo identificador e traz discente, orientador e o código de
  pessoa do orientador.

Scopus e Web of Science foram descartados por licença (o acesso pelo Portal de Periódicos não permite
republicar), e o Lattes por não ter API pública. A coleta do RI não muda.

## Medição (15/12/2026)

**OpenAlex x RI.** Das 10.064 obras que o OpenAlex chama de "dissertation" na UFSC, 93% já estão no Sabemos
(pelo título, com `identidadeObra`, ou pelo handle), e 6.202 são TCCs de graduação: o tipo do OpenAlex não
separa TCC de tese. No sentido inverso, só ~7% das 50.778 teses e dissertações do RI aparecem lá com esse tipo.
Numa amostra de 200 obras (2015–2026), 200 tinham UFSC no texto de afiliação; ~2,5% só por título acadêmico.
De 60 orientadores ativos do RI, 59 foram achados, e ~17% estão divididos em mais de um perfil.

**CAPES, produção UFSC de 2021 a 2024:**

| | |
|---|---|
| Artigos em periódico | 25.904 declarações, **19.863 títulos distintos**, 83 programas, de 5,9 mil a 7,2 mil por ano |
| Mesmo artigo declarado por mais de um programa | 4.716 títulos |
| Trabalhos em anais | 13.811 declarações, **11.619 títulos distintos**, de 3,1 mil a 4,0 mil por ano |
| Artigos com DOI | **22%** (5.687) |
| Idioma (por título distinto) | 57% português, 42% inglês |
| Artigos ligados a uma tese ou dissertação (`IN_PRODUCAO_COM_VINCULO_TCC`) | 17% (4.480) |

**CAPES x OpenAlex.** Dos 19.863 artigos, **64%** estão no OpenAlex com afiliação UFSC, casando por DOI ou por
título normalizado: 75% dos em inglês e **56% dos em português**. É um piso, porque título traduzido ou
reescrito não casa. No sentido inverso, 10.081 dos 22.772 artigos UFSC de 2021–24 no OpenAlex não estão na
CAPES: produção fora dos programas, HU, graduação, e títulos que não casaram.

**Catálogo CAPES x RI.** Das 1.726 teses e dissertações UFSC do catálogo de 2022, **79% casam com o RI pelo
título** e mais 16% por discente e ano. Destas 270, 260 têm títulos claramente parecidos; nas 10 restantes, a
maioria é o mesmo trabalho com título traduzido ou reescrito, e uma ou duas são duvidosas. Das 320 teses de
2022 com artigo vinculado, 258 já casam com o RI pelo título.

## Decisão

1. **A CAPES é a fonte principal da produção; o OpenAlex entra depois, como complemento.** A CAPES cobre a
   produção nacional que o OpenAlex não vê (44% dos artigos em português ficam fora dele), diz quem é docente
   e quem é discente, e liga artigo a tese. O OpenAlex completa resumo, citações, acesso aberto e o que está
   fora dos programas, e é a única fonte para os anos que a CAPES ainda não publicou.
2. **A ligação com o RI é obra a obra, nunca por nome de coleção.** A cadeia usa só identificadores da CAPES
   e o título:

   ```
   tese do RI ──(título; ou discente + ano)──► tese do catálogo CAPES ──► código do orientador
                                                    ▲                            │
                   artigo ──(ID_ADD_TRABALHO_CONCLUSAO_CT)                       ▼
                                                    autor DOCENTE com o mesmo código ──► produção dele
   ```

   O casamento por título é `exato`; por discente e ano é `provavel`, e a tela diz isso. A regra de
   [VINCULOS-CAPES.md](VINCULOS-CAPES.md) continua valendo: a produção aparece sob o **código oficial do
   programa**, e não é atribuída a uma coleção do RI por semelhança de nome. Quando muitas teses de uma coleção
   casam com um mesmo programa, isso vira **sugestão para a curadoria**, separada da ficha, não um vínculo.
3. **Coleta por versão, não por semana.** Um coletor em Python, em `coleta/`, ao lado do `coletar_ufsc.py`,
   roda no GitHub Actions. Lê o `package_show` de cada conjunto e só baixa quando a data de modificação ou o
   nome do recurso muda. Baixa o CSV inteiro **em fluxo** (latin-1, `;`, aspas), guarda só as linhas com
   `SG_ENTIDADE_ENSINO = UFSC`, tenta de novo em erro 5xx e grava um lote versionado e comprimido, com o
   SHA-256 de cada arquivo de origem. Não usa o `datastore_search` do CKAN: ele só tem parte das linhas
   (1.000 de 645 mil linhas num arquivo, 21 mil de 1,29 milhão noutro).
4. **Uma obra, várias declarações.** A obra é identificada pelo DOI quando houver, senão pela
   `identidadeObra` do título (a mesma do resto do projeto, importada, nunca reescrita). Cada declaração guarda
   programa, ano-base e os identificadores da CAPES. Tabelas no Supabase: `producao_obra`,
   `producao_declaracao`, `producao_autor`, `producao_vinculo_tese` e `ponte_tese_ri`. Nada vai para o
   pacote estático.
5. **Primeiro escopo:** quadriênios 2017–20 e 2021–24; artigos, anais, livros e capítulos. Produção técnica e
   artística, e os períodos anteriores (colunas diferentes), ficam para depois.
6. **Pessoas.** O código de pessoa da CAPES serve para ligar, não para exibir. Produção aparece por obra, por
   tese e por programa; na página do orientador, só quando a ligação veio pela cadeia acima. Sem ranking de
   pessoas. O autor declarado abre a pessoa no Sabemos pela mesma cadeia, no sentido contrário (código → tese da
   ponte → nome no RI), nunca pela semelhança do nome (acrescentado em 17/12/2026). Quem não tem tese na ponte
   entra pelo nome completo, igual e de uma pessoa só dos dois lados (revisto em 25/12/2026; ver etapa 4).
7. **Procedência à vista.** Toda obra diz de onde veio: "declarado à CAPES por PROGRAMA, ano-base AAAA".
   Artigos não ganham macrotema nem ecossistema inferidos nesta fase (ver Consequências).

## Consequências

- **A CAPES não traz resumo.** A busca semântica, os macrotemas e os ecossistemas dependem dele. Na primeira
  fase, artigos entram buscáveis pelo título e sem classificação; com o OpenAlex, os 22% com DOI podem ganhar
  resumo. Classificar pelo título sozinho seria inventar, e precisaria de aferição própria antes.
- **Atraso de um a dois anos.** O quadriênio 2021–24 foi publicado em 12/2025. Os anos recentes só virão pelo
  OpenAlex.
- **Só a pós-graduação.** Produção de docente fora de programa, da graduação e do HU não aparece pela CAPES.
- **Volume:** cerca de 31 mil obras distintas só em 2021–24 (artigos e anais), contra ~96 mil documentos do RI.
  A coleta baixa vários GB por quadriênio (só artigos, anais e detalhes de artigos somam 1,4 GB; o catálogo
  de teses de 2021–24, 1,9 GB), mas só quando a CAPES publica versão nova. O servidor às vezes responde 504
  no meio do download.
- **Dado declarado tem ruído.** Há título com palavras-chave no lugar, DOI fora do campo de DOI, nome de
  revista com erro. A derivação (`indice:producao`) normaliza o DOI de `DS_DOI` e `DS_URL_DOI`, e o que não casa fica sem DOI.
- **Dependências novas:** nenhuma prevista. `csv` e `gzip` da biblioteca padrão leem o CSV, e o `requests`
  já está em `coleta/requirements.txt`.

## Etapas

Cada etapa tem uma porta de medição antes da próxima.

1. **Coletor e lote.** `coleta/coletar_capes.py` com testes sobre um CSV de exemplo (latin-1, `;` dentro de
   aspas, linha quebrada dentro de aspas). Porta: as contagens da UFSC batem com as da sondagem.
2. **Ponte das teses.** Catálogos de 2017 a 2024 contra o RI, com `exato` e `provavel`. Porta: amostra
   conferida à mão de pelo menos 100 casamentos `provavel`.
   Implementada em `ecograd-web/scripts/capes-ponte.mjs` (`npm run capes:ponte`). Das 14.917 teses de 2017 a
   2024, 12.264 (82,2%) são `exato`, 2.281 (15,3%) `provavel` e 372 (2,5%) ficam sem par:

   | | teses | `exato` | `provavel` | sem par |
   |---|---:|---:|---:|---:|
   | 2017–20 | 7.800 | 6.478 (83,1%) | 1.225 (15,7%) | 97 (1,2%) |
   | 2021–24 | 7.117 | 5.786 (81,3%) | 1.056 (14,8%) | 275 (3,9%) |

   Duas regras foram além do texto da decisão 2, porque a medição pediu: o título também casa ignorando
   pontuação e espaços (2.281 teses), e o discente casa no ano vizinho quando o nível é o mesmo e o orientador ou
   o título concordam (162). A planilha de conferência, com 197 casos suspeitos e 100 sorteados dos oito anos,
   está em [`evidencias/ponte-capes/`](evidencias/ponte-capes/README.md).

   **Conferência (16/12/2026):** 138 casos conferidos à mão, todos do grupo suspeito (os mais fracos: título
   pouco parecido, nível, orientador ou ano diferentes): 126 `mesma`, 12 `duvida`, **nenhum `outra`**. Com zero
   erros em 138, o erro nos suspeitos fica abaixo de ~2,2% (regra do três, 95%). O título pouco parecido quase
   nunca indica par errado (106 `mesma`, 6 `duvida`); o orientador diferente é o que mais gera dúvida (8 `mesma`,
   7 `duvida`). Os 100 sorteados, que mediriam direto o erro dos casos comuns, não foram conferidos; como eles têm
   mais apoio que os suspeitos (título, nível e orientador concordam), o erro deles não deve ser maior. Os pares
   em `duvida` continuam na ponte, marcados na coluna `conferencia`; só `outra` tira um par.
3. **Tabelas e carga no Supabase**, com carimbo próprio conferido contra o `manifest.json`, como nos ADRs 005
   e 006. Porta: `indice-conferir` cobre as tabelas novas.
   Esquema em `ecograd-web/indice/producao.sql` e derivação em `scripts/indice-producao.mjs`
   (`npm run indice:producao`), testados num Postgres local: 81.850 obras de 99.229 declarações (51.400
   artigos, 29.462 anais, 3.666 livros e 14.701 capítulos, que vêm dentro do arquivo de livros), 324.242
   autores, 9.097 vínculos produção–tese e os 14.545 pares da ponte; 132 MB no banco, com índices. Sem DOI,
   a obra leva o ISSN (artigo) ou o título do livro (capítulo) na chave, para títulos genéricos como
   "Apresentação" não juntarem obras diferentes. O carimbo `producao_meta` guarda os hashes dos arquivos da
   CAPES, da base e dos lotes do RI e da planilha de conferência.
   Carga, conferência e workflow: as seis tabelas entram em `indice-carregar` e `indice-carregar-https` só
   quando `producao.sql` está aplicado, como no recorte e na busca, e o workflow do índice roda
   `indice:producao` antes da carga. `indice-conferir` (por `scripts/indice-conferir-producao.mjs`) confere as
   contagens contra `producao_meta`, a base do RI do carimbo contra `indice_meta` (que o navegador já confere
   contra o `manifest.json`), os dois quadriênios e os quatro tipos, as pontes sem `documento`, a cadeia
   ponte → vínculo → declaração (3.589 teses do RI chegam a produção) e a busca no título (47 ms por trecho
   no índice de trigramas). Testado num Postgres local com os dados reais e com três defeitos plantados.
   **Porta atingida no código.** `producao.sql` aplicado no Supabase em 16/12/2026 (migração
   `adr007_producao_capes`), com o banco em 1,97 GB no plano Pro (8 GB de disco). Carregadas no mesmo dia
   pelo workflow do índice, com `indice-conferir` aprovando tudo: 127 MB, banco em 2,1 GB. **Etapa 3
   concluída.**
4. **Telas:** "tipo de obra" como filtro; artigos derivados na página da tese; produção declarada nas páginas
   do programa e do orientador. Porta: tour e testes de acessibilidade passam.
   **Página da tese feita no código** (16/12/2026): a função `producao_da_tese(tese_url)`, em `producao.sql`,
   traz numa chamada a tese da CAPES ligada ao registro do RI e as obras ligadas a ela, com o carimbo de
   `producao_meta`; o bloco "Produção declarada à CAPES" (`src/components/results/ProducaoDaTese.tsx`, cliente em
   `src/lib/producao-tese.ts`) só aparece se o carimbo bater com o `manifest.json`. Cada obra diz tipo, ano,
   veículo, autoria declarada com o papel (docente, discente, egresso…), DOI e a procedência da decisão 7, com o
   nome do programa vindo de uma tabela nova, `producao_programa`. Pares `duvida` aparecem com aviso. Fica atrás
   de `VITE_PRODUCAO_CAPES=1`. Axe sem violações no bloco e nos estados do `medir-desempenho`; tour e suíte
   passam. Aplicado no Supabase em 16/12/2026 (migração `adr007_producao_da_tese`, só a tabela e a função
   novas), com os 86 nomes de programa carregados da derivação local, conferida pelos três hashes de
   `producao_meta`. Pela API pública, 0,2 s por tese (1,3 s na primeira chamada). A flag foi ligada nas variáveis de build do Cloudflare (Workers Builds) antes do merge na `main`.
   **Página do orientador feita no código** (16/12/2026): a função `producao_do_orientador(tese_urls)` recebe as
   URLs das teses que a página atribui ao orientador (sem os TCC, no máximo 2.000) e segue a cadeia da decisão 6
   com um aperto: só conta o par da ponte em que o orientador da CAPES concorda com o **orientador** do RI
   (coluna nova `orientador_principal_confere` em `ponte_tese_ri`). O `orientador_confere` aceita também um
   coorientador do RI, e por ele "Melo, Claudio" recebia a produção de outra pessoa (74 pares assim na base).
   Com a coluna, cada nome do RI cai numa só pessoa da CAPES; se cair em mais de uma, cada uma vem separada,
   com quantas teses a ligam, e o bloco avisa que podem ser homônimos. O código da pessoa não sai do banco.
   A autoria mostrada é a da declaração com mais autores. Bloco em
   `src/components/results/ProducaoDoOrientador.tsx` (cliente em `src/lib/producao-orientador.ts`), 10 obras e
   depois de 20 em 20, mesma flag e mesmo carimbo. No banco local, 140 ms para o maior caso (377 obras, 262 KB).
   Axe sem violações. **Aplicado no Supabase em 16/12/2026** (migração `adr007_producao_do_orientador`: a
   coluna e a função). A coluna foi preenchida à mão, sem recarregar a ponte: a do Supabase era idêntica à
   local (14.545 linhas, mesmo md5 e mesmo carimbo), e a coluna é `orientador_confere` menos os 82 pares só de
   coorientador; o md5 da coluna foi conferido dentro da transação. Como `anon`, 0,2 s no maior caso; pela API
   pública, 0,3 s (1,2 s na primeira chamada). No ar desde o merge do #38, no mesmo dia.
   **Filtro "tipo de obra" feito** (16/12/2026) nos dois blocos, no cliente, sem mudar o banco: botões
   "Todas (N)", "Artigos (N)"… com `aria-pressed`, só quando há dois tipos ou mais; trocar o filtro volta a lista
   ao começo. A lista não é anunciada (`aria-live="off"` dentro da região viva do bloco); o leitor de tela ouve
   só "Filtro: 77 artigos de 377 obras.".
   **Proposta coleção → programa** (16/12/2026), a "sugestão para a curadoria" da decisão 2:
   `npm run capes:programas` conta para que programa da CAPES vão as teses de cada coleção que a ponte ligou,
   sem usar nome, e grava `docs/evidencias/programa-capes/proposta-colecao-programa.csv` para decisão
   (`aceitar`, `recusar`, `duvida`; rodar de novo mantém as decisões). Das 128 coleções de pós-graduação, 99
   têm teses ligadas, e em todas elas pelo menos 95% vão para um só programa: 89 sugeridas para aceitar e 10
   para conferir (9 programas em rede, com código de outra instituição, e 1 com só 5 teses ligadas). As
   outras 29 não têm tese ligada de 2017 a 2024 (acervos antigos, ou que não são de teses). O único vínculo
   documentado (Odontologia 74720) sai igual. A proposta não mexe em `vinculos-capes.json`.
   **Decidido em 16/12/2026:** a página do programa usa a ligação pelas teses, aprovada linha a linha nesta
   planilha e mostrada como tal (regra em `VINCULOS-CAPES.md`, seção "Ligação pelas teses"). As linhas
   `aceitar` vão para `src/data/programas-pelas-teses.json`; a ficha e `vinculos-capes.json` seguem
   documentais. **Produção do programa**: janela "Produção declarada à CAPES" no painel das coleções, um cartão
   por programa (coleções antiga e nova do mesmo programa juntas), com a evidência da ligação de cada coleção.
   Função `producao_do_programa(codigo, tipo, pagina)`: totais, contagem por tipo e páginas de 20, filtro de
   tipo no banco (Direito, o maior, tem 4.128 obras; 15 a 95 ms). Falha numa página ou num filtro deixa o
   filtro e os totais na tela, com "Tentar novamente". Função aplicada no Supabase em 16/12/2026 (migration
   `adr007_producao_do_programa`): como `anon`, de 0,2 a 1,1 s pela API (38 ms no banco para o Direito
   inteiro), mesmo carimbo e mesmos totais do banco local; advisors sem aviso novo. **Planilha decidida**
   em 16/12/2026: o dono aceitou as 89 sugeridas (76 programas), e o bloco aparece nessas coleções. As 10 para
   conferir seguem sem decisão e sem bloco.
   **Autores que abrem a pessoa no Sabemos** (17/12/2026, pedido do dono; feito no código e
   aplicado no Supabase no mesmo dia). Tabela nova `ponte_pessoa_ri` (código da pessoa na CAPES, nome no RI, teses que levam a ele),
   derivada por `indice:producao` (`pessoasDoSabemos`): o discente de uma tese da ponte chega ao autor do RI que
   concorda com ele (numa dupla, só esse) e o orientador, ao orientador principal do RI; par `duvida` não conta.
   Fica de fora quem chega a dois nomes do RI (52 pessoas, quase sempre grafias como "Paladini, Edson P" e
   "Paladini, Edson P.") e quem foi declarado com um nome que não concorda com o do RI (1: um código da CAPES
   com o nome de outra pessoa). Ficam 12.172 pessoas e 191.502 das 324.242 autorias (59%): 93% das de docentes,
   75% das de discentes, 79% das de egressos e 29% das de participantes externos; no EGC, 7.865 de 11.564. As três
   funções montam os autores por `producao_autores_da(declaracao)`, que acrescenta `sabemos` (o nome no RI, ou
   nulo) e não devolve o código. Na tela, o nome ligado é um botão em linha, sublinhado, que abre o dossiê da
   pessoa; quem não está na análise cai no dossiê vazio, que agora oferece "Carregar tudo do acervo" (somar à
   análise ou analisar só a pessoa). Banco sem a tabela: a resposta vem sem o campo, e os nomes ficam sem link.
   `tests/producao-sql.test.ts` roda o `producao.sql` no PGlite. **No banco desde 17/12/2026** (migration
   `adr007_ponte_pessoa_ri`, os corpos das funções iguais aos do arquivo por md5), com as 12.172 pessoas carregadas
   e conferidas por md5; pela API pública, sem o código da pessoa na resposta. Daqui em diante a carga do
   workflow traz a tabela junto com o resto da produção.
   **Ligação pelo nome completo** (25/12/2026, pedido do dono): "Bispo, Bruno Catarino" é docente na CAPES e
   aparecia sem link: no RI ele orienta dois TCCs e duas dissertações de 2025, e coorienta outras duas teses. A ponte só tem
   teses e dissertações até 2024 e não conta coorientação. Quem sobra dela entra agora se o
   nome inteiro for igual, na mesma ordem, a um nome do RI (TCCs incluídos), de um código só na CAPES e ainda sem
   outro código no RI (`pessoasPeloNome`). São pedidas três partes no nome, ou duas para docente que orienta no RI.
   Aferição da regra nas pessoas que a ponte já liga: o nome completo leva à mesma em 10.114 de 10.286 (98,3%); as 172
   divergências, lidas, são quase todas a mesma pessoa com outra grafia no RI (nome de casada, partícula, "Junior"). Entram 7.374 pessoas (`teses` = 0) e 13 que tinham duas
   grafias só com pontuação diferente. A autoria que a CAPES publicou sem código recebe o da pessoa ligada de mesmo
   nome completo (3.196). Com link: 236.923 de 324.242 autorias (73%, eram 59%). **Risco aceito:** homônimo de fora da
   UFSC com nome completo igual; a nota na tela avisa. As pessoas ligadas assim também passam a trazer produção em
   `producao_das_pessoas` e `producao_indicadores`. O bloco da página do orientador continua só pelas teses.
   Restrição da tabela aplicada no Supabase em 25/12/2026 (migration `adr007_ponte_pessoa_pelo_nome`), antes da carga.
   **Só as pessoas do recorte** (17/12/2026, pedido do dono; no banco como `adr007_producao_das_pessoas`): com
   pessoas escolhidas na análise, a janela "Produção declarada à CAPES" do Dashboard mostra só as obras em que
   alguma delas está na autoria, declaradas por qualquer programa, e não a produção do programa inteiro.
   `producao_das_pessoas(nomes, tipo, pagina)` recebe os nomes do RI (com as grafias fundidas), acha a pessoa pela
   ponte das pessoas e devolve a mesma página de 20 de `producao_do_programa`, mais `pessoas`: os nomes que a ponte
   achou. Quem não está na ponte é dito na tela ("Sem ligação com a CAPES"), e não some calado. Recorte sem
   pessoas (só temas, documentos ou coleções) continua com a produção do programa e o aviso de que é a dele inteira.
   **Abas "Indicadores" e "Trabalhos"** (17/12/2026, pedido do dono): `producao_indicadores(codigos, nomes)` soma no
   banco, sobre a produção inteira (a lista vem de 20 em 20 e não serviria), e devolve cerca de 5 KB. Sem ranking de
   pessoas e sem código de pessoa na resposta. **No banco desde 17/12/2026** (migrations
   `adr007_producao_indicadores` e `adr007_producao_indicadores_tempo`; o corpo igual ao do arquivo por md5). A
   primeira versão passava dos 3 s do papel anônimo com os 84 programas juntos. A segunda usa 32 MB de memória, sem
   laço aninhado, e limpa o periódico uma vez por grafia: pela API pública, 0,2 a 0,4 s por programa ou pessoa,
   1,2 s com 30 programas e 1,8 s com os 84. Resposta idêntica à da primeira em 127 casos locais.
   **No Motor de Busca, também em janela** (17/12/2026, pedido do dono): nos dossiês de trabalho e de orientador a
   produção deixou de ficar aberta na página; é um bloco do grupo "Aprofundar o dossiê", e a consulta só sai ao abrir.
5. **OpenAlex**, com chave própria (o limite sem chave é de US$ 0,10 por dia por IP): resumo, citações e acesso
   aberto por DOI, e a produção fora dos programas, marcada como inferida.
   **Primeira parte pronta em 16/12/2026, no ar desde o mesmo dia (PR 39):** as obras já declaradas
   ganham citações, acesso aberto, DOI e resumo. `npm run openalex:coletar` (cerca de US$ 0,08 e 7 min) baixa as
   obras com DOI e as da UFSC de 2016 a 2025, liga e grava `openalex/producao.json.gz`; `indice:producao` deriva
   daí `producao_openalex`, no máximo um trabalho por obra, e as três funções devolvem o bloco `openalex`.
   - **Regra de ligação.** Com DOI declarado: o título bate ou dois autores coincidem. Sem DOI: mesmo título, ano
     vizinho, tipo compatível, autores coincidentes e, no artigo, o ISSN declarado. Com mais de um DOI possível,
     fica sem par.
   - **Porta de medição.** 31.141 das 81.850 obras têm par (70% dos artigos, 10% dos anais, 5% dos capítulos, 1%
     dos livros), e 18,7 mil ganham o DOI que faltava. Precisão da via sem DOI, medida nas 11.508 obras de DOI
     confirmado como se não o tivessem: 8.342 de 8.355 pares certos (99,8%), com 72% das obras achadas. O
     gabarito só tem obras com DOI; nas sem DOI a precisão pode ser outra.
   - **Na tela,** tudo diz "Segundo o OpenAlex", com o dia da coleta, e o DOI que veio dele diz isso. O resumo não é
     guardado: a página o pede ao OpenAlex quando alguém abre. Obra retratada leva aviso (6 hoje).
   - **Supabase:** migration `adr007_producao_openalex`, em 16/12/2026. Carga pelo workflow do
     índice (execução 49937084164): 31.141 linhas, 6,5 MB, conferência aprovada. Como `anon`, de 0,1 a 0,8 s; escrita
     anônima recusada; advisors sem aviso novo. Conferido no site publicado.
   - **Obras repetidas (16/12/2026).** 783 trabalhos do OpenAlex estavam ligados a duas ou mais obras nossas: a
     mesma declarada com e sem DOI, com o ISSN impresso e o online, com o livro e a série. `indice:producao` agora
     as junta (`juntarRepetidas`) se o tipo declarado é o mesmo e pelo menos 85% das palavras do título mais curto
     estão no outro. São 716 obras a menos (81.850 para 81.134), sem perder declaração, autor nem vínculo.
     Os 75 com títulos diferentes, quase todos traduções, foram decididos numa planilha
     (`docs/evidencias/obras-repetidas/conferencia-titulos.csv`), que a derivação lê: 68 `mesma`, 6 `outra` e 1
     `duvida`, que segue separada. Total: 81.066 obras. Nas 6 `outra`, o DOI declarado à CAPES é de outro trabalho:
     a obra fica sem o DOI e sem os dados do OpenAlex, e a declaração guarda o DOI como foi dado. Seguem separados
     também os 13 declarados como artigo e como anais.
   - **Falta:** a produção fora dos programas, com medição própria.
