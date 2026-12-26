# Aprendizados

Registro do que fomos descobrindo ao construir e manter o Sabemos (coleta Python do Repositório Institucional da UFSC, app web em `ecograd-web/`, funções Netlify, índice no Supabase e servidor MCP em `sabemos-mcp/`): erros, falhas e pontos de atenção. Entradas curtas, datadas pela data do commit: o que aconteceu, a causa e como resolvemos (ou o que ficou em aberto). As mais antigas ficam no começo. Escrito de forma retroativa a partir do `git log` e de `docs/`; a fase Streamlit (março a maio de 2026) quase não tem corpo de commit e por isso aparece pouco.

## 2026-04-23 · Backend Python (Streamlit)

- **O modo "Artefatos (Ontologia IA)" do Radar de Foresight dava Betweenness 0 para tudo, exceto com Bootstrap.** `calcular_sna_global` não punha teorias, ferramentas e métodos da `ontologia_ia` no grafo global; só o Bootstrap montava o próprio grafo. Resolvido inserindo os artefatos como nós pelo mesmo helper `_extrair_termos_foresight`. Lição: modo novo de extração precisa entrar em todos os grafos que o consomem, não só no que foi testado.

## 2026-08-30 · Migração para React + Vite e Netlify

- **`netlify dev` subia sem nenhuma função (404) e sem o `.env`.** A CLI resolve `base`, funções e `.env` a partir da raiz do git, e o `netlify.toml` estava em `ecograd-web/`. Movido para a raiz com `base = "ecograd-web"`, `[functions] directory` e o comando de dev com `npm --prefix ecograd-web`. Ponto de atenção: arquivo na raiz de `netlify/functions/` vira endpoint publicável, mesmo com prefixo `_`; código compartilhado vai em `netlify/functions/lib/`.
- **O hot-reload morria em silêncio sob `netlify dev`.** A página vem do proxy (8888) e o socket do Vite fica na porta real. Resolvido com `server.hmr.clientPort`, alimentado pelo `PORT` do `netlify.toml`.
- **Clique em barra do ECharts se perdia com `tooltip.trigger: 'axis'`.** O hit-test da série não dispara nesse modo. O clique é resolvido via zrender + `convertFromPixel` (hoje `useCliqueEmBarra`), e a entidade é identificada pelo índice, nunca pelo rótulo, que é truncado.
- **O rich-club chegou a 273800%.** A varredura ordenava as arestas pelo maior grau das pontas; o NetworkX ordena pelo menor. O harness de paridade não pegou porque o grafo estrutural tem rich-club 0. Resolvido, e o harness ganhou uma rede densa de coocorrência. Lição: caso de paridade precisa exercitar o regime em que a métrica não é trivial.
- **O build da Netlify falhava no checkout: "No url found for submodule path '.claude/worktrees/...'".** Um worktree local do Claude Code tinha sido commitado como gitlink (modo 160000) em 88b5150. Resolvido tirando do índice; `.claude/` já estava no `.gitignore`. Lição: conferir o que vai no commit quando se trabalha a partir de worktree.

## 2026-09-12 · Primeira publicação, Neo4j e blocos de homologação

- **O primeiro deploy, com ZIPs avulsos e `--no-build`, publicou as funções sem os metadados de streaming: 502 em todas.** O smoke pegou, a produção voltou ao deploy anterior, e o build integrado da Netlify preservou `invocationMode=stream`, `runtimeAPIVersion=2` e `nodejs24.x`. Regra: publicar só pelo build integrado e conferir os metadados das funções antes de promover (docs/PUBLICACAO.md).
- **O Neo4j de produção responde 502 na descoberta de servidores, com causa não determinada.** Como o app não usa mais o banco, `neo4j-query` passou a responder 410 sem ler credencial nem conectar. A rota fica, porque sem ela o caminho antigo cairia no HTML do fallback SPA (docs/ARMAZENAMENTO-E-VERSIONAMENTO.md). Em aberto: a causa da indisponibilidade.
- **O projeto fixava Node 20, já em fim de vida.** Agora fixa Node 24 em `netlify.toml`, `.nvmrc` e `engines`. No destino, conferir se `AWS_LAMBDA_JS_RUNTIME` não sobrescreve a escolha: o TOML não prova o runtime efetivo (docs/REVISAO-FINAL-BLOCO17.md).
- **Retomar uma extração de IA podia mandar resumo arbitrário ao modelo ou apagar revisão.** Três falhas achadas na revisão do PR #5: identidade duplicada usava o primeiro documento, lote de outra versão caía na criação de lote novo, e revisão alterada durante a indexação assíncrona era sobrescrita. A retomada agora exige identidade única e revalida análise, versão e lote depois de cada passo assíncrono (docs/REVISAO-PR5.md).
- **Frontend e funções de IA precisam ir juntos para produção.** O contrato de extração exige trecho literal e hash SHA-256 do resumo; o frontend novo recusa resposta sem evidências vinda de uma função antiga (docs/IA-RASTREAVEL.md).
- **O carregamento por coleção não volta em silêncio à base inteira de 64,9 MB.** Hash errado, arquivo truncado ou versão nova impedem aplicar a seleção. Os `colecao-<sha>.json.gz` são gerados pelo `sync:data` e não vão para o git; não rodar `sync-data` contra um diretório servido em produção. Arquivos de nome fixo com cache imutável de um ano misturavam versões: só o que tem hash no nome é imutável (docs/ENTREGA-POR-COLECAO.md, docs/REVISAO-FINAL-BLOCO17.md).
- **Nome parecido não liga coleção a programa CAPES.** Coleção do repositório e código CAPES são sistemas diferentes; só vínculo documentado em `src/data/vinculos-capes.json` transfere nota (1 de 129 entradas verificadas). Odontologia tem quatro acervos com o mesmo nome-base, e o sem sufixo é outra coleção (docs/VINCULOS-CAPES.md).
- **O deploy foi feito do workspace local, sem commit.** Um build automático pelo Git depois poderia substituir a release por código antigo. Ficou registrado: versionar antes de publicar de novo, e nunca `git add .`, porque havia `node_modules` rastreado e `.DS_Store` solto (docs/PUBLICACAO.md, docs/REVISAO-PUBLICACAO.md).

## 2026-09-14 · Dev local no Windows e limpeza do repositório

- **`npm run netlify:dev` não subia no Windows, por quatro causas encadeadas.** O shim do npm é `netlify.cmd` (ENOENT sem `shell: true`); o prefixo POSIX `PORT=5176 npm ...` é lido pelo `cmd.exe` como nome de executável; o `sync:data` (~11 s) rodava dentro da janela em que a CLI espera a porta do Vite; e o `PORT` 8888 que a CLI injeta fazia o Vite subir em cima do proxy. Além disso o Node resolve `localhost` para `::1` e o navegador para 127.0.0.1, e o socket de HMR não conectava. Resolvido com `scripts/netlify-dev.mjs`, `scripts/dev-vite.mjs` e `server.host` fixado em IPv4.
- **O repositório rastreava 5.189 arquivos, 4.860 deles de um `node_modules` da raiz.** Foram commitados antes da regra do `.gitignore`; saíram do índice junto com `.pyc`, `.DS_Store`, `temp_gen.html` e a interface Streamlit. Ponto de atenção: `backend.py` continua sendo a referência do `npm run verify:parity` e importa `streamlit`, `pyvis` e `plotly` no topo, por isso eles seguem no `requirements.txt`.
- **Um script com bytes NUL literais virou "binário" para o git e o GitHub.** O separador de chave passou a ser o escape `\u0000` no texto. O separador não pode ser espaço: ("Ana Maria", "Silva") colidiria com ("Ana", "Maria Silva").

## 2026-09-15 · Busca, recorte por item e chat sobre o catálogo

- **O modo de movimento reduzido fazia a tela piscar ao sair dele.** Trocar `animation-name` re-disparava a animação do diálogo aberto. O modo passou a zerar a duração das animações em vez de removê-las.
- **A busca mostrava 536 registros e a análise abria com 196.** O teto de 8 coleções por item estava certo e não era dito em lugar nenhum. Agora item espalhado pergunta: só as maiores (com aviso de que os números ficam menores) ou todas.
- **Citação do modelo não casava com o título do acervo.** Pontuação espaçada ("recifes brasileiros : diversidade") e título citado sem subtítulo. A chave colapsa espaços e cola pontuação; prefixo vale com no mínimo 25 caracteres, e prefixo que serve a dois trabalhos fica como link, porque abrir o dossiê errado é pior que não abrir.
- **Cada mensagem ao Consultor IA mandava 75 a 80 mil tokens, pagos pelo usuário.** O dossiê ia inteiro. Agora vão até 120 trabalhos escolhidos pela pergunta e uma amostra espaçada, com os dois números declarados no prompt para o modelo não confundir recorte com base.
- **Palavra-chave e macrotema não se unificam.** Há 183 rótulos idênticos nos dois, com conjuntos de trabalhos diferentes. E cada registro tem um só macrotema, então dois macrotemas nunca coocorrem num trabalho; no radial a ligação é por pessoas em comum.

## 2026-09-15 a 2026-09-16 · Aferição do chat (ADR 001 a 003)

- **Contagem não pode sair do modelo nem de busca por similaridade.** Similaridade devolve os k mais parecidos, nunca um total. Contagem, série e ranking saem de ferramentas determinísticas, e o modelo só escreve sobre dados já apurados (D2 e D7 do docs/ADR-001-CHAT-SEMANTICO.md).
- **Gabarito e ferramentas contavam títulos repetidos com regras diferentes: 6.478 contra 6.740.** Um lado usava igualdade exata de texto, o outro a identidade normalizada. Alinhado na normalizada, e as regras passaram a ser importadas de `afericao-padroes.mjs`, não reescritas. Os gabaritos também não ficam escritos: o acervo cresce toda semana, então são calculados por script com o SHA-256 de cada base. Lição: regra duplicada faz app, índice e aferição divergirem em silêncio.
- **A degradação para o catálogo respondia com busca léxica disfarçada.** `EQUIVALENTE_NO_CATALOGO` mapeava toda ferramenta para alguma do catálogo: "trabalhos de 2026" buscava a string "2026", e "EGC ano a ano" achava um acrônimo de cromatografia. Agora o catálogo declara o que não sabe e oferece carregar a coleção. Lição: um caminho de degradação que mente é pior do que um que recusa.
- **A lacuna temática era de indexação, não de semântica.** O ADR 001 apostou em vetor; o FTS sobre título e resumo deu 79% de revocação e 76% de precisão sem vetor nenhum. O tesauro derivado do acervo falha em tema pequeno porque nasce do mesmo casamento léxico que deveria substituir (docs/ADR-003-O-QUE-A-MEDICAO-MUDOU.md). Lição: medir antes de escolher a tecnologia; pré-triagem de modelo entra como `sugestao`, nunca como `decisao`, e nada muda no sistema durante uma medição.

## 2026-09-16 a 2026-09-17 · Índice no Supabase e rotina semanal

- **A primeira carga recusava linhas por coluna obrigatória nula.** Os tipos de coluna eram globais por nome (`documento.id` é texto, `pessoa.id` é inteiro); `Number` de texto dava NaN, que o JSON serializa como null. O tipo agora é declarado por tabela, e `INDICE_SIMULAR=1` percorre os CSV sem rede nem credencial em ~7 s. Passo padrão antes de carregar.
- **`fetch failed` sem explicação era proxy corporativo interceptando TLS.** A causa real fica em `error.cause`, que não era impressa. O carregador lê a CA do Windows e se reexecuta com `NODE_EXTRA_CA_CERTS`, que só é lida na partida do processo. Onde a porta 5432 está fechada, usar `indice:carregar:https` (sem atomicidade; `indice_meta` entra por último e, sem ele, o app trata o índice como indisponível).
- **`atualizar_perfis()` parava em "No space left on device" com 1,9 de 8 GB usados.** O que acaba é o espaço temporário de ordenação, não o disco. Resolvido com `work_mem` de 256 MB fixado na função.
- **O papel anônimo tem teto de 3 s (erro 57014), e o cache frio estoura temas amplos.** A semente do tesauro varria 85 mil documentos com `like` na junção, onde índice de trigrama nenhum alcança (4 s); filtrando cada tabela pelo próprio índice caiu para 81 ms. "Educação" e "saúde" passam na segunda chamada; o app repete uma vez e depois pede para restringir por programa ou período. Também: `hnsw.ef_search` não pode ser fixado na função, e o escape do COPY trocava barra invertida por espaço, mudando o id das obras que a têm.
- **O build da Netlify reprovava no scanner de segredos por causa de `VITE_INDICE_URL` e `VITE_INDICE_CHAVE`.** Elas são públicas por desenho: o prefixo grava o valor no bundle, e a chave é a `anon`, com RLS só leitura. `SECRETS_SCAN_OMIT_KEYS` omite só as duas; o scanner continua ligado para o resto. Por serem de build, mudá-las exige recompilar.
- **A rotina rodava `indice:enriquecer` depois da derivação.** Faltavam `pessoa_fusao.csv` e `rede_metrica.csv`; pior, sem `unificacao.json` a derivação gera uma pessoa por grafia e só avisa num `console.warn`. O comentário em `indice-carregar.mjs` já dizia a ordem certa. Entrou `indice-conferir.mjs --esquema` como primeiro passo que toca o banco. Lição: ler os comentários do script antes de montar o workflow.
- **A recarga semanal apagaria os 85 mil vetores e repagaria cerca de US$ 8 por semana.** O `truncate ... cascade` levava `documento_embedding`, e no runner o cache local começa vazio; o "custa centavos" do comentário só valia na máquina local. A carga agora preserva os vetores numa temporária da mesma transação, e `indice:embeddings --incremental` lê do banco o que já foi pago, por `texto_sha256`. Lição: estimar custo onde a rotina roda, não onde foi escrita.
- **"password authentication failed for user postgres" não prova qual string está no segredo.** O Supavisor recebe `postgres.<ref>` e conecta adiante como `postgres`; três rodadas foram gastas adivinhando. A falha agora imprime host, porta, banco e usuário (nunca a senha). Senha trocada demora a chegar ao pooler (falhou 23 s depois do reset), e caractere especial sem codificação quebra a URL antes do banco.
- **A cobertura de vetor marcou 115,3% e a checagem passou.** Dividia os vetores (todas as obras) pelas obras com resumo, dois conjuntos diferentes, e a folga escondia perda menor. Lição: percentual acima de 100 é sintoma; o denominador é o acervo inteiro.

## 2026-09-17 · UFSCão: guardrails e cortesia

- **O vetor de injeção é o acervo, não quem pergunta.** Título e resumo são texto de terceiros, e o "Aprofundar" manda até 400 resumos ao modelo. `guardrails.ts` cerca o dado e escapa as próprias marcas antes, senão um resumo fecharia a cerca por dentro; "System:" e "assistant:" no dado são neutralizados. O que segura estrago de fato é estrutural: `consulta_leitor` só executa SELECT e a chave do modelo é do usuário.
- **A cortesia recusou a própria resposta do UFSCão, duas vezes no mesmo dia.** A trava de formato conferia uma abertura de prompt fixada à mão, que não batia com o prompt real; depois faltou `trimStart` para a quebra de linha antes da persona. Agora compara com `PERSONA_UFSCAO` importada, e um teste monta os três prompts reais. Lição: nunca copiar à mão um trecho que existe em código; importar e testar contra o real.
- **Quem recebia erro perdia a vaga da cortesia, e o contador da tela levava 403.** A vaga era cobrada em `planejar`; passou para `responder`, a última chamada, e erro do provedor não gasta cota. O 403 vinha de o navegador não mandar `Origin` em GET do mesmo site; `origemAceita` aceita `Sec-Fetch-Site: same-origin`.
- **O thinking do deepseek-flash vem ligado por padrão e é cobrado como saída.** Vai desligado no corpo do pedido, e um teste guarda isso, porque é o que segura a conta.
- **O bloqueio da cortesia no botão flutuante foi revertido no mesmo dia: estava apoiado num número errado.** O custo foi ancorado na guarda de 1,5 MB, que é rede de segurança; medido no navegador, o dossiê dá ~8 mil tokens. Lição: medir o tamanho real antes de decidir por custo.
- **As conversas da tela inicial e do flutuante respondem sobre corpora diferentes.** A primeira lê o acervo inteiro pelo índice; a segunda, só as coleções carregadas. Ao herdar a conversa, o prompt declara o recorte e proíbe repetir os números e reaproveitar as citações `[n]`, que apontavam para outra lista de obras.

## 2026-09-19 · Tour guiado (Driver.js)

- **O tour "travava" no passo 2 por quatro causas.** O conteúdo rola em `#conteudo-principal`, o Driver.js só escuta `scroll` em `window`, e `scroll` não borbulha: o recorte congelava fora da tela e cobria tudo (agora escuta na fase de captura). Pular um passo de ação deixava o seguinte esperando um alvo que nunca montaria. `useNavigationPosition` segura o topo por 1,5 s depois de navegar e vencia a rolagem do tour. E destacar no mesmo tique da navegação grudava no DOM da página velha.
- **O passo 1 era pulado em silêncio desde sempre.** O alvo era um `aria-label` que não existe. Além disso, há blocos duplicados no DOM (lateral do desktop e cabeçalho do celular), e o Driver.js pega o primeiro do documento, que no celular é o escondido; `alvoVisivel` prefere o que está na tela. Alvos do tour são papéis e nomes de acessibilidade, conferidos em teste.
- **Alvo condicional custava 3 s de espera parada.** `waitForElement` era fixo em 2,5 s por passo. Agora a espera é decidida por transição: 2,5 s quando a tela muda, 0,5 s dentro da mesma página. Passo cujo alvo é condicional por natureza saiu do roteiro.

## 2026-09-20 · API pública e servidor MCP

- **Não havia API para construir.** O PostgREST do Supabase já expõe as funções com `grant execute ... to anon`, e GET funciona porque todas são `stable`. Escrever a doc achou um exemplo com coluna inexistente (`nome_canonico`); exemplos são conferidos contra o índice, não contra a memória (docs/API.md).
- **O npm só inclui o `LICENSE` que está na pasta do pacote.** Copiado para `ecograd-mcp/` (hoje `sabemos-mcp/`). Verificação como usuário final: `npm pack` e instalação do tarball num diretório vazio.

## 2026-09-21 a 2026-09-22 · Coleta OAI/DSpace, PDFs e dados

- **A janela incremental pulava itens para sempre.** O índice OAI da UFSC é reconstruído com atraso e o datestamp é o da última alteração do item; gravar "hoje" perdia o que entrava depois com data anterior. A janela avança só até o que o índice OAI já tem. Antes disso, campo Dublin Core vazio chegava como `None` e derrubava a coleta.
- **Coleções-depósito, anais, fórum e boletim estavam catalogados como programas.** Em tese depositada, o programa sai da nota de defesa; o resto sai por lote de remoção, sem reescrever a base.
- **Vetores e enriquecimento liam só as bases, sem os lotes de `coletas/`.** Obras renomeadas ganhavam vetor sem existir em `documento` (violação de FK, carga abortada) e as 1.539 novas ficavam sem vetor. Dois testes que comparavam com a base crua quebravam com qualquer lote novo. Todo consumidor das bases tem de aplicar os lotes, como `indice:derivar` e `sync:data`.
- **O índice OAI expõe ~70 mil itens; as bases têm ~86 mil handles.** `idDoesNotExist` quer dizer "não indexado", não "removido". O resto se alcança pela API REST do DSpace (`--via-rest`), um item por requisição, com seis trabalhadores de propósito (o servidor é de terceiros) e checkpoint retomável; a cobertura de PDF foi de 33% para 97%.
- **Item removido do repositório: o REST responde 500, a página do item responde 404.** Só o 404 da página, reconferido com pausa, autoriza remover (`--remover-ausentes`, que grava um lote em `coletas/`). Falha não entra no checkpoint: cacheá-la esconderia para sempre um item que só estava fora do ar.
- **PDF acima de 8 MiB abria num quadro branco.** O DSpace da UFSC manda `Content-Disposition: attachment` acima do `webui.content_disposition_threshold`; como o tamanho vem da coleta, a interface avisa antes. No celular o iframe de PDF também fica branco (detecção por capacidade do ponteiro, não por User-Agent). `?sequence=-1` do REST sai da URL, e o `src` do iframe só aceita o host do repositório.
- **Mover as stopwords para `scripts/*.mjs` quebrou `lexicon.test.js`.** O TypeScript compila os testes para fora de `src/`, e o caminho relativo deixava de existir. JSON em `src/data/` é o formato que o TS compilado e os scripts `.mjs` leem do mesmo lugar. Pelo mesmo motivo de divergência, a nuvem do build e a do navegador usam a mesma lista.
- **`lang` errado é pior que nenhum.** Resumos em inglês dentro de `lang="pt-BR"` eram lidos com fonemas portugueses (WCAG 3.1.2). `detectarIdioma` exige margem sobre o segundo idioma e desiste na dúvida, porque português e espanhol compartilham muita palavra.
- **O `echarts-gl` traz armadilhas próprias.** `grid3D` não herda o fundo transparente (cubo preto num cartão branco no tema claro); a camada WebGL não entra no download de imagem comum e só exporta na densidade da tela; e pesa 600 kB, por isso fica num chunk sob demanda.

## 2026-09-23 a 2026-09-24 · DeepSeek e auditoria de desempenho

- **A DeepSeek não oferece embeddings.** Síntese, ontologia e cortesia usam `DEEPSEEK_API_KEY`; a `GEMINI_API_KEY` continua para o vetor da pergunta, porque o índice foi vetorizado com o `gemini-embedding-2`.
- **`graphology`, Louvain e `pako` chegavam ao bundle inicial por acoplamento de módulos.** `foresight-math` misturava funções puras e de grafo, e `collection-loader` importava `pako` no topo. Separados (`foresight-grafo.ts`, `memes-documento.ts`, `pako` como fallback do `DecompressionStream`), com páginas sob demanda em `lib/preguicoso.tsx`: JS inicial de 345 para 169 KB gzip (docs/DESEMPENHO-E-ACESSIBILIDADE.md).
- **Focar a busca da apresentação travava a página por segundos, e o checkpoint da sessão também.** O catálogo de ~250 mil nomes era normalizado na main thread e varrido a cada tecla (INP de 920 ms); foi para `busca.worker`. O checkpoint serializava a base inteira na main thread, e o IndexedDB relia todas as sessões guardadas só para decidir o despejo; agora serializa em fatias de 8 ms e grava pelo `sessao.worker`, com texto idêntico byte a byte (há teste). Em aberto: índice de metadados no IndexedDB, que é migração de esquema.

## 2026-10-05 · Transições

- **Trocar de página travava porque o React montava o Dashboard numa tarefa só.** A navegação vem de um store Zustand. `useDeferredValue` no `App` mantém a tela atual viva enquanto a próxima monta em fatias: maior tarefa de 365 para 113 ms.
- **O painel lateral pulava e o fundo animado trocava de cena a cada navegação.** O painel animava só a largura e o conteúdo trocava de layout no primeiro quadro (ícones saltando 137 px); ganhou largura fixa e troca invisível. O fundo eram três canvases, um por região; virou um só na raiz, que nunca desmonta. Para medir: Chrome sem janela entrega no máximo 60 fps, então mede-se trabalho por quadro e quadros perdidos.

## 2026-12-11 · Dependências e bundle

- **`npm audit fix` corrigiu 30 de 51 vulnerabilidades, só com atualizações compatíveis.** As 21 restantes estão na cadeia do `netlify-cli`, de desenvolvimento (o "fix" sugerido rebaixaria a CLI para a v15), e no `echarts < 6.1`, cujo XSS de tooltip não se aplica porque `Chart.tsx` força `renderMode: 'richText'` e renderer canvas.
- **O ECharts passou a ser modular: tipo de gráfico novo precisa ser registrado em `echarts-nucleo.ts`.** Ele é o único ponto de entrada para gráficos 2D, o 3D e o relatório em PDF, e os três precisam usá-lo porque o `vite.config` junta todo módulo do echarts num chunk só.

## 2026-12-13 · Estilo Cristal: inspeção (passo 0)

- **O tema é aplicado por JavaScript, não antes da primeira pintura.** `services/aparencia.ts` grava `data-tema`, `data-contraste` e `data-movimento` no `<html>` quando `main.tsx` é avaliado. Quem escolheu o tema claro pode ver o escuro (o padrão do `:root`) por um instante. O `class="dark"` fixo no `index.html` não é usado por nada (não há classe `dark:` no código). Lição: estilo ou tema novo precisa de um script no `<head>` que leia `ecograd.aparencia.v1` do localStorage antes da pintura.
- **`src/index.css` tem 939 linhas.** Material novo (o Cristal, por exemplo) vai em arquivo próprio, não ali.
- **Já existe um material de vidro, `.eco-vidro`** (menus, `Select`, `MultiSelect`, lista da busca global), com `--vidro-opacidade` e `--vidro-blur`. Um estilo de vidro novo precisa absorvê-lo, não criar um segundo material ao lado.
- **As janelas (Radix `Dialog.Content`) já são bloco de contenção de `position: fixed`.** Elas são centradas com `translate`, então pôr `backdrop-filter` nelas não muda onde os filhos fixos ficam. Menus e selects vão por portal para o `body`.
- **O esqueleto de CSS do Cristal do Lab, aplicado ao pé da letra, apaga o botão flutuante no tema escuro.** O botão soma 30% à opacidade densa, mas continua com a tinta clara (`#fff`): a 76% de branco, o destaque `#a9bdff` fica em 1,1 a 1,2:1. Com a tinta densa (`#0a1240`) vai a 5,4:1. Medido em `ecograd-web/prototipos/cristal-contraste.mjs`. Em aberto até a escolha do dono.

## 2026-12-13 · Estilo Cristal: implementação (receita B)

- **O `build.target: 'es2022'` apagava o `-webkit-backdrop-filter` do CSS de produção.** O minificador do Vite trata a versão de JS como "navegador moderno" e descarta o prefixo; o Safari anterior ao 18 perdia o vidro, inclusive o `.eco-vidro` antigo. Corrigido com `build.cssTarget` explícito (Chrome/Edge 111, Firefox 113, Safari 16.2). Ao mexer em CSS com prefixo, conferir o `dist/assets/*.css`, não o fonte.
- **Um campo com `backdrop-filter` cobre o ícone absoluto que vem antes dele.** O filtro cria contexto de empilhamento; a lupa da busca ficou borrada sob o próprio campo. Ícone sobre campo de vidro precisa de `z-10`.
- **Mudar o `tailwind.config.js` com o Vite rodando não chega à aba aberta.** As classes `rounded-*` continuaram em `0px` até recarregar a página (reiniciar o servidor não bastou). Verificar o CSS servido (`curl .../src/index.css`) antes de suspeitar do código.
- **A esfera pequena do papel de parede caía sobre o sobretítulo da apresentação.** Saiu de (900,225) para (170,610) no SVG; o comentário em `PapelDeParede.tsx` registra o porquê.
- **Botão flutuante do UFSCão usa a tinta densa, não a clara do Lab.** No escuro a tinta clara deixava o rótulo a 1,1–1,2:1.
- **Janela aberta não esconde mais a página.** A especificação pedia opacidade 0 no conteúdo atrás da janela; o dono pediu o contrário: a página fica visível, sob véu na cor do fundo com `blur(10px)` (no estilo padrão, `bg-black/40` + `backdrop-blur-sm`). Com transparência reduzida, o véu perde o desfoque.
- **Janela larga tem altura fixa (`h-[92dvh]`) e a área de rolagem reserva a calha da barra.** Antes a altura seguia o conteúdo, e trocar de aba em "Destaques do Ecossistema" redimensionava a janela.
- **Opacidade animada num ancestral desliga o vidro de dentro até a animação acabar.** A janela abria com `opacity` 0→1; enquanto isso o `::before` e o cabeçalho só enxergavam a própria janela, e o desfoque surgia de uma vez no fim (visível em Sobre e Panorama UFSC). No Cristal a janela anima só `transform`; quem esmaece são o `::before` e os filhos. Vale para todo vidro: nunca animar `opacity` de quem contém peça com `backdrop-filter`.
- **Cores dos gráficos no Cristal saem de uma tabela de troca em `lib/aparencia-graficos.ts`** (azuis e cinzas do Minimal, laranja e cinza da paleta do Simetrics, âmbar e coral do canvas do Lab). A troca é por cor, então paleta, quadrantes do Radar e tipos da rede mudam juntos; cor nova de gráfico precisa entrar na tabela, ou aparece no tom antigo.
- **A ondulação do Cristal (`#glass-ripple`) é o que passa dos +10%.** Medianas de 3 rodadas intercaladas, build de produção, CPU 4x (`scripts/medir-desempenho.mjs --estilo cristal`, `--dist` para a variante; no Mac, `CHROME_PATH` aponta para o Chrome). Padrão / Cristal / Cristal sem ondulação: abrir e fechar Destaques 136 / 128 / 112 ms; Espaço 3D 104 / 120 / 104 ms; TBT da carga da coleção 146 / 182 / 135 ms; digitação na busca 24 / 32 / 32 ms (um quantum de 8 ms, igual com e sem ondulação). Filtro SVG em `backdrop-filter` roda fora da GPU. Uma rodada só engana: a primeira deu 264 ms em Destaques. O dono decidiu manter a ondulação mesmo acima do limite (2026-12-13); para desligar, é a linha do `data-glass-ripple` no script do `<head>` do `index.html`.
- **Contraste conhecido abaixo da meta, listado em `tests/cristal.test.ts`.** Escuro, dentro da janela, sobre os realces do papel: texto ~4,1:1 no vidro e ~3,6:1 no cartão (a exceção que o Lab aceitou), aceita pelo dono em 2026-12-13; não piorar além disso. Claro: texto suave no vidro da janela sobre `wall-3`, 4,49:1. Pendência resolvida tem de sair da lista, senão o teste falha.

## 2026-12-13 · Blocos do Dashboard em vidro

- **Blocos (`BlocoEmJanela`) e indicadores do Dashboard são vidro de janela (10 px), por decisão do dono.** Passa do limite de 5 peças filtradas por tela (são até ~35, com as cópias do carrossel) e pesa no desempenho, que já estava acima dos +10% com a ondulação. O `Kpi` só vira vidro com a prop `vidro`: dentro de janela ele continua tinta, porque vidro dentro de vidro vira denso (24 px). Contraste testado em `tests/cristal.test.ts` (texto sobre vidro sem véu, no papel em repouso): ≥4,5:1 nos dois temas.

## 2026-12-13 · Carrossel no celular

- **O rótulo do carrossel ("Indicadores do recorte") quebrava uma letra por linha a 375 px.** Rótulo e controles dividiam uma linha `flex` sem quebra, e o grupo do rótulo tem `min-w-0`, então era ele que encolhia. Agora a linha usa `flex-wrap` e os controles descem com `ml-auto`. Rótulo em caixa alta com `letter-spacing` não deve ficar num item que pode encolher até zero.

## 2026-12-13 · Cristal como estilo de partida e nova escala de fonte

- **O Cristal virou o estilo de partida; o visual original se chama Verde Luminoso (valor `verde`).** O valor antigo `padrao` deixou de existir de propósito: preferência gravada com ele (inclusive de quem só mexeu no tema ou na fonte, porque o app grava o objeto inteiro) cai no Cristal. O script do `<head>` põe `data-look="glass"` sempre que `estilo !== 'verde'`, inclusive sem preferência gravada. Para medir o visual antigo: `scripts/medir-desempenho.mjs --estilo verde`.
- **Escala de fonte deslocada: Pequeno 100% (antigo Médio), Médio 112,5% (antigo Grande), Grande 125% (novo, mesmo passo).** O Médio continua o de partida, então o texto de todos cresceu. O `--escala` do `:root` é o do Médio e o `<head>` aplica `data-tamanho` antes da pintura: como a escala anima, um valor de partida diferente faria a página crescer na frente do usuário a cada carga. A 112,5% alguns rótulos de botões em grupos de três (ex.: "Sem serifa" nas Configurações) quebram em duas linhas em telas estreitas.

## 2026-12-13 · Transição Buscar/Conversar e barras de rolagem

- **A troca Buscar ↔ Conversar da apresentação anima por View Transition, não por opacidade.** O painel tem `view-transition-name: modo-inicio`, e a raiz fica fora da captura enquanto a apresentação está na tela, então só o painel anima. Esmaecer ao vivo desligaria o vidro do campo de busca durante a animação. Sem suporte (Firefox antigo) ou com movimento reduzido, a troca é direta. A troca desloca o que vem abaixo (o Conversar é mais alto) e isso é aceito: reservar a altura dos dois modos deixava um vazio sob a busca, e o dono preferiu o deslocamento (2026-12-13).
- **Barras de rolagem somem sozinhas (`src/lib/barras-de-rolagem.ts` + `src/estilos/barras.css`).** Aparecem ao rolar e com o ponteiro a até 40 px da borda, e somem 1,2 s depois. Os pseudo-elementos `::-webkit-scrollbar` não aceitam transição: a cor é uma propriedade registrada (`@property --barra-cor`) que o elemento anima e o pseudo herda. Cada elemento zera a própria cor, senão a barra acesa de um pai acenderia a dos filhos. Em alto contraste ficam sempre visíveis. Elemento com a classe `transition` do Tailwind perde o esmaecimento (a classe sobrescreve `transition`) e a barra só pisca.

## 2026-12-13 · Barra inferior (etapa 1 de docs/PLANO-BARRA-INFERIOR.md)

- **A barra lateral saiu; a navegação é a barra inferior (`BarraInferior.tsx`) com Home, Dashboard, Motor de Busca, Análise avançada e Configurações (`#/ajustes`, nova).** Um layout só para todas as abas em `App.tsx`; fora da Home, `CabecalhoDaPagina` traz marca, ajuda, Panorama e a análise ativa (recolhida por padrão). Sobre e Configurações deixaram de ser janelas: são blocos da aba Configurações (`Sobre.tsx`, `Aparencia.tsx`).
- **Aba de análise sem coleção agora abre com convite (`ConviteColecao`), não redireciona para a Home.** `activate` em `services/navigation.ts` não troca mais a página; só guarda `pending` para voltar a ela depois do carregamento. O teste de link direto sem base mudou junto.
- **`.eco-fundo ~ *` (index.css) torna `relative` todo irmão seguinte do fundo e do véu.** Elemento `fixed` não pode ser irmão deles: a barra caiu para fora da tela (primeiro só no Cristal, pelo véu; depois no Verde Luminoso, pelo fundo animado). Por isso o App põe tudo num contêiner `relative` e o véu num contêiner próprio.
- **Camadas: barra z-30, lista de sugestões da busca z-35, janelas e botão do UFSCão z-40.** A lista estava em z-30 e ficava por baixo da barra em telas baixas. No celular (< 640 px) o botão do UFSCão sobe para cima da barra (`navegacao.css`).
- **O tour vive no App** (antes vivia na lateral): ele navega entre abas e morreria com a página que o montou. O passo do relatório agora vai à aba Configurações e vale também no celular.
- **Estado `sidebarRecolhida` ficou no store e na sessão sem uso**, para não mexer no formato da sessão salva; pode sair numa limpeza.

## 2026-12-13 · Trilho deslizante (etapa 2 de docs/PLANO-BARRA-INFERIOR.md)

- **As cinco abas ficam lado a lado em `TrilhoDeAbas.tsx`; só o `transform` do trilho anda (620 ms, curva do Scientata Lab), e o destaque da barra anda no mesmo tempo.** A aba monta na primeira visita e fica montada; outra análise (`analysisId`) descarta as guardadas. Em repouso, as abas fora da tela ficam `inert` e `visibility: hidden`; durante o deslize (`data-movendo`), as do caminho aparecem.
- **Cada aba rola sozinha.** Visita nova a outra aba a encontra onde foi deixada; na mesma aba, volta ao topo; voltar/avançar restaura a posição salva. Para isso, `activate` grava `restore: null` em visita nova (antes era `{ top: 0 }`).
- **`overflow: clip` no `main`, não `hidden`:** com `hidden` o main vira contêiner de rolagem, e um `scrollIntoView` (o tour faz isso) numa aba fora da tela arrasta o trilho de lado.
- **Janelas moram na aba e a aba não desmonta mais.** `Janela`, `TutorialModal` e `VisualizadorPdf` fecham quando `useAbaAtiva()` vira falso. Quem criar diálogo com o Radix direto precisa fazer o mesmo. A rede (`pauseAnimation`) e o carrossel automático também param fora da tela.
- **O tour ignora alvos dentro de `[inert]`:** as abas guardadas repetem botões (cabeçalho, Panorama) que têm caixa, mas estão fora da tela.
- **Convite repetido por aba:** ids fixos viram duplicados no trilho; o convite usa `useId`.
- **Painel do navegador oculto não desenha quadros:** amostrar `transform` durante a transição devolve o valor inicial. Para conferir, use `document.getAnimations()` (duração e quadros-chave).

## 2026-12-13 · Home só com a busca, cabeçalho fixo, Configurações em cartões

- **A Home perdeu o Buscar/Conversar (pedido do dono): fica só a busca.** A conversa sobre o acervo inteiro (`UFSCaoAcervo`) foi para o UFSCão flutuante, que agora aparece sempre: sem coleção, abre essa conversa (`ConsultorFlutuante acervo`); com coleção, o consultor da análise, que herda a conversa. O Fechar entra no cabeçalho da própria conversa (prop `aoFechar`), para não repetir o título.
- **`preguicoso` não infere props de componente com parâmetro padrão `= {}`:** a assinatura vira `object`, e o JSX recusa a prop. Use `({ x }: { x?: T })`, sem o `= {}`.
- **Ajuda virou interrogação (`CircleHelp`)** no cabeçalho e no rodapé da Home, no lugar do livro.
- **Home em duas colunas no desktop (marca e atalhos à esquerda, busca à direita), sem rolagem em 1024×768 e 1280×800.** Empilhada, ela passava de 1100 px. No celular continua empilhada e rola.
- **A quebra "Convers/ar" vinha de `flex-1` (base zero) num contêiner que encolhe ao conteúdo:** o navegador dá às opções a largura errada. Sumiu com o seletor; se voltar, use grid de colunas `1fr`.
- **Cabeçalho das abas é um só, acima do trilho (`TrilhoDeAbas`, prop `cabecalho`):** fica parado no deslize e se recolhe na Home (`grid-template-rows` 1fr↔0fr, no tempo do trilho). A análise ativa aparece em toda aba com coleção, para a altura não mudar entre elas.
- **O tour tem que ser o do App.** A Home tinha uma instância própria, e o trilho descarta as abas quando outra análise carrega (um passo do tour): o tour morreria no meio.
- **Configurações em três cartões que abrem janelas;** o de Exportações é o próprio gatilho da janela do relatório (prop `gatilho`), sem janela dentro de janela. O tour acha o cartão pelo nome acessível (`[aria-label^="Exportações"]`): `tests/tour.test.ts` exige alvo por rótulo, nunca por id.

## 2026-12-13 · Barras de rolagem no tom do Sabemos

- **A barra visível usa `--eco-accent` a 60% e, sob o mouse, a cor cheia** (`estilos/barras.css`): azul no Cristal, verde no Verde Luminoso. No alto contraste segue cinza sólido. Para conferir numa aba em segundo plano, leia o fim da transição em `getAnimations()`: o valor calculado fica parado no início.

## 2026-12-13 · Cabeçalho sem clique e contraste no Cristal escuro

- **O cabeçalho fixo não recebia clique:** o véu do fundo (`fixed inset-0`, no App) vem antes do trilho e, sem posição, o cabeçalho era pintado por baixo dele. As abas escapavam porque são `relative`. O `main` do trilho agora é `relative`. Ao tirar algo de dentro de um contêiner posicionado, confira com `document.elementFromPoint` no centro do botão.
- **No Cristal escuro, o texto solto sobre o papel de parede perdia contraste quando uma esfera clara passava por trás** (o sobretítulo da Home, por exemplo). Um halo no tom do fundo (`text-shadow` com `--eco-bg`) vale em `.eco-aba` e `.eco-cabecalho` e é zerado em vidro, cartões, botões, campos e avisos (`estilos/cristal.css`).

## 2026-12-13 · Aba Configurações removida; tudo no cabeçalho

- **A aba Configurações saiu (pedido do dono); a barra tem quatro abas.** O cabeçalho das abas leva, nesta ordem: Panorama UFSC, Sobre, ajuda, configurações e exportações, cada um abrindo sua janela. `#/ajustes` virou página desconhecida. Na Home não há cabeçalho: só a ajuda, num botão redondo de vidro junto ao título (`data-glass` aprovado em `tests/cristal.test.ts`). Os atalhos da Home (`AtalhosEcoGrad`) saíram.
- **Ordem do cabeçalho, depois do ajuste do dono:** Panorama UFSC, Sobre, ajuda, exportações e configurações.
- **Janela Fontes, cobertura e comparação:** é o último bloco do Dashboard, e a ficha CAPES, os tipos de fonte e a cobertura por ano ficam sempre abertos (antes eram `Expander` preguiçosos). A ficha consulta a CAPES ao abrir a janela; a síntese por IA continua só pelo botão. O passo do tour que aponta para esse bloco vem antes do de Temas, embora o bloco agora fique depois na tela.
- **Janela com "persistência" ao fechar tinha três causas.** (1) No Cristal a janela só se move ao fechar (opacidade nela mataria o desfoque de dentro), então a borda e a sombra ficavam inteiras e sumiam de uma vez: agora `cristal-janela-in/out` também levam `border-color` e `box-shadow`. (2) As animações de fechar não tinham `fill-mode`: terminada a animação, o véu e a janela voltavam inteiros até o React desmontar, o que é lento nas janelas pesadas. Agora usam `both` (véu, janela e `.select-content`). (3) O tutorial e o visualizador de PDF não tinham `data-app-window`, e o painel opaco ficava branco até o fim. O tutorial virou vidro (`data-glass` aprovado), e a animação só de movimento vale apenas para `[data-app-window]`, então o PDF esmaece inteiro.
- **Dashboard:** Trabalhos, Temas e Orientadores ficam numa só janela com três abas (`Tabs`, `chaveSessao="dashboard.leituras"`). Temas e Orientadores viraram cartões ranqueados com busca, barra e "mostrar mais" de 60 em 60 (`PainelRelacionados`, que reaproveita o `CartaoNome` dos destaques). Os passos `filtros` e `tema` do tour apontam para o botão único.
- **Dossiê do Motor de Busca:** o bloco "Trabalhos e elementos associados" abre uma janela com uma aba de trabalhos e uma aba para cada tipo de elemento (autores, orientadores, coorientadores, palavras-chave, temas da base). Uma aba só aparece se tiver algum nome além do próprio item (`excluir`). Os blocos "até 8 nomes" (`Relacoes`) saíram, e com eles o passo `relacionados` do tour.
- **Janelas do Dashboard também nomeiam a análise** ("Destaques do Ecossistema de X"), com `rotuloAnaliseAtiva` passado em `elemento`.
- **Títulos das janelas do dossiê nomeiam o item** ("Gráficos de X" etc.) pela prop `elemento` do `BlocoEmJanela`, que vira `destaque` na `Janela` e aparece em itálico (`<em>`) depois do título. O botão mantém o rótulo fixo, porque o tour o encontra por `aria-label`.
- **Tour no Cristal:** o balão do Driver.js (`.driver-popover.eco-tour`, criado fora do React) recebe o vidro denso por classe em `cristal.css`, com cantos `--raio-cartao`. O anel e os botões usam `--raio-controle`, e a seta fica escondida porque é uma borda sólida que não combina com o vidro. A opção "Mostrar o convite do tour de novo" saiu das Configurações, junto com `esquecerTour`.
- **Temas e Orientadores com mais de uma coleção:** com `porColecao` (só no Dashboard), cada cartão mostra, além do total, uma barra por coleção na mesma escala do item mais frequente, inclusive as que têm 0. As coleções vão da que tem mais registros para a que tem menos, e o nome curto omite "Programa de Pós-Graduação em".
- **Itens semelhantes: cada traço em comum abre o próprio dossiê.** `SimilarItem.tracos` leva nome e tipo (do mapa `tipos` da similaridade), e o texto com vírgulas fica só para filtro e exportação: separar o texto de volta quebraria nomes como "Fialho, Francisco". O botão é sempre `inline-block`, mesmo com `display: inline`, por isso a vírgula vai dentro dele.
- **Mapa de cobertura:** o rótulo das células não tem cor fixa, e o ECharts escolhe claro ou escuro pelo fundo. A cor fixa `#07110F` sumia no azul do Cristal, porque `adaptarGrafico` troca as cores das células conforme o estilo.
- **Botão do dossiê:** diz "Carregar tudo do acervo sobre o tema/orientador/autor “X”", pelo mapa `SOBRE` em `CarregarDoAcervo.tsx`.
- **Dicas no Cristal:** o balão `Dica` é vidro denso (`data-glass`, aprovado). O balão dos KPIs (`.eco-metric-tooltip`, dentro de laço) ganha o mesmo vidro por classe em `cristal.css`. Os dois têm `--raio-cartao`.
- **O passo do relatório no tour não tem mais rota:** fica onde o usuário está (a busca, no passo anterior) e acha o botão `[aria-label="Exportações"]` no cabeçalho.
- **Análise ativa abre e fecha com transição (`.eco-recolhivel`, `navegacao.css`):** o conteúdo fica sempre montado, `inert` quando fechado, e a altura anda por `grid-template-rows` 0fr↔1fr (220 ms). Para conferir numa aba em segundo plano, pause a animação e fixe `currentTime`.
- **Lista suspensa dentro do trilho não passa da barra nem do UFSCão:** o `transform` do trilho cria contexto de empilhamento e prende qualquer z-index. Com `data-acima-da-barra` aberto, o `main` sobe para z 41 (`navegacao.css`, via `:has`). Outra lista que precise disso usa o mesmo atributo.

## Pontos de atenção permanentes

- **Netlify.** `netlify.toml` fica na raiz com `base = "ecograd-web"`; dev local por `npm run netlify:dev`. Publicar só pelo build integrado, conferindo streaming e Node 24 nas funções; nunca ZIPs avulsos. Push na `main` pode disparar deploy.
- **Chaves.** `DEEPSEEK_API_KEY` e `GEMINI_API_KEY` só no escopo de funções, nunca com prefixo `VITE_`. As duas `VITE_INDICE_*` são públicas de propósito e estão em `SECRETS_SCAN_OMIT_KEYS`; não desligar o scanner. `SUPABASE_DB_URL` e a service role nunca existem no build.
- **Números.** Contagem nunca sai de similaridade nem do modelo: o vetor escolhe o que ler, SQL conta. Registro e trabalho distinto são unidades diferentes; o último ano ainda está em coleta. Toda afirmação do UFSCão cita `[n]`.
- **Dados.** Todo consumidor das bases aplica os lotes de `coletas/`; correção e remoção entram por lote, não reescrevendo os `.json.gz`. `idDoesNotExist` do OAI não é remoção. Coleta pelo DSpace exige runner self-hosted na RedeUFSC (`COLETA_RUNNER`); no runner do GitHub cai no Oasisbr, sem resumo. Rotina do índice, nesta ordem: `--esquema`, `enriquecer`, `derivar`, `carregar`, `embeddings --incremental`, `conferir`; antes de carregar à mão, `INDICE_SIMULAR=1`.
- **Regra única.** Identidade de obra, cobertura de resumo, stopwords e persona do UFSCão são importadas de um lugar só. Trava ou teste que depende de um texto de outro módulo importa a constante e é testado contra o prompt real.
- **Identidade e curadoria.** Identidade de documento (`doc-v1-`, SHA-256) é exata, sem busca alternativa por título; vínculo CAPES só com fonte documental; extração de IA só é aplicada depois de decisão humana salva.
- **Interface.** Tipo de gráfico novo vai em `echarts-nucleo.ts`. Alvo novo do tour é papel ou nome de acessibilidade visível nos dois layouts. Rota renomeada mantém o endereço antigo redirecionando. Nada de `git add .`.
- **Nome anterior (EcoGrad).** A plataforma se chama Sabemos desde 2026-12-14. O prefixo `ecograd` continua de propósito em chaves de navegador (`ecograd.aparencia.v1`, `ecograd-session-v1`, `ecograd-recovery`…), formatos de arquivo (`ecograd-ontologia-v1`, `ecograd-relatorio`…), no `id` da cortesia, no sal da cota e na infraestrutura (pasta `ecograd-web`, domínio, repositório, Netlify, projeto `ecograd-indice`). Trocar qualquer um exige migração ou mexer fora do código.
- **Estilo Cristal.** `backdrop-filter` só em `src/estilos/cristal.css` (e o `.eco-vidro` legado); `data-glass` só nas peças aprovadas em `tests/cristal.test.ts`, nunca dentro de um `.map(`. Hex só em `cristal-tokens.css`.

## 2026-12-13 · Etapa 3 da barra inferior: medição

- **A/B justo exige os mesmos dados.** O build de referência (`main`, num worktree temporário) recebeu uma cópia de
  `public/data` de hoje; senão a diferença de dados contamina a carga.
- **Roteiro de medição e trilho.** Três ajustes no `medir-desempenho.mjs`: rótulos aceitos nas duas grafias ("Análise
  Avançada" e "Análise avançada"); só clica em elemento visível (as abas fora da tela seguem no DOM, `inert`); e
  espera o trilho parar (`data-movendo`) antes de clicar. No meio do deslize o alvo ainda está fora da tela, e o
  Puppeteer falha com "Node is either not clickable".
- **Com o trilho, a Home segue montada.** "Chegou ao Dashboard" não pode ser "existe um h1 no main": conta só um h1
  fora de `[inert]`.
- **INP das trocas subiu de 16–32 para 48–64 ms.** Todo o ganho está na apresentação do primeiro quadro do deslize
  (processamento ~0 ms), não no React. Para atribuir, olhe `piores[].apresentacao` no JSON.
- **O UFSCão na Home baixa ~72 KB (ConsultorIA + chat) na abertura.** São +21% de JS inicial; o FCP mal mudou (+4%).
- **No macOS não há `timeout`.** Um laço com `timeout 900 node …` falha em silêncio (`command not found`, exit 0).
- **O dono aceitou o INP maior das trocas (2026-12-13).** Se for preciso reduzir, comece mostrando só as abas que
  participam do deslize, em vez de todas.

## 2026-12-13 · Etapa 4 da barra inferior: gesto de arrastar

- **Rolagem lateral é detectada, não marcada.** `scrollWidth > clientWidth` com `overflow-x: auto|scroll` em algum
  ancestro basta; `data-sem-gesto` só onde há arrasto próprio sem rolagem garantida (carrossel). `canvas` cobre gráficos,
  rede e 3D de uma vez.
- **`touch-action: pan-y` sozinho mata a pinça de zoom.** Use `pan-y pinch-zoom` (acessibilidade).
- **Abas vizinhas precisam aparecer durante o arrasto.** A regra que esconde as abas fora da tela em repouso agora
  exclui também `[data-arrastando]`.
- **Testar animação com o painel do navegador escondido não funciona:** a transição fica em `currentTime 0`. Dá para
  conferir o ponto de partida (o `transform` logo após soltar), não o deslize.
- **Gesto testado com `PointerEvent` sintético (`pointerType: 'touch'`).** Isso cobre a lógica, mas não o
  `touch-action` real nem a sensação no aparelho; falta testar num celular de verdade.


## 2026-12-13 · Favicon Cristal

- **O favicon ficou no estilo Cristal, e um só para os dois estilos.** É o ladrilho de vidro azul do logotipo
  Cristal com a folha-rede simplificada do favicon antigo, de traços grossos, legível em 16 px. O logotipo cheio tem
  traços de 1,6 a 2,2 e some em 16 px.
- **`apple-touch-icon.png` vai sem cantos arredondados nem contorno.** O iOS arredonda sozinho, e cantos
  transparentes viram preto. Os PNGs saem do próprio `favicon.svg`, renderizados no Chrome via `puppeteer-core`
  (sem dependência nova).

## 2026-12-13 · Órbita de relacionamentos como rede de proximidade

- **A órbita antiga era uma estrela por construção.** O grafo ligava cada trabalho aos seus atributos, então toda
  aresta tinha um trabalho numa ponta. Num trabalho, os vizinhos eram a própria ficha; numa pessoa, o primeiro
  salto eram títulos e o segundo explodia. Agora `lib/orbit.ts` (`gerarOrbita`) liga elementos direto, com o
  número de trabalhos em comum como peso, e inclui as ligações entre os vizinhos mesmo fora do foco.
- **Três modos:** Pessoas, Temas e Trabalhos semelhantes. Cada tipo começa no que mais diz: trabalho em
  Trabalhos semelhantes, tema em Temas, pessoa em Pessoas. Em Trabalhos semelhantes o peso são os traços em comum;
  entre dois trabalhos parecidos a ligação exige ao menos 2 traços, porque quase todo par divide algum.
- **Grupos (Louvain) sem o foco.** O foco se liga a todos e juntaria tudo num grupo só. Grupo é a partir de três
  membros: nos TCCs, cada dupla de autores virava um "grupo". Só os cinco maiores ganham cor.
- **Força não serve para vizinhança densa: virou gráfico radial.** Num trabalho com 24 semelhantes quase todos
  ligados entre si, o force-graph virou um novelo de nomes sobrepostos. `lib/orbita-radial.ts` (ECharts `graph`,
  `layout: 'none'`) põe o foco no centro e os vizinhos num círculo, agrupados em arcos por cor e, no arco, do mais
  ao menos ligado; nomes ao longo do raio, para fora. Posições fixas: o mesmo foco desenha sempre igual.
- **ECharts curva para o lado da direção origem→destino.** Com cordas em sentidos mistos, metade das curvas saía do
  círculo. Orientar cada corda no sentido em que vai menos de meia volta deixa o centro sempre do mesmo lado; aí o
  sinal de `curveness` (aqui negativo) escolhe "para dentro".
- **Branco some no tema claro.** O foco usava `#FFFFFF`; no ECharts ele usa `#DEE2DC`, que o `adaptarGrafico` troca
  pelo azul-marinho no claro.
- **Dicas do force-graph são HTML.** `nodeLabel` e `linkLabel` passam por escape; `\n` vira `<br>`. O nó usa
  `title` quando existe, o que também enriquece a dica da rede memética.
- **Saíram** `construirGrafoHistorico`, `useGrafoHistorico`, os controles de profundidade e de tamanho por
  centralidade da órbita.
- **Correção (mesmo dia): a órbita ficava só com os rótulos depois de "Reiniciar".** O ECharts (`layout: 'none'`)
  enquadra a caixa dos nós, e não o círculo. Em 2004, Nicolazzi tem um vizinho só, bem em cima do foco, e
  `cos(-π/2)·100` dá 6e-15. A proteção do ECharts só pega largura exatamente 0, então a escala x foi a 1e17 e os nós,
  compensados por `1/escalaX` (`getNodeGlobalScale`), sumiram. No ano seguinte, a animação do grupo de 1e17 até ~3
  termina em `1e17 + (3 − 1e17) = 0`, e a escala x fica presa em 0 até o gráfico remontar: rótulos em leque numa
  coluna, sem nós nem arestas. Isso persistia ao recarregar e ao reabrir, porque `orbita.ano` é campo de sessão.
  Arredondar a posição não basta: com largura 0 o ECharts soma ±1, e a escala vira 324×4,6, que achata os nós.
  Agora duas âncoras invisíveis em (±RAIO, ±RAIO) fixam a caixa no círculo inteiro, e a escala é a mesma em todo
  ano. Conferido no preview, em desktop e celular, depois de recarregar, reabrir e reiniciar o servidor de dev.
- **A "barra de botões cortada sob o cabeçalho" do mesmo print era só rolagem.** O corpo da `Janela` rola numa área
  própria abaixo do cabeçalho `shrink-0`, sem sobreposição; com a rolagem no topo, a barra aparece inteira.
- **Botões de câmera na órbita (zoom +/−, restaurar, quatro setas), no padrão da `RedeInterativa`:** ícones lucide,
  `btn h-11 w-11`, `aria-label` e `title`, no `rodape` do `Grafico`. Eles mudam `zoom`/`center` da série por
  `setOption`. O `graphRoam` não serve: é `update: 'none'`, altera o modelo sem redesenhar. O `mesclar` mantém a
  câmera entre anos, e restaurar é `center: null, zoom: 1` (com as âncoras, o centro padrão é o foco). O
  `scaleLimit` da série repete os limites dos botões (0,3 a 8).
- **Ponto de atenção: arrastar, roda e pinça do ECharts só valem sobre a área ocupada pelos nós** (`pointerChecker`
  do `GraphView`). Depois de mover para longe, o gesto num canto vazio é ignorado; os botões cobrem esse caso.
- **No celular o desenho (560 px) rola de lado:** restaurar e a montagem centralizam essa faixa, senão o foco
  ficava na borda direita da tela.
- Lição: com `layout: 'none'`, a caixa dos nós decide a escala. Se os dados podem ficar todos alinhados, fixe a
  caixa (âncoras) em vez de confiar na proteção contra largura zero.

## 2026-12-13 · UFSCão em tela cheia

- **O painel tem dois cabeçalhos.** Sem coleção carregada, quem desenha o cabeçalho é `UFSCaoAcervo` (o fechar
  chega por `aoFechar`); com coleção, é o `PainelConsultor` de `ConsultorIA.tsx`. O botão de tela cheia entrou nos
  dois, com o estado (`cheia`) em `ConsultorFlutuante`, que é dono da `<section>`.
- **Esc em camadas:** em tela cheia, Esc só restaura o tamanho; com o painel no tamanho normal, fecha, como antes.
- **Tela cheia é `inset-0` sem canto (a borda ficou nos dois modos; ver a animação abaixo).** Não precisa de safe-area: o `index.html` não usa
  `viewport-fit=cover`. A barra inferior é `z-30` e o painel `z-40`, então ela fica por baixo.
- **Botão com rótulo que troca, sem `aria-pressed`.** O rótulo diz a ação ("Expandir…"/"Restaurar…"); somar
  `aria-pressed` a um rótulo que muda faz o leitor de tela anunciar o estado duas vezes.
- **Em tela larga as mensagens ocupam a largura toda.** Não pus coluna de leitura; se incomodar, um `max-w` com
  `mx-auto` na lista resolve.

## 2026-12-13 · Dica "i" das janelas no cabeçalho

- **O "i" sozinho no alto do corpo vinha de um lugar só:** `CabecalhoBloco` dentro de `BlocoEmJanela` (Análise
  Avançada: propagação, ecologia, temática, furos, boxplot, base SNA, exportar rede). A `Janela` agora tem um lugar
  no cabeçalho, à esquerda do "X", passado por contexto (`CabecalhoDaJanela` em `contexto-janela.ts`), e o
  `CabecalhoBloco` manda a `Dica` para lá com `createPortal`, com as classes do "X" (`btn h-11 w-11`). Nenhuma tela
  mudou.
- **Ponto de atenção: o Radix Dialog foca o primeiro elemento focável ao abrir.** Com o "i" antes do "X", o foco
  caía nele e o balão abria sozinho a cada janela. A `Janela` passou a focar o "X" em `onOpenAutoFocus`, como era
  antes; Shift+Tab chega ao "i".
- **`rounded-none` na dica do cabeçalho:** a `Dica` é `rounded-full` e o `.btn` não tem raio fora do Cristal; no
  Cristal, `:root[data-look="glass"] .btn` dá o `--raio-controle` aos dois.

## 2026-12-13 · Balões "i" cortados com fonte grande ou zoom

- **O balão da `Dica` passava da borda inferior com fonte de 24 px ou zoom de 200%.** O teto era
  `max-h-[min(70vh,34rem)]`, que não sabe onde o gatilho está: abaixo de um "i" a 232 px de uma tela de 768 px
  cabem 524 px, e 70vh dava 538. Agora o teto é `min(34rem, var(--radix-tooltip-content-available-height))`
  (e a largura, `--radix-tooltip-content-available-width`): o Radix mede o espaço real já descontado o
  `collisionPadding` e inverte para cima quando lá sobra mais. Conferido no preview em 1024×768 e 375×812 com
  fonte 24 px, em 512×384 (equivale a 200%) e com o gatilho perto do rodapé (abriu para cima).
- **Ponto de atenção: as barras de rolagem do app somem sozinhas (`barras.css`).** Num balão cortado isso parecia
  "sem rolagem". A `Dica` e a descrição do tour fixam `--barra-cor` visível.
- **O balão do Radix Tooltip não recebe Tab** (está num portal e o blur do gatilho fecha). A rolagem pelo teclado
  vai pelo próprio "i": setas, PageUp/PageDown, Home/End rolam o balão aberto.
- **`MenuAncorado` impunha 200 px mínimos de altura mesmo quando o lado escolhido tinha menos**, e a largura em px
  não acompanhava a fonte. Agora a altura é a do lado escolhido e a largura escala com o `font-size` da raiz.

## 2026-12-13 · Animação da tela cheia do UFSCão

- **A troca de tamanho anima a geometria de verdade (FLIP com Web Animations API), e não um `scale`.** Mede a
  caixa e o raio antes do `setCheia`, mede de novo no `useLayoutEffect` e anima `top/left/width/height/
  borderRadius` de um para o outro, com `--motion-slow` e `--ease-emphasized` lidos do `:root` (o WAAPI não
  aceita `var()`). Um `scale` esticaria o texto. Com `left`+`width` e `top`+`height` definidos, o `right`/
  `bottom` das classes é ignorado, então não precisa zerar nada durante a animação.
- **Cancele a animação em curso antes de medir o destino.** Senão o `getBoundingClientRect` devolve o quadro
  animado. A medida de origem, ao contrário, deve ser a animada: inverter no meio parte de onde o painel está.
- **A borda passou a valer nos dois modos.** Trocar de 1 px para 0 no meio da animação dava um salto.
- **Movimento reduzido:** `useAparencia().reduzir` pula a animação. O bloco global de `.01ms` ainda gera
  `CSSTransition`s instantâneas no painel; não são do código e não se veem.
- **Testar animação com o painel do navegador escondido:** os quadros chegam atrasados, então esperar um único
  `requestAnimationFrame` pode deixar uma animação de 420 ms já terminada (some de `getAnimations()`). E o React
  aplica o clique numa microtarefa: leia depois de `await` com `setTimeout(0)`, não logo após `click()`. Para ver
  quadros intermediários, `pause()` e `currentTime`. O HMR das outras sessões remonta o painel: busque o elemento
  de novo a cada passo.

## 2026-12-13 · Botão "Nova análise" na tela inicial

- **`novaConsulta()` já existia no store e ninguém a chamava.** O botão reaproveita a função: ela zera base, seleção,
  recorte, IA e conversa e troca o `analysisId`. As atividades em segundo plano saem sozinhas, porque
  `services/calculos` limpa as tarefas quando `docs` e a seleção mudam. O checkpoint vazio é gravado pela
  inscrição de `services/session`, e depois de recarregar a análise não volta (conferido no preview).
- **As sínteses da IA (`['sintese', …]` no React Query) não estão no store, mas vão no checkpoint.** Sem
  `removeQueries` elas voltariam depois de recarregar. A seleção pendente da `BuscaGlobal` é estado local: a busca
  é remontada com `key` para esquecê-la.
- **Ponto de atenção: uma confirmação cujo botão de abrir some com a ação deixa o foco perdido.** O Radix devolve o
  foco ao gatilho, que já não existe, e ele caiu num toast qualquer. `Confirmacao`/`Janela` passaram a aceitar
  `onCloseAutoFocus`, e a tela inicial manda o foco para o campo de busca.

## 2026-12-14 · Papel de parede do Cristal desfocado

- **As bordas nítidas do papel (esferas, vela branca, anel) cruzavam título, busca e dicas da apresentação e
  derrubavam a legibilidade.** O SVG `.wallpaper` agora leva `filter: blur(var(--glass-wall-blur))` (22 px,
  definido em `.cristal-papel` em `src/estilos/cristal.css`).
- **Desfoque num elemento colado à borda puxa transparência para dentro:** a janela ganha uma moldura clara.
  O SVG sangra `2 × raio` para fora em cada lado (`inset` negativo e largura/altura compensadas); o
  `preserveAspectRatio="xMidYMid slice"` absorve a mudança de proporção.
- **Ponto de atenção:** o vidro (`backdrop-filter`) desfoca o que está atrás, e com o papel já desfocado o
  efeito de vidro fica mais sutil. Se o vidro parecer chapado, baixe `--glass-wall-blur` antes de mexer no
  material.

## 2026-12-14 · Protótipo do recorte servido pelo índice (ADR 005)

- **O índice não servia para remontar o registro da análise.** `registro`/`registro_pessoa` guardam a pessoa já
  unificada (a grafia original se perde), não guardam a ordem dos autores, nem `ontologia_ia`, `arquivos` e
  `pureza_nmf`, e `indice-derivar` pula registro sem título. Remontar o `Documento` a partir delas seria uma
  análise diferente da que as coleções dão. Resolvido com o espelho dos fragmentos (`registro_publicado`), o
  registro como foi publicado, por (catálogo, posição).
- **A regra do recorte passou a ter um dono só: `chavesDoDocumento`.** `recortarDocs` a usa, e
  `scripts/indice-recorte.ts` a empacota com o esbuild para gravar as chaves; o SQL só compara igualdade. As
  chaves são calculadas sobre o documento **normalizado** (`normalizarDocumentos`), porque é sobre ele que o
  recorte local compara. Lição: normalizar de novo em SQL (`sem_acento`) seria a terceira regra do projeto
  para a mesma coisa.
- **O carimbo tem de vir na mesma resposta que os registros.** Conferir `indice_meta` numa chamada e buscar os
  registros noutra deixa uma recarga do índice cair no meio.
- **Tabela nova no índice não pode quebrar a rotina semanal no dia em que o código chega.** As cargas (COPY e
  HTTPS) só carregam as tabelas do recorte se `recorte.sql` já foi aplicado; instaladas, ficam obrigatórias,
  porque espelho velho sob carimbo novo passaria pela checagem de idade. A carga HTTPS não trunca nada: quem
  esvazia o banco à mão precisa esvaziar as tabelas do recorte também.
- **Testes compilam para CommonJS e não aceitam `import.meta`.** Por isso o worker recebe a configuração do
  índice no pedido (`config-indice.ts`, na página) em vez de ler o ambiente; o mesmo módulo mínimo evita
  trazer `indice-remoto.ts` (cliente da conversa) para o bundle principal.
- **`schema.sql` já passava de 1000 linhas**: o SQL novo foi para `indice/recorte.sql`, idempotente, aplicável
  sozinho a um índice existente.
- **Testar SQL do índice sem tocar no Supabase:** PGlite (`@electric-sql/pglite`, fora do projeto) roda
  `recorte.sql` com os CSV reais em ~20 s, com `create role anon` para exercitar o RLS. Serviu de paridade
  (8 itens reais, documentos idênticos e na mesma ordem) e de mock do PostgREST para o teste no navegador.
- Em aberto: medir no Supabase real (cache frio, gzip na rede, espaço), e a interface ainda pergunta "só as
  maiores ou todas" mesmo quando o índice traria todas.

## 2026-12-14 · O teto de 8 coleções virou orçamento de 10 MiB

- **O número 8 não tinha critério registrado** (commit 494589a, 14/09/2026, sem medição). O custo que ele queria
  conter é o download, e o download está nos bytes: uma coleção vai de ~120 KB (mediana) a ~3 MB. Oito
  pequenas pesavam menos que uma grande, e as duas eram tratadas igual.
- **Medido no acervo antes de escolher o valor** (pessoas, palavras-chave e macrotemas, ordem de mais registros):
  10 MiB corta 1 pessoa e 875 palavras-chave, contra 51 e 2.311 do teto de 8, e o maior download não cresce
  (o teto de 8 já chegava a 10,4 MB). "Barbi, Ivo" passou de 8 coleções a 11 (149 de 152 registros, ~9,7 MiB).
- **Regras do orçamento** (`dentroDoOrcamento`, em `busca-global.ts`): a maior coleção de cada item entra
  sempre; as seguintes, enquanto couberem, e uma grande que não cabe não barra as menores depois dela. Vários
  itens dividem **um** orçamento, alternando por posição; coleção escolhida de propósito fica fora dele.
- **O tamanho vem do `manifest.json`, não do catálogo de busca.** `carregarIndiceBusca` já lia o manifesto e
  agora anexa `bytes` ao índice; o arquivo publicado não mudou. Sem tamanho conhecido, cada coleção vale 1/8
  do orçamento, o que devolve a regra antiga de 8.
- **`limite` mudou de unidade sem mudar de posição.** As funções recebiam um número de coleções e agora
  recebem bytes no mesmo parâmetro: um teste que passava `1` querendo "uma coleção" passou a receber "1 byte",
  e sem tamanhos isso ainda cabia 8. Ao trocar a unidade de um parâmetro, renomeie-o (`orcamento`) e reveja
  cada chamada com número literal.

## 2026-12-14 · Recorte pelo índice sem a pergunta das coleções

- **Com o índice, a lista de coleções do pedido muda de sentido.** No caminho antigo, `programas` era o que se
  baixava; pelo índice, é o que o recorte cobre (todas as coleções dos itens) e nada é baixado. Mandar só uma
  lista obrigava a escolher entre perguntar à toa (índice de pé) e baixar 45 MB sem perguntar (índice fora).
  Solução: o pedido leva as duas — todas, e a **reserva** dentro do orçamento — e o worker devolve a que usou.
- **A seleção gravada tem de ser a carregada, não a pedida.** O store guardava o que a página pediu; com a
  reserva, gravaria 109 coleções para uma base de 18. Agora `concluirCarregamento` recebe a `selecao` da
  resposta do worker, e também a `origem`, que vai para a sessão salva (sessões antigas assumem coleções).
- Verificado no navegador com o mock do índice: "Barbi, Ivo" abre direto (14 coleções, 152 documentos, sem
  pergunta) e o "Carregar tudo do acervo" passa a dizer que tudo já está na análise; com o mock desligado,
  "educação" cai na reserva (18 coleções, 3.143 documentos), não nas 109.
- **Clique da ferramenta do navegador recusado por "elemento coberto"** com o elemento visivelmente livre
  (`elementFromPoint` devolvia o próprio botão): clicar por coordenada resolveu.

## 2026-12-14 · Recorte incompleto à vista e ampliar com tamanho

- **Pular a pergunta "só as maiores" deslocou o corte para um lugar invisível.** Com o índice ativo, se ele
  falha, a reserva corta coleções sem ninguém ter escolhido isso, e o motivo só passava pela barra de
  progresso. Agora o worker devolve `motivoIndice`, a página calcula as coleções que faltaram
  (`recorteIncompleto`, em `recorte-remoto.ts`), o cartão marca "incompleto" e o painel do recorte explica.
- **Ampliar herdou o tamanho do recorte pelo índice.** "Analisar N coleções inteiras" passou a significar
  109 coleções / 45 MiB para "educação". O botão mostra o tamanho e, acima do orçamento, pede confirmação.
- **Função pura fora de `calculos.ts`.** `calculos.ts` cria workers com `import.meta.url` e não roda nos
  testes (CommonJS); regra que precisa de teste vai para um módulo puro, mesmo que só a página a use.
- Verificado no navegador: índice desligado → "educação" com 18 coleções, aviso de 91 de fora e "incompleto";
  índice ligado → 3.462 documentos de 109 coleções, sem aviso, e ampliar pede confirmação de ~45,2 MiB.

## 2026-12-14 · recorte.sql aplicado no Supabase; a carga espera o main

- **A migração foi pelo MCP; os dados não podem ir por ele.** São 286 MB de CSV (242 MB de registros, 44 MB
  de chaves), e o `execute_sql` aceita ~2 MB por chamada: ~145 chamadas passando o conteúdo pela conversa.
  Esquema e função vão pelo MCP; dados vão pelo `indice:carregar` (5432) ou `indice:carregar:https`.
- **Ponto de atenção: o workflow do índice faz checkout do `main`, não do `dev`.** Código do recorte só no
  `dev` não carrega nada pela rotina, e uma carga manual feita antes de o `main` conhecer as tabelas viraria
  espelho velho sob carimbo novo na próxima recarga semanal. Ordem certa: `dev` → `main`, depois a rotina.
- `has_table_privilege('anon', …, 'insert')` dá `true` no Supabase (concessão padrão); quem bloqueia é a
  RLS sem política de escrita. Para conferir, tente o insert como `anon` num bloco que desfaz tudo.

## 2026-12-14 · Recorte carregado e medido no Supabase real

- **A carga foi pelo workflow do índice depois do merge no `main`**, como planejado: o recorte entrou na mesma
  transação do resto do índice (13 s das duas tabelas em 435 s de carga) e o `indice-conferir` passou.
- **Medido:** "educação" (3.462 registros) leva 0,77 s no banco, 2,8 s por HTTP e 3,9 MB comprimidos, contra
  ~45 MB das coleções inteiras. Tabela completa no ADR 005. O teto de 5.000 por pedido segura o pior caso.
- **Erro meu, sem efeito no app:** conferi "índice desligado" com `import('/src/lib/indice-remoto.ts')` e
  `m.configRecorteRemoto?.()`. A função mora em `config-indice.ts`; o `?.` engoliu a ausência e devolveu
  `null`, que parecia a resposta certa. Em verificação, não use `?.` no que está sendo verificado.

## 2026-12-14 · Recorte ligado no site; o Netlify não reconstrói commit só de docs

- **Ponto de atenção: com `base = "ecograd-web"` no `netlify.toml`, o Netlify pula o build quando o commit não
  toca essa pasta.** Mudar uma variável de ambiente e publicar um commit só de `docs/` não põe a variável no ar.
  Depois de mudar variável `VITE_*`, dispare o deploy no painel (Deploys → Trigger deploy).
- **A API do Netlify não transforma variável existente em secreta** (422), e o upsert com outro contexto só
  espalha o valor por contexto, sem marcar segredo. Marcar como secreta é pelo painel (ou apagar e recriar).
- No site publicado, primeira visita: "Barbi, Ivo" em 3,3 s e "educação" em 4,6 s, pelo índice, sem coleção baixada.

## 2026-12-14 · Medição da busca da tela inicial (etapa 2 do plano de backend)

- **O custo está na primeira busca, não na página.** No site publicado, com CPU 4x: página pronta em 1,6–2,5 s,
  mas do clique na busca à primeira sugestão são 2,8 s (rede rápida), 6,3 s (4G típico, 9 Mbps) e 28,8 s (4G
  lento do Lighthouse, 1,6 Mbps). É o catálogo de 5,5 MB, baixado pelo worker de busca. Depois dele, digitar
  fica fluido (INP 80 ms).
- **O cache não resolve:** o arquivo é imutável por um ano, mas o nome muda a cada coleta semanal (o catálogo é
  gerado das bases com os lotes), então quem volta baixa tudo de novo uma vez por semana.
- **Títulos de documento são 60% do catálogo** (3,2 MB de 5,2 MB comprimidos, 87.762 itens). Pessoas, palavras-
  chave e macrotemas somam ~2,1 MB.
- **No Supabase, a mesma busca (pessoas, termos, títulos e macrotemas, 8 de cada) leva 1–214 ms** no banco, com
  os índices de trigrama que já existem; prefixo curto e comum é o pior caso ("bar": 823 ms na primeira vez).
  Cada chamada custa mais 0,25–0,4 s de ida e volta. A medição cobriu só os rótulos: o catálogo também traz
  contagens e as coleções de cada item, que a busca no servidor teria de devolver.
- A conta da medição: `scripts/medir-desempenho.mjs --base <site> --cenarios busca` não limita a rede; para
  rede móvel, emular `Network.emulateNetworkConditions` e esperar a primeira sugestão aparecer.

## 2026-12-14 · Busca da tela inicial pelo índice (ADR 006)

- **`translate()` em UTF-8 é caro por linha.** No PGlite, cerca de 20 µs por chamada. Com dezenas de
  milhares de linhas casando um prefixo comum, ele dominava a consulta (2,3 s para "pro"). Forma derivada
  de texto que o banco compara linha a linha deve ser **gravada como coluna**, calculada no JS pelo mesmo
  código do navegador. Assim não há segunda regra, e o banco só faz `like`.
- **Regra reescrita em SQL precisa de teste de paridade, e o teste precisa ser testado.** O
  `tests/busca-sql.test.ts` compara a lista do banco com a do catálogo local. Para saber se ele pega uma
  divergência, troquei de propósito dois níveis e tirei um separador do SQL: falhou nas três vezes.
- **Trigrama não ajuda termo de 1 ou 2 letras**, e o planejador ainda pode escolher o índice GIN e varrer
  todo ele (260 mil entradas para '%de%'). A busca no servidor exige algum termo de 3 letras ou mais.
- **Escapes se perdem no caminho até o arquivo.** A ferramenta de escrita converteu `\u00a0` em caractere
  real (no SQL e nas strings do teste), e o heredoc do Bash reduziu `\` a `\` dentro de scripts Python.
  Para texto com barras invertidas ou escapes Unicode: escrever o script com a ferramenta de arquivo, sem
  `\u`, e gerar os escapes por código (`chr(92)`). Conferir depois com `grep` de byte nulo e de
  caracteres não ASCII.
- **`sync:data` falha com EPERM no Windows** quando o servidor do Vite está rodando: ele segura o
  `manifest.json`, e o `rename` do `.tmp` é recusado. Parar o servidor, sincronizar, subir de novo.
- `node --test <caminho>` não acha arquivo dentro de `node_modules/.cache`; rodar com `node <arquivo>`,
  como o `test-all.mjs` faz.

## 2026-12-14 · EcoGrad virou Sabemos

- **Troca feita por script com lista de protegidos**, não por busca e troca cega: primeiro se guardam pastas,
  infraestrutura, chaves de persistência e identificadores de formato; depois `EcoGrad`/`Ecograd`/`ECOGRAD`/`ecograd`
  viram `Sabemos`/`SABEMOS`/`sabemos`. `useEcoGradStore` virou `useSabemosStore` (arquivo renomeado) e os logotipos
  viraram `public/sabemos-logo*.svg`. Nomes de arquivos baixados passaram a `sabemos-*`; o `formato` dentro deles não.
- **Ficaram com o nome antigo, de propósito:** chaves de `localStorage`/`sessionStorage`/IndexedDB e do estado do
  histórico (`ecogradVisit`, `$ecogradNumber`), porque trocar faria quem já usa o site perder sessão, seleção,
  aparência, tour e chave de IA; o `id: 'ecograd'` da cortesia, gravado nas preferências de IA; o sal padrão da cota,
  que zeraria as contagens; os formatos `ecograd-ontologia-v1`, `ecograd-revisao-ia-v1/v2`,
  `ecograd-visualizacao-v1` e `ecograd-relatorio`, para arquivos já exportados continuarem válidos. Cada um tem um
  comentário no código dizendo isso.
- **`docs/evidencias/` não foi tocada:** são registros com hash de rodadas passadas; reescrever o nome lá falsearia o
  registro. Pelo mesmo motivo ficaram os nomes de pacotes `/tmp/EcoGrad-*.tar` e o componente removido
  `AtalhosEcoGrad` citados em docs antigas.
- **O logotipo dividido** "Eco" + "Grad" virou "Sabe" + "mos" (destaque no "mos") na Home e na capa do PDF
  (`relatorio-pdf.ts` procura o sufixo `mos`).
- O Sobre ganhou a seção **Pesquisa**: tese de doutorado em andamento e a apresentação na CIKI–ICKM–GFIC Triple
  Conference (2026, Santiago), com a referência no título original "EcoGrad".
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.
- Lição: renomear marca num app com estado no navegador é duas listas — o que o usuário lê muda; o que o navegador
  ou um arquivo exportado guarda fica, ou ganha migração.

## 2026-12-14 · Migração do Netlify para o Cloudflare (Workers com arquivos estáticos)

- **Workers static assets recusa arquivo acima de 25 MiB.** `base_consolidada_ufsc.json.gz` tem
  42 MB. O navegador não baixa as bases completas (usa coleções, catálogo de busca e índice), então
  elas ficam fora do deploy por `public/.assetsignore`, que o Vite copia para `dist/`.
- **`not_found_handling: "single-page-application"` responde antes do Worker, em qualquer modo de
  requisição.** Um JS que falta em `/assets/` voltava `index.html` com o cache imutável do
  `_headers`. O Netlify fazia o mesmo com o redirect `/*`. Com `"none"`, o que não existe vai ao
  Worker, que manda `index.html` só para rota do app e 404 sem cache para arquivo.
- **O `fetch` do Cloudflare aceita a cadeia TLS incompleta da CAPES**, que no Node precisava do
  intermediário embutido. `capes-tls.ts` usa `fetch` quando roda em Workers. Testado em produção.
- **`process.env` funciona no Worker** com `nodejs_compat` e `compatibility_date` de 2025-04-01 em
  diante: as funções do Netlify rodaram sem trocar a leitura das variáveis.
- **O `.gitignore` não cobria `.dev.vars`**, o arquivo de segredos locais do `wrangler dev`. Foi
  acrescentado antes de criar o arquivo. Conferir com `git check-ignore` antes de escrever segredo.
- **`wrangler login` no Windows escuta só em `[::1]:8976`.** Se o navegador voltar para
  `localhost` e der "recusou a conexão", trocar `localhost` por `[::1]` no link de retorno. O
  processo precisa continuar rodando até a autorização.
- **Listar variáveis pelo MCP do Netlify devolve os segredos dos contextos `dev` e `dev-server`
  sem máscara.** Não usar `getAllEnvVars` para conferir uma variável só.

## 2026-12-14 · Celular: barra à esquerda, menu no cabeçalho, título e busca da Home

- **No celular a barra encosta à esquerda e o UFSCão fica no canto direito, na mesma linha** (pedido do dono).
  Antes a barra ficava no centro e o botão subia para cima dela. Os dois ficam centrados na altura um do outro
  (`navegacao.css`): a barra tem 3,75rem + 2 px de borda e o botão 3rem, por isso o botão fica a
  `--barra-fundo + .375rem + 1px` do rodapé. Se a altura de um deles mudar, esse deslocamento muda junto.
- **O nome "Sabemos" do cabeçalho das abas quebrava letra a letra no celular.** Os cinco botões (`shrink-0`)
  ocupavam toda a largura e o nome ficava com quase nenhum espaço. Abaixo de 640 px eles vão para um menu
  hambúrguer (`CabecalhoDaPagina`, `.eco-menu-cabecalho`). Os botões continuam montados e só ficam escondidos,
  porque cada um é dono da própria janela do Radix: desmontar o menu fecharia a janela junto.
- **A janela aberta pelo menu devolvia o foco ao `body`.** O Radix devolve o foco ao gatilho, e ele estava em
  `display: none` porque o menu fechava no clique. Agora o menu fica aberto atrás da janela (z 35, abaixo do véu
  z 40), e cliques e Escape dentro da janela ou do véu não o fecham. Ao fechar a janela, o foco volta ao item; o
  Escape seguinte fecha o menu e leva o foco ao botão de menu.
- **`.eco-cabecalho > * { overflow: hidden }` cortava o painel do menu.** Esse corte serve à animação de
  recolher. Ele só é liberado com o menu aberto e o cabeçalho visível, via `:has(.eco-menu-cabecalho[data-aberto])`.
- **No celular, `#conteudo-principal h1 { font-size: 1.25rem }` (index.css) também vale para o título da Home**,
  por isso o `text-6xl` não aparece abaixo de 640 px. O "?" da Home tinha 36 px ao lado de um título de 22 px.
  Agora tem 1,5rem e fica centrado com o título no celular; no desktop não mudou. O título da Home saiu
  dessa regra em 15/12/2026 (entrada daquela data).
- **O campo de busca da Home no celular** usa `max(16px, .875rem)` e a dica (placeholder) usa .8rem com "…". O
  campo não desce abaixo de 16 px porque o iOS amplia a página ao focar um campo menor que isso. A dica inteira
  não cabe em 375 px em nenhum tamanho legível.
- **Home: o título "Sabemos" passou para cima de "Ecologia do Conhecimento · UFSC"** (pedido do dono), em todas as
  larguras. No celular o sobretítulo perde o traço à esquerda (`max-sm:before:hidden`), que o empurrava para fora do
  centro e o quebrava em duas linhas; no desktop o traço continua.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.
- Lição: num menu que esconde gatilhos de diálogo, o gatilho precisa continuar visível enquanto o diálogo está
  aberto, ou a devolução de foco do Radix se perde.

## 2026-12-14 · Animação do menu do celular e alinhamento do título da Home

- **O botão de menu anima: três traços viram um X** (`.eco-hamburguer`, `navegacao.css`). O painel desce do botão com
  esmaecimento ao abrir e ao fechar. A entrada usa `@starting-style`; a saída usa `transition: display … allow-discrete`,
  que segura o `display: none` até a transição acabar. Navegador sem suporte troca na hora. Não há regra própria
  para movimento reduzido: a regra global do `index.css` zera a duração.
- **Na saída o cabeçalho cortava o painel.** O `overflow: visible` dependia de `[data-aberto]`, que some no começo da
  saída. O cabeçalho agora marca `data-fechando` por 400 ms (a transição dura 220 ms). O timer serve também quando
  `transitionend` não dispara, e um `data-fechando` que ficasse preso não teria efeito visível.
- **"Sabemos" parecia desalinhado do logo no celular, mas estava no mesmo eixo (centro em 182,5 px).** Era o "?"
  pendurado à direita: o conjunto título + "?" ficava 15 px à direita do logo, e é o conjunto que o olho compara.
  No celular o bloco do título reserva o espaço do botão (`pr-7`) e põe o botão dentro dele, e quem fica centrado
  é o conjunto. Lição: quando alguém diz que algo está desalinhado, medir primeiro; se a geometria estiver certa,
  procurar o que o olho está agrupando.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Fonte pequena por padrão no celular

- **No celular (< 640 px) o tamanho de fonte de partida passou a ser o pequeno** (pedido do dono), com raiz de 16 px
  em vez de 18 px. A regra está em dois lugares que precisam andar juntos: o `padrao` de `services/aparencia.ts` e
  o script do `index.html`, que aplica a aparência antes da primeira pintura.
- **Só vale para quem não tem tamanho salvo.** O `definir` grava todas as preferências de uma vez. Quem já mudou
  qualquer opção de aparência (tema, fonte…) no celular tem `tamanho: "medio"` gravado, mesmo sem ter escolhido
  tamanho, e continua no médio até trocar em Configurações. Em aberto, se incomodar: gravar só o que a pessoa mudou.
- O padrão é lido uma vez, ao carregar: girar o aparelho ou mudar a largura da janela não troca o tamanho.
- **O "?" da Home brilha no hover e no foco pelo teclado** (pedido do dono): `box-shadow` de 18 px na cor de destaque,
  como o botão do UFSCão, só com o botão habilitado (`enabled:`). O vidro do Cristal não define `box-shadow` em
  `[data-glass]`, então a classe do Tailwind basta. A borda não muda no hover: a regra do vidro fixa `border-color` e
  é mais específica que o utilitário.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Logo da Home como marca d'água (desktop)

- **Primeira tentativa recusada pelo dono:** o ladrilho do logo ampliado (11rem) atrás do título ficou pesado e
  disputou com o texto. Ele escolheu, entre cinco opções, a marca d'água.
- **A partir de 1024 px o ladrilho some e entra só a folha-rede, em SVG inline**, com 20rem e 14% de opacidade, atrás
  do bloco do título. O traço usa `currentColor`, então acompanha os temas claro e escuro sem um arquivo por tema.
  Com 9% ela quase não aparecia no fundo azul do Cristal.
- **Pilha de camadas:** a marca é `absolute -z-10` dentro do cabeçalho `isolate`, então pinta antes do texto sem
  precisar de `relative` no título e no sobretítulo, e não desce para baixo do fundo da página.
- Com `-left-20`, a folha passava da borda esquerda da tela em 1280 px. `-left-6` a deixa inteira, sem rolagem
  horizontal (`scrollWidth` = largura da janela).
- **Depois, também no celular** (pedido do dono): o ladrilho saiu de vez e a folha (11rem) fica centrada atrás do
  título. O cabeçalho ganha `py-14` para reservar a altura dela. Sem isso ela invadiria o cartão da busca: o
  cabeçalho posicionado (`relative isolate`) pinta depois de irmãos estáticos.
- Com o ladrilho fora, saíram junto `useAparencia` do componente e as regras `.intro-logo` de `index.css`
  (transição, hover e movimento reduzido) e de `cristal.css` (canto). Os arquivos `sabemos-logo*.svg` continuam,
  porque o cabeçalho das outras abas e o README usam.
- Lição: para um ornamento, vale testar a ideia num esboço antes de implementar. As cinco opções lado a lado
  resolveram em uma rodada o que a primeira implementação não resolveu.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Barra inferior centrada entre 480 e 640 px

- **Entre 480 e 640 px (celular deitado, tablet pequeno) a barra encostada à esquerda deixava um vão grande até o
  UFSCão** (relato do dono, com captura em ~607 px). A regra "barra à esquerda" usava o mesmo corte de 640 px que
  desce o UFSCão para a linha da barra, mas só é necessária quando os dois não cabem lado a lado.
- Agora são dois cortes em `navegacao.css`: abaixo de 640 px o UFSCão desce para a altura da barra; só abaixo de
  480 px a barra encosta à esquerda. Medido: 375 px, à esquerda; 480 px, centrada com 39 px até o UFSCão; 607 e
  768 px, centrada.
- Lição: um corte que resolve uma colisão deve ficar na largura em que a colisão acontece, e não herdar o corte de
  outra regra só porque as duas foram pedidas juntas.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Contraste do aviso de IA na Home

- **O aviso "O Sabemos usa inteligência artificial" ficava ilegível sobre o brilho claro do fundo do Cristal**
  (relato do dono). Era texto em `text-eco-accent` (lilás claro), em mono de .7rem e sem fundo, então o contraste
  variava com o que passava atrás e caía perto de 1:1 nas manchas claras.
- Agora vai numa pílula com o fundo do painel (`bg-eco-panel/85`, borda, `backdrop-blur-md`) e texto
  `text-slate-100`; só o ícone mantém a cor de destaque. Medido contra o fundo da pílula: 14,05:1 no tema escuro e
  13,72:1 no claro (o mínimo do WCAG AA é 4,5:1). No celular o texto quebra em duas linhas sem estourar a largura.
- Lição: texto pequeno sobre fundo com gradiente ou brilho precisa de um fundo próprio. A cor de destaque sozinha
  não garante contraste, porque o fundo muda de ponto a ponto.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Nome do eixo cortado nos rankings

- **"Ocorrências (n)" saía cortado à direita nos rankings de barras horizontais** (orientadores, autores etc.;
  relato do dono). `barrasHorizontais` (`components/ui/Chart.tsx`) punha o nome do eixo X na ponta, à direita do
  último número, com 48 px de margem. `containLabel` do ECharts reserva espaço para os rótulos dos ticks, não para
  o nome do eixo.
- Agora o nome vai centrado sob os números (`nameLocation: 'middle'`, `nameGap: 26`), e o grid ganha
  `bottom: 28` para ele. Como a função é a mesma, a correção vale para Destaques, Panorama UFSC, Panorama CAPES e o
  relatório em PDF. Conferido no Panorama UFSC: "Registros (n)" aparece inteiro.
- Lição: em ECharts, nome de eixo na ponta depende de margem fixa. Nome centrado com `nameGap` mais a margem do
  grid é o que não corta em largura nenhuma.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Cartões de temas e orientadores: rolagem e ordem das coleções

- **Com muitas coleções no recorte, cada cartão de "Trabalhos, temas e orientadores" ficava enorme** (relato do
  dono: 20 coleções viravam 20 linhas por cartão). Agora, acima de 4 coleções, a lista rola dentro do cartão
  (`max-h-[7.6rem]`, 4 linhas de 34 px com raiz de 18 px), com barra fina na cor da borda e `overscroll-y-contain`
  para a roda não arrastar a janela ao chegar ao fim.
- A lista fica dentro do `<button>` do cartão. Conferido: a roda do mouse rola a lista e não abre o dossiê. Os
  navegadores não disparam `click` ao arrastar a barra de rolagem.
- **Ordem decrescente por cartão** (pedido do dono): antes, todos os cartões listavam as coleções na mesma ordem
  (a maior do recorte primeiro), e a coleção que mais importava para o nome podia ficar escondida lá embaixo.
  Agora cada cartão ordena pela contagem daquele nome. No empate vale a ordem anterior, porque `sort` é estável.
  Conferido nos 60 cartões da aba Temas, com "racismo" e 20 coleções: todos em ordem decrescente.
- Lição: lista comparativa com ordem fixa ajuda a comparar cartões lado a lado. Quando o cartão é lido sozinho, a
  ordem pelo próprio valor é a que responde "onde isto aparece mais".
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Botões ficavam transparentes no hover

- **"Detalhes" na Home ficava quase ilegível no hover** (relato do dono, que pediu a correção para todos os botões).
  A causa estava no `.btn` (`index.css`): o hover trocava o fundo `bg-eco-panel/70` por `bg-eco-accent/[.06]`,
  quase transparente, e o texto por lilás. Sobre o brilho claro do Cristal, era texto lilás sobre quase branco.
  Medido no navegador: o fundo caía de `rgba(22,28,56,.7)` para `rgba(169,189,255,.06)`.
- Correção na origem, valendo para todo `.btn`: o fundo do painel fica, e a tinta do destaque entra por cima como
  `background-image` (gradiente de uma cor). O texto clareia (`slate-100`) em vez de ficar lilás; a borda continua
  em destaque. O mesmo padrão de trocar o fundo estava no estado selecionado (`aria-pressed`/`aria-current`) e no
  pressionado (`:active`, também em `.btn-chip`), e esses também passaram para a tinta por cima.
- Pior caso medido no hover, com o papel de parede quase branco atrás: 4,74:1 no tema escuro (o mínimo AA é 4,5) e
  11,3:1 no claro. Sobre o azul escuro: 11,0:1 e 6,4:1.
- Os outros `hover:bg-white/5` do código ficam em elementos sem fundo próprio, dentro de painéis, e não têm o
  problema.
- Lição: estado de interação deve somar uma camada ao fundo, nunca substituí-lo. Num tema translúcido, trocar o
  fundo por uma tinta fraca deixa o elemento transparente.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-14 · Verde Luminoso claro: ação em verde, não em preto

- **No Verde Luminoso com tema claro, os botões de ação (Carregar, Continuar análise, UFSCão, Fazer o tour) eram
  blocos quase pretos com texto limão** (`--eco-action: 7 17 15`). O dono achou feio. Agora a ação usa o verde do
  destaque do próprio tema (`35 110 94`), com texto cor de papel (`248 247 242`): 5,65:1, medido no navegador.
- Só mudam os tokens `--eco-action`/`--eco-on-action` de `:root[data-tema="claro"]` em `index.css`. O Cristal tem
  tokens próprios em `cristal-tokens.css` e não muda; o tema escuro do Verde também não.
- Para testar o Verde no navegador, trocar `data-look` à mão não basta: o app reaplica a aparência. É preciso gravar
  `ecograd.aparencia.v1` no localStorage e recarregar (depois, devolver o valor original).
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-15 · Sondagem do OpenAlex para publicações (artigos e congressos)

- **Contexto:** o dono pensa em trazer ao Sabemos a produção científica da UFSC além do RI (artigos, anais,
  capítulos). Foi feita só uma sondagem de leitura, com scripts fora do repositório; nenhum código mudou.
- **A UFSC no OpenAlex é `I4104125` (ROR `041akq887`)**, com cerca de 128 mil obras: 94 mil artigos, 11 mil
  trabalhos em congresso, 10 mil "dissertation", 2,8 mil capítulos; de 6,5 mil a 9,6 mil por ano desde 2019.
- **O tipo "dissertation" do OpenAlex não distingue TCC de tese.** Das 10.064 atribuídas à UFSC, 93% já estão no
  Sabemos (casadas por `identidadeObra` e pelo handle do RI), e 6.202 delas são TCCs de graduação. No sentido
  inverso, só ~7% das 50.778 teses e dissertações do RI aparecem lá com esse tipo e a afiliação UFSC. Para teses o
  RI segue como fonte; a ligação entre as bases sai pelo handle, que 98% desses registros trazem.
- **Afiliação: 200 de 200 obras de uma amostra aleatória (2015–2026) têm UFSC no texto bruto** de algum autor, sem
  confusão com UFSCar, UDESC ou IFSC. Cerca de 2,5% se ligam à UFSC só por título acadêmico ("Doutor em ... pela
  UFSC"), o que é ex-aluno e não vínculo atual; 13 de 200 trazem algum texto de afiliação sem sentido (trecho do
  resumo, códigos), sempre com outro autor confirmando.
- **Orientadores: 59 de 60 ativos do RI foram achados** com vínculo UFSC, e o primeiro resultado era a pessoa certa.
  O que faltou falhou pela ordem dos sobrenomes do RI ("Oliveira, Mauricio Roque Serva De"). Cerca de 17% têm a
  mesma pessoa dividida em vários perfis; o ORCID, presente em quase todos, serve para juntá-los. O OpenAlex não
  liga orientador a tese (97% dos registros só têm o autor): essa ligação teria de vir do RI.
- **Não medido:** o que o OpenAlex deixa de fora (revistas nacionais sem DOI, anais brasileiros). 181 de 200 obras
  da amostra tinham DOI, sinal de que esse buraco existe. A próxima medição é contra a produção intelectual dos
  dados abertos da CAPES (Sucupira), que o Sabemos já consulta para a ficha do programa.
- **API do OpenAlex sem chave:** US$ 0,10 por dia por IP, dividido com a rede toda; busca custa US$ 0,001 e
  listagem US$ 0,0001; paginação por cursor exige chave, e sem ela `page` só alcança os primeiros 10 mil resultados
  (contornado dividindo por ano). A sondagem gastou cerca de US$ 0,07. Uma coleta de verdade precisa de chave
  gratuita (US$ 1 por dia), criada pelo dono em openalex.org/settings/api.
- Lição: rótulo de tipo de obra vindo de agregador não vale como dado; conferir contra a fonte antes de usar como
  faceta, e medir sobreposição antes de prometer volume novo.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-15 · Sondagem dos dados abertos da CAPES (produção intelectual) e ADR 007

- **Contexto:** sequência da sondagem do OpenAlex. Medida a produção UFSC de 2021–24 declarada à CAPES e o
  cruzamento com o RI e o OpenAlex; o desenho ficou no [ADR 007](docs/ADR-007-PRODUCAO-INTELECTUAL.md). Scripts
  fora do repositório; nenhum código mudou.
- **O `datastore_search` do CKAN da CAPES não tem as tabelas inteiras.** Um arquivo de 645 mil linhas tinha 1.000
  no datastore; outro, 21 mil de 1,29 milhão. A consulta responde sem erro, com `total` pequeno, e parece
  completa. Só o CSV inteiro serve.
- **Os CSVs são latin-1, separados por `;`, com aspas, e têm centenas de MB.** O de anais respondeu 504 na
  primeira tentativa e veio inteiro na segunda. Ler em fluxo e filtrar `SG_ENTIDADE_ENSINO = UFSC` resolve o
  tamanho: as linhas da UFSC são cerca de 2% de cada arquivo (25.904 de 1,29 milhão nos artigos).
- **Só 22% dos artigos declarados têm DOI**, e o DOI às vezes está em `DS_URL_DOI` e não em `DS_DOI`. Casar com
  outras bases tem de usar o título normalizado também.
- **O mesmo artigo é declarado por vários programas** (4.716 de 19.863 títulos). Contar declarações infla a
  produção; a obra tem de ser deduplicada antes de qualquer número.
- **64% dos artigos da CAPES estão no OpenAlex com afiliação UFSC, só 56% dos em português.** As duas bases se
  completam; nenhuma substitui a outra.
- **O catálogo de teses da CAPES casa com o RI:** 79% pelo título, mais 16% por discente e ano (260 de 270 com
  títulos claramente parecidos; uma ou duas duvidosas). Isso dá uma ponte RI → orientador → artigos só com
  identificadores da CAPES, sem casar nomes de pessoa.
- **Campo de título com lixo:** há tese no catálogo cujo `NM_PRODUCAO` é a lista de palavras-chave
  ("MONTAJE; MODERNIDAD; ..."). Casamento por autor e ano precisa marcar `provavel`, nunca `exato`.
- Lição: API que responde sem erro pode estar respondendo com parte dos dados; conferir o `total` contra o
  arquivo de origem antes de confiar.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-15 · Coletor da CAPES (ADR 007, etapa 1)

- **Contexto:** `coleta/coletar_capes.py` baixa os CSVs da produção intelectual, dos detalhes bibliográficos,
  dos autores e do catálogo de teses, filtra a UFSC em fluxo e grava `capes/<conjunto>/*.json.gz`, com
  `capes/estado.json` guardando URL, data de modificação e SHA-256 de cada recurso. Testes em
  `coleta/test_coleta_capes.py` (20, sem rede); workflow mensal em `.github/workflows/coleta-capes.yml`.
- **Portão da etapa 1 atingido:** os 11 arquivos de 2021–24 bateram linha a linha com a sondagem (artigos
  14.815 + 11.089, anais 13.811, detalhes de artigos 25.904, teses de 2022 1.726). Cada arquivo de detalhes tem
  o mesmo número de linhas da UFSC que o de produção correspondente. 2,5 GB baixados viraram 18 MB em `capes/`.
- **A API de pacotes do CKAN também cai, não só o download.** Ela ficou mais de 120 s sem responder duas vezes
  seguidas e, um minuto depois, respondeu em 1,5 s. `obter_pacote` agora tenta de novo como o download; antes,
  um conjunto inteiro falhava sem nenhuma nova tentativa.
- **O servidor derruba conexões no meio do arquivo e às vezes estrangula a velocidade.** O catálogo de teses de
  2022 caiu duas vezes (ConnectionResetError) e a terceira tentativa levou 2 h 46 min para 463 MB, contra
  cerca de 1 min dos outros anos. O timeout de leitura por pacote não pega lentidão, só silêncio; o workflow
  tem limite de 300 minutos.
- **Programas em rede aparecem com a sigla UFSC e o código de outra instituição.** Todas as divergências entre
  sigla e código são desse tipo (PROFBIO 32001010…, PROFNIT, PROFLETRAS, PROFHISTÓRIA, PROFMAT, o multicêntrico
  de Ciências Fisiológicas): de 34 a 549 linhas por arquivo, nenhuma no sentido contrário. Filtrar só pelo
  prefixo 41001010 perderia essa produção; na ponte com o RI (etapa 2), esses programas não casam pelo código.
- **Testes:** um `dormir=time.sleep` como valor padrão é avaliado na definição da função, e o `mock.patch` de
  `time.sleep` não o alcança (o teste esperou 90 s de verdade). Resolver na chamada (`dormir or time.sleep`).
  E o gzip grava o nome do arquivo no cabeçalho: com o `.parcial` temporário, a mesma origem dava bytes
  diferentes; `filename=''` resolve.
- **Console do Windows:** `print` com seta (↓) quebra em cp1252 fora do terminal UTF-8; os marcadores de
  progresso ficaram em ASCII.
- Lição: conferir a contagem de cada arquivo contra um número medido antes, e não só a ausência de erro.
- Dependências novas: nenhuma (`requests` já estava em `coleta/requirements.txt`). Tabelas novas: nenhuma.
  Migrations novas: nenhuma.

## 2026-12-15 · Ponte das teses CAPES x RI (ADR 007, etapa 2)

- **Contexto:** `ecograd-web/scripts/capes-ponte.mjs` (`npm run capes:ponte`) liga o catálogo de teses da CAPES ao
  RI obra a obra. Só 2021–24, porque os catálogos de 2017–20 ainda não chegaram; o script lê qualquer pasta
  `capes/teses-*` e os inclui sozinho. Testes em `tests/capes-ponte.test.mjs` (`npm run test:ponte`).
- **Resultado em 7.117 teses:** 5.786 `exato` (81,3%), 1.056 `provavel` (14,8%), 275 sem par (3,9%).
- **`identidadeObra` não ignora pontuação.** Sozinha, casa 66% das teses de 2022, e não os 79% do ADR. O número da
  sondagem só se repete ignorando também a pontuação. E a CAPES publica espaço no meio da palavra e palavras
  coladas ("CA RTAS", "NAFACILITAÇÃO"), então a segunda chave junta tudo. A função do projeto não mudou: ela é a
  identidade do índice, e mexer nela trocaria os ids dos documentos.
- **O ano do RI nem sempre é o ano-base da CAPES:** difere em 453 das 5.786 teses que casam pelo título. Exigir o
  mesmo ano perderia 111 pares por discente. O ano vizinho só vale com o mesmo nível e apoio do orientador ou do
  título, porque quem termina o mestrado num ano e o doutorado em outro tem duas teses no RI.
- **Em 115 pares o orientador da CAPES não é o do RI** (97 deles `exato`): troca de orientador, coorientação ou
  trabalho em dupla, em que cada autor tem o seu. Na etapa 4, a página do orientador só pode usar pares com
  `orientador_confere`; casar a tese não basta para atribuir a produção à pessoa.
- **Sete teses do RI recebem dois registros da CAPES:** trabalho em dupla (um registro por discente) ou o mesmo
  declarado duas vezes. A tabela `ponte_tese_ri` tem de aceitar vários registros da CAPES por tese.
- **Há título que não é título no catálogo:** palavras-chave, o nome da discente, "A SUBSTITUIR", um recado da banca.
- **Em aberto:** a conferência humana da planilha (nenhum caso conferido ainda) e os catálogos de 2017–20. Dos 209
  sem discente no RI, cerca de 39 têm título parecido e autor com outro sobrenome (nome de casada); ficaram
  fora porque nenhuma regra do ADR os cobre. Psicologia e Direito concentram os que parecem faltar no RI.
- Lição: um percentual de sondagem só vale com a regra exata que o produziu; registrar a normalização junto do
  número.
- Dependências novas: nenhuma (`papaparse` já era do projeto). Tabelas novas: nenhuma. Migrations novas: nenhuma.
- **Refeita em 15/12/2026 com o lote `2026-12-14T235551Z` vindo da `main`:** contagens iguais (o lote traz 2 itens de
  pós-graduação e 400 TCCs). A coleta da CAPES de 2017–20 ainda rodava no GitHub.

## 2026-12-15 · Título da Home no celular, hover da marca e favicon por estilo

- **"Sabemos" no celular ficava menor que "Ecologia do Conhecimento · UFSC"** (pedido do dono). Agora tem 4,8rem,
  76,8 px em 375 px de largura, e passa da largura do sobretítulo nessa tela. O `!` vence
  `#conteudo-principal h1`. O sobretítulo em 320 px, ou com a fonte média ou grande, ainda pode ser mais largo, mas
  nunca mais alto.
- **O nome quebrava em duas linhas com `vw`.** `100vw` inclui a barra de rolagem (10 px), e em 320 px ou com a fonte
  grande isso bastava para o "s" cair. Com `cqw` (o cabeçalho da Home é o contêiner) o limite é o espaço que existe
  de fato. Conferido em 320 e 375 px, com raiz de 16 a 22 px: uma linha, sem rolagem lateral.
- **Hover da marca no cabeçalho** (pedido do dono, no lugar da inclinação com fundo): a seiva sobe pela folha-rede,
  acende ramos e nós, e o nó da ponta irradia; um reflexo atravessa o nome. Estilo em `src/estilos/marca.css`, sobre
  uma camada SVG (`Seiva`) acima do `<img>`, que nunca some. Vale também no foco por teclado. No movimento
  reduzido, a folha acende de uma vez. As coordenadas repetem as de `sabemos-logo*.svg`: se o logo mudar, muda
  também a camada.
- **O favicon segue o estilo:** `favicon*.svg/png` no Cristal e `favicon*-verde` no Verde Luminoso. O script do
  `index.html` troca antes da pintura, e `aparencia.ts` troca ao mudar a escolha. Os verdes são os de antes do
  Cristal, recuperados do git. O ícone da tela de início do celular (`apple-touch-icon`) continua o do Cristal: o
  sistema o copia ao instalar e não aceita troca.
- Para ver quadros de uma animação de hover no navegador: pausar `el.getAnimations({ subtree: true })` no
  `pointerenter` e ajustar `currentTime`. A captura depois do hover chega sempre com a animação terminada.
- Lição: ao dimensionar texto pela tela, testar com barra de rolagem e com a fonte grande, não só na largura.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · Primeira coleta da CAPES de 2017–20 terminou com uma falha

- **Contexto:** execução manual `49670316153` do workflow `coleta-capes.yml` (15/12, 23h06 UTC). Gravou 28 arquivos e
  fez push na `main` (`382dcce`), mas o catálogo de teses de 2019 (`br-capes-btd-2019-2025-04-29.csv`) falhou nas três
  tentativas: duas conexões derrubadas antes do primeiro byte e um `IncompleteRead` com 5.717 bytes lidos. O job
  terminou vermelho de propósito, pelo passo "Sinalizar falha de coleta".
- **O estado salvo deixa a falha para a próxima execução.** `capes/estado.json` na `main` tem 3 dos 4 recursos de
  `teses-2017a2020`; rodar de novo com `somente: teses-2017a2020` baixa só o de 2019 (os outros saem como "sem
  mudança"). Até lá, a ponte CAPES x RI (`capes:ponte`) não tem as teses de 2019.
- **Ponto de atenção: a execução levou 4 h 12 min do limite de 5 h.** Só o catálogo de 2020 levou 46 min (436 MB,
  2.790 s); o de 2022, na etapa 1, levou 2 h 46 min. Uma coleta completa com `forcar` pode estourar o limite: nesse
  caso, rodar por conjunto (`somente`).
- **Os dados da coleta entram na `main`, não na `dev`.** A `dev` precisa de um merge da `main` para ver `capes/`
  atualizado.
- **O servidor da CAPES ignora `Range`:** um pedido de 100 bytes recebeu `200` com o arquivo inteiro, sem
  `Accept-Ranges`. Não há como retomar um download cortado; só recomeçar.
- **Mudanças no coletor:** as esperas entre tentativas agora são 30 s, 1, 3 e 5 min (5 tentativas, antes 3 com 30 e
  60 s); o que ainda falhar ganha uma segunda passada no fim da coleta, depois de 5 min. Erro de formato não é
  repetido. E `--prazo` (210 min no workflow, de 300) para de começar downloads a tempo de salvar: se o GitHub
  cancelar o job pelo timeout, o passo "Salvar no repositório" não roda e tudo o que foi baixado se perde.
- Lição: com limite de tempo no job e gravação só no fim, mais tentativas exigem um prazo interno.

## 2026-12-16 · Janela do UFSCão sem cabeçalho quando o índice não está no ar

- **Relato do dono:** com o aviso "O UFSCão precisa do índice do acervo…", a janela flutuante ficava sem os botões
  de tela cheia e de fechar (só o Esc fechava). O `PainelAcervo` de `ConsultorIA.tsx` não tem cabeçalho próprio: quem
  monta tela cheia e Fechar é o `UFSCaoAcervo`. E o ramo sem índice (ou no modo "sem IA") saía mais cedo, antes do
  cabeçalho.
- **Correção:** o cabeçalho virou uma função local, `cabecalho(subtitulo, acoes)`, usada pelos dois ramos. No ramo sem
  índice o subtítulo é "Respostas do catálogo, sem IA", sem Limpar nem Provedor; a janela do retrato também passou a
  ser montada ali. Conferido no navegador local (onde o índice não está configurado): expandir, restaurar e fechar.
- Lição: quando o contêiner delega o cabeçalho ao filho, todo retorno antecipado do filho também precisa dele.
- No `npm run dev`, `/.netlify/functions/ia-cortesia` responde 500 (as funções do Netlify não rodam no Vite). A tela
  trata o erro e só não oferece a cortesia: não é regressão.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · Ponte das teses refeita com os catálogos de 2017–20 (ADR 007, etapa 2)

- **Contexto:** os catálogos de 2017 a 2020 entraram pela coleta da CAPES (`e0a0bc8`, na `main` e na `dev`). O
  `npm run capes:ponte` os incluiu sem mudança no script.
- **2021–24 não mudou:** 7.117 teses, 5.786 `exato`, 1.056 `provavel`, 275 sem par, os mesmos números de 15/12. A
  regra é a mesma, e um ano não interfere no outro.
- **2017–20 casa melhor:** 7.800 teses, 83,1% `exato`, 15,7% `provavel` e só 1,2% sem par, contra 3,9% em 2021–24.
  Os sem par crescem nos anos recentes (2023: 90; 2024: 101), cerca de 70% deles por discente ausente no RI:
  provavelmente teses que ainda não chegaram ao repositório (não conferido).
- **O orientador difere mais nos anos antigos:** 56 pares em 2017, contra 21 em 2021. Mais tempo para trocar de
  orientador ou para o RI registrar outro nome. Reforça a regra da etapa 4: só `orientador_confere` vai para a
  página do orientador.
- **A planilha de conferência foi refeita, não ampliada.** O sorteio usa o hash do id da CAPES sobre todos os
  prováveis, então os 100 sorteados agora se espalham pelos oito anos (51 de 2021–24), e os suspeitos passaram de
  91 para 197. Nada se perdeu porque nenhuma linha tinha decisão. Depois que a conferência começar, uma linha
  decidida continua na planilha (grupo `anterior`) mesmo que saia do sorteio.
- Lição: refazer uma amostra antes de alguém decidir sobre ela é de graça; depois, ela tem de crescer sem
  trocar o que já foi conferido. O script já trata isso.
- **Página de conferência (`npm run capes:conferir`):** `scripts/capes-conferir.mjs` (servidor `node:http`, só em
  127.0.0.1:5180) e `scripts/capes-conferir.html`. Grava `decisao` e `observacao` no próprio CSV, relendo o arquivo
  antes de cada gravação, com escrita atômica (`.parcial` e `rename`). O `Papa.unparse` com `fields` e `data`
  reproduz byte a byte o que o `capes-ponte` grava: um teste lê e regrava a planilha real e compara. Testado no
  navegador com o CSV real: decidir, observar, limpar; no fim o `git diff` voltou vazio.
- **Proteções do servidor local:** responde só ao `Host` 127.0.0.1/localhost da própria porta (contra DNS
  rebinding), recusa `Origin` de fora e exige `Content-Type: application/json`, o que força um preflight de CORS
  que nunca é liberado. Os textos vêm da CAPES e do RI: a página monta tudo com `textContent`, nunca `innerHTML`.
- **No celular, duas colunas com `overflow-wrap: anywhere` quebravam palavras no meio** ("MODELAG EM"). Abaixo de
  640 px a tabela vira blocos, com CAPES sobre RI, e o rótulo vem de `data-fonte`.
- Se o Excel estiver com a planilha aberta, ele trava o arquivo no Windows e a gravação falha com erro na tela (não
  testado aqui).
- **Conferência feita pelo dono (138 casos, todos suspeitos):** 126 `mesma`, 12 `duvida`, 0 `outra`. A regra do
  `provavel` (mesmo discente e ano) não errou nenhum par, nem nos casos de título traduzido ou reescrito. O que
  gera dúvida é o orientador diferente (7 de 15 casos com essa divergência), não o título. Reforça a regra da
  etapa 4: casar a tese não basta para pôr a produção na página do orientador.
- **A conferência seguiu a ordem da planilha**, que começa pelos suspeitos de título menos parecido, e os 100
  sorteados ficaram sem nenhuma decisão. O placar da porta conta qualquer grupo, então ela passou sem medir o erro
  dos casos comuns. Lição: se uma porta depende de dois grupos com papéis diferentes, a planilha (ou a página)
  precisa intercalá-los, ou a porta precisa contar cada grupo.
- `capes:ponte` relido depois da conferência: a planilha saiu idêntica byte a byte (conferido com `cmp`).
- Dependências novas: nenhuma (`papaparse` já era do projeto). Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · Produção da CAPES: esquema e derivação (ADR 007, etapa 3)

- **`indice/producao.sql` e `npm run indice:producao`** (`scripts/indice-producao.mjs`). A derivação lê `capes/` e
  as bases do RI e grava seis CSV em `indice-out/`: 81.850 obras, 99.229 declarações, 324.242 autores, 9.097
  vínculos produção–tese e os 14.545 pares da ponte. Roda em ~35 s.
- **No arquivo de livros, `NM_TITULO` é o título do livro e `NM_PRODUCAO` o do capítulo.** O tipo sai de
  `DS_TIPO_CONTRIBUICAO`: `OBRA COMPLETA` é livro; capítulo, prefácio, apresentação e verbete são `capitulo`
  (14.701 declarações). Os capítulos já estavam coletados, dentro dos livros.
- **O coletor não normaliza o DOI**, ao contrário do que o ADR dizia. A derivação tira o DOI de `DS_DOI` e, se ele
  falta, de `DS_URL_DOI`, que às vezes vem como `HTTP://DX.DOI.ORG/...` em maiúsculas.
- **Título genérico juntava obras diferentes.** Sem DOI, "Apresentação" de 7 revistas virava uma obra só, com 11
  declarações. Agora o artigo sem DOI leva o ISSN na chave, e o capítulo leva o título do livro. Custo: o mesmo
  artigo declarado com ISSN diferente (impresso e eletrônico) fica em duas obras (+431 obras).
  Lição: chave de identidade por título precisa de um teste com os títulos mais repetidos do próprio dado.
- **Medido num Postgres local descartável:** o SQL aplica duas vezes sem erro e os seis CSV entram pelo `COPY`.
  Com a chave por extenso (título inteiro) como id da obra, o conjunto ocupava 170 MB; com 16 hex do SHA-256
  da chave, 132 MB. A derivação para se dois ids colidirem.
- **Substituição de texto por Python em heredoc estragou uma regex:** `\b` virou o caractere de controle
  backspace dentro do `.mjs`, e o ISSN nunca casava, sem erro nenhum. Lição: regex em código se edita com o
  editor, não por script de substituição.
- **`ponte_tese_ri.csv` mudou de dono.** O `capes:ponte` gravava a ponte com cabeçalho e vazio como texto
  vazio, que o `COPY` do carregador (sem cabeçalho, `\N` para NULL) recusaria. Agora só `indice:producao` grava a
  tabela; o `capes:ponte` cuida da planilha de conferência.
- Falta para fechar a etapa: carregar as tabelas em `indice-carregar` (opcional até `producao.sql` ser aplicado,
  como no recorte e na busca), estender `indice-conferir` e o workflow, e medir o espaço livre no Supabase antes.
- Dependências novas: nenhuma. Tabelas novas: `producao_obra`, `producao_declaracao`, `producao_autor`,
  `producao_vinculo_tese`, `ponte_tese_ri` e `producao_meta`, em `indice/producao.sql`, ainda não aplicadas no
  Supabase. Migrations novas: nenhuma além desse arquivo.

## 2026-12-16 · Carga e conferência da produção da CAPES (ADR 007, etapa 3)

- **As seis tabelas entram nas duas cargas só se `indice/producao.sql` estiver aplicado**, como o recorte e a
  busca, e o workflow do índice roda `indice:producao` antes da carga. A conferência ficou num módulo à parte
  (`scripts/indice-conferir-producao.mjs`), que recebe um cliente `pg`: deu para testá-la num Postgres local
  sem pgvector, só com as tabelas da produção, `documento` e `indice_meta` reais. Pegou os três defeitos
  plantados (autor a menos, lotes diferentes, documento faltando) e o carimbo vazio.
- **Bug antigo na carga por HTTPS:** `converter` comparava o valor com `'\N'`, que em JavaScript é só `'N'`.
  O NULL do CSV nunca era reconhecido: coluna inteira vazia derrubava a carga, e texto vazio (um resumo que
  não existe, por exemplo) entrava como a string `\N`. Toda carga feita por HTTPS até hoje pode ter `\N` no
  lugar de NULL em colunas de texto; a do workflow usa `COPY` e não tem o problema. Achado pela simulação
  (`INDICE_SIMULAR=1`), que só agora passou por uma coluna inteira com NULL.
  Lição: escape em string de JavaScript é o mesmo erro do `\b` no Python; a simulação de carga deve cobrir
  NULL em toda coluna tipada.
- Na mesma simulação, sem chave, `replaceAll('', '<chave>')` intercalava `<chave>` entre todas as letras do erro.
- **Similaridade de trigrama (`%`) com o título inteiro leva ~1 s** (título longo tem trigramas demais, e com
  o valor vindo de subconsulta o plano vira varredura). Um trecho de três palavras com `ilike` usa o índice e
  responde em 47 ms. Para a etapa 4: buscar por trecho, nunca por similaridade do título inteiro, por causa do
  limite de 3 s do papel `anon`.
- Dependências novas: nenhuma. Tabelas novas: nenhuma além das seis de `producao.sql`, ainda não aplicadas no
  Supabase. Migrations novas: nenhuma.
- **`producao.sql` aplicado no Supabase** (projeto `ecograd-indice`, migração `adr007_producao_capes`), depois
  de medir o banco: 1,97 GB no plano Pro, que inclui 8 GB de disco. As seis tabelas nasceram vazias, com RLS,
  a política `leitura_publica` e os índices; os avisos de segurança do Supabase não acusaram nada novo (os 13
  que aparecem são antigos: funções sem `search_path` fixo e `pg_trgm`/`unaccent` no esquema `public`). A
  carga troca as tabelas dentro de uma transação, então o disco chega perto do dobro por alguns minutos
  (estimativa, ~4,3 GB). A medição também confirmou que nenhuma carga por HTTPS deixou `\N` no banco.
- **Primeira carga da produção (workflow do índice disparado à mão, execução 49801146913):** tudo verde. A
  derivação no runner deu os mesmos números da máquina local; o COPY das seis tabelas levou ~11 s e o índice de
  trigramas, 3,4 s. `indice-conferir` aprovou contagens, carimbo (mesma base que `indice_meta`), a cadeia
  ponte → vínculo → declaração (3.589 teses, 163 ms) e a busca no título (163 ms). As tabelas ocupam 127 MB e o
  banco foi a 2,1 GB.

## 2026-12-16 · Produção da CAPES na página da tese (ADR 007, etapa 4)

- **Uma chamada só por tese:** `producao_da_tese(tese_url)` vai da URL do RI à ponte, aos vínculos, às
  declarações e às obras, e devolve o carimbo de `producao_meta` junto. Leva 10–30 ms no Postgres local, a
  tese com mais produção tem 59 obras (média 2,1). O navegador só mostra se `sha256_pos` e `sha256_lotes`
  baterem com o `manifest.json`; aqui `sha256_lotes` nulo **não** confere, porque a produção já nasceu com a
  coluna (o índice antigo aceita nulo por compatibilidade).
- **Falha não é ausência.** Índice fora do ar ou de outra versão diz "não foi possível consultar", nunca "sem
  produção"; tese sem par na ponte e tese sem obras têm frases próprias.
- **O nome do programa vem da própria CAPES** (`NM_PROGRAMA_IES` e `NM_PROGRAMA`, o do ano-base mais recente),
  numa tabela nova, `producao_programa` (86 linhas). A derivação para se algum código ficar sem nome. Ela fica
  fora do carimbo, mas as duas cargas recusam um banco que tem a produção sem ela: aplicar `producao.sql` de
  novo **antes** da próxima carga.
- **Pares em `duvida` aparecem**, com o aviso de que a ligação foi conferida à mão e ficou em dúvida. Só
  `outra` tira o par (decisão da etapa 2).
- **Atrás de `VITE_PRODUCAO_CAPES=1`, desligada por padrão.** Ligar antes de aplicar a função no Supabase faria
  toda página de tese dizer que não conseguiu consultar.
- A produção de egressos é ligada à tese anos depois (tese de 2017, artigos de 2023): é a CAPES que liga, e a
  procedência de cada obra mostra o ano-base.
- Verificação no navegador sem a função em produção: `.env.development.local` (ignorado pelo git) com a flag,
  e a chamada respondida na página com a saída real do Postgres local. O axe deu zero violações no bloco, com o
  botão de mostrar todas aberto, e nos estados do `medir-desempenho`.
- `node` com `str.replace` de várias linhas falha em arquivo CRLF (`VisaoEntidade.tsx`, `.env.example`): para
  trecho de mais de uma linha, o editor. E o Vite do projeto escuta só em 127.0.0.1: `curl localhost` cai no
  IPv6 e parece servidor fora do ar (a causa é a da entrada do `netlify:dev`).
- Dependências novas: nenhuma. Tabela nova: `producao_programa`; função nova: `producao_da_tese`, ambas em
  `indice/producao.sql`. Migration nova: `adr007_producao_da_tese`.
- **Aplicado no Supabase no mesmo dia**, só com o que era novo (o resto do arquivo já estava lá, idêntico).
  O workflow não podia recarregar: ele roda o código publicado, que ainda não grava `producao_programa`. Os 86
  nomes entraram por `insert ... on conflict`, a partir da derivação local, depois de conferir que os três
  hashes (`sha256_capes`, `sha256_pos`, `sha256_lotes`) eram os de `producao_meta`. Testado como `anon` e pela
  API pública: 0,2 s por tese, 1,3 s na primeira chamada. Os avisos de segurança seguem os 13 antigos.
  Lição: mudança que acrescenta tabela à carga precisa do código publicado antes de o workflow servir para
  recarregar; até lá, carga à mão conferida pelo carimbo.
- **O site não está mais no Netlify: está no Cloudflare** (Worker `sabemos` com arquivos estáticos, desde
  14/12/2026, entrada daquele dia). Nesta sessão a flag foi indicada "na Netlify" por engano; o dono corrigiu.
  O build é do **Workers Builds**: cada push na `main` roda `npm run build` e `npx wrangler deploy` em
  `/ecograd-web`. As `VITE_*` entram no pacote na hora do build, então ficam nas **variáveis de build do
  gatilho** (Workers Builds), não nas variáveis do Worker nem em `wrangler secret`. Nenhuma das duas mudaria o
  site. `VITE_PRODUCAO_CAPES=1` entrou lá antes do merge, para o build do merge já sair com ela.
  Lição: antes de falar de deploy, conferir `ecograd-web/wrangler.jsonc` e o gatilho de build; o `netlify.toml` da
  raiz ainda está no repositório, mas não publica nada; já `ecograd-web/netlify/functions/` continua em uso,
  importado pelo Worker (`worker/index.ts`).
- **Repositório desligado do Netlify (16/12/2026, a pedido do dono).** O site `ecograd` do Netlify continuava
  ligado a `GSimas/Sabemos` e abria verificações de "deploy preview" em todo PR (ficaram pendentes no #37).
  Desligado em *Project configuration → Developer settings → Repository → Manage repository → Unlink*. O
  Netlify avisa que apaga deploy keys e build hooks e volta as configurações de build ao padrão; antes de
  confirmar, conferido que nenhum workflow, segredo ou script do repositório usa hook ou chave do Netlify. O
  site não sai do ar: `ecograd.gustavosimas.com` segue no último deploy (responde 301). O app do Netlify
  continua instalado na conta do GitHub; para tirá-lo de vez, é nas configurações do GitHub.
  O conector do Netlify não tem operação de desligar repositório; foi pela tela, com o dono logado. A tela de
  configurações esconde o menu numa janela estreita: abrir com largura de desktop.

## 2026-12-16 · Produção da CAPES na página do orientador (ADR 007, etapa 4)

- **`orientador_confere` não serve para a página do orientador.** Ele aceita que o orientador da CAPES seja um
  dos coorientadores do RI, o que é bom para confirmar a ponte e ruim para atribuir produção: as teses de
  "Melo, Claudio" levavam também à produção de outra pessoa, coorientada por ele. Medido: 82 pares
  confirmados só por coorientador (74 na carga final). Com a coluna nova `orientador_principal_confere`, os
  nomes que pareciam ter 2 ou 3 pessoas na CAPES (49) passaram a ter uma só.
  Lição: uma regra de ligação feita para um uso (confirmar o par) não vale automaticamente para outro (atribuir
  a uma pessoa); medir quem cai em cada caso antes de reaproveitar.
- Contagem de CSV com `split(',')` deu números absurdos (1.035 nomes com uma pessoa em vez de 1.899): títulos
  com vírgula deslocam as colunas. Para conferir a carga, ler com aspas ou consultar o banco.
- A autoria vinha da primeira declaração (menor id), que às vezes é a de menos autores: a mesma obra declarada
  por quatro programas aparecia só com a docente. Para a pessoa, a autoria é a da declaração com mais autores
  (os papéis são os daquele programa).
- `npm run test:all` falha com `EPERM` ao renomear `public/data/manifest.json` enquanto o Vite está no ar:
  parar o servidor de desenvolvimento antes da suíte.
- Coluna nova numa tabela que a carga enche: `alter table ... add column if not exists ... default false` no
  `producao.sql`, para um banco antigo não quebrar, e o `indice-conferir-producao` reprova se nenhuma linha
  estiver verdadeira (carga feita antes da coluna existir).
- Dependências novas: nenhuma. Tabela nova: nenhuma; coluna nova `ponte_tese_ri.orientador_principal_confere`;
  função nova `producao_do_orientador`, ambas em `indice/producao.sql`. Migration nova:
  `adr007_producao_do_orientador`.
- **Aplicado no Supabase no mesmo dia, sem recarga.** A coluna nova é derivável das que já estavam lá
  (`orientador_confere` menos 82 pares), então bastou um `update` com a lista curta, em vez de reenviar as
  14.545 linhas. Antes, conferido que a ponte do Supabase era a local (md5 das colunas, ordenado); dentro da
  transação, um `do` que lança exceção se o md5 da coluna nova não for o local, para não gravar nada errado.
  Lição: quando a coluna nova é função das antigas, mandar só a diferença e conferir por hash na mesma
  transação. Atenção: até o merge, uma recarga pelo workflow (código da `main`) zera a coluna.

## 2026-12-16 · Filtro por tipo de obra na produção da CAPES (ADR 007, etapa 4)

- Os blocos de produção tinham `aria-live="polite"` em volta de tudo, para anunciar o fim da consulta. Com o
  filtro, trocar o tipo substituiria a lista inteira dentro da região viva, e o leitor de tela leria dezenas de
  obras. Solução: `aria-live="off"` na lista (uma região aninhada manda na sua subárvore) e uma linha
  `sr-only` dentro do grupo de botões com o que a lista mostra. O "mostrar mais" já tinha o mesmo problema e
  ficou resolvido junto.
  Lição: antes de pôr conteúdo que muda dentro de uma região `aria-live`, ver o que será lido a cada mudança.
- Contagem por tipo, resumo em palavras e filtro foram para `producao-tese.ts` (`contarPorTipo`,
  `resumoPorTipo`, `filtrarPorTipo`, `anuncioDoFiltro`), em vez de repetidos nos dois componentes.
- Dependências novas: nenhuma. Tabelas, funções e migrations novas: nenhuma.

## 2026-12-16 · Proposta coleção → programa da CAPES (ADR 007, etapa 4)

- Antes de propor ligação de coleção a programa, ler `docs/VINCULOS-CAPES.md`: o projeto já proíbe gerar
  `vinculos-capes.json` por pontuação. A proposta pelas teses foi feita como sugestão separada, em planilha
  de decisão, e o vínculo documentado existente serviu de teste (saiu igual).
- O dado é muito mais limpo do que se esperava: 99 coleções com teses ligadas, todas com pelo menos 95% num
  só programa. Ele resolve casos que o nome não resolve (Direito acadêmico 11P1 e profissional 158P2, ambos
  "DIREITO" na CAPES) e mostra renomeações (Sociologia Política → Sociologia e Ciência Política).
- A base sem os lotes da coleta tem 129 coleções; com eles, 128 (saem três que não são de teses, entram
  "Saúde da Família", com um registro de 2026, e uma de vídeos). Contar coleções sempre com
  `aplicarColetas`, como a ponte faz; sem isso, 51 pares da ponte ficavam sem coleção.
- Programa em rede (PROFMAT, PROFBIO, PROFNIT...) tem código de outra instituição, mas a coleta só guarda
  linhas da UFSC: a produção desses códigos é a que a UFSC declarou como polo.
- Dependências novas: nenhuma (`papaparse` já era usado). Tabelas, funções e migrations novas: nenhuma.
  Script novo `capes:programas`; teste `test:programas`.

## 2026-12-16 · Produção do programa na página das coleções (ADR 007, etapa 4)

- Regra decidida pelo dono: a ligação pelas teses, aprovada linha a linha, pode levar à produção declarada do
  programa, dita como tal na tela; não dá nota nem ficha e não entra em `vinculos-capes.json`.
- Medir antes de desenhar: um programa chega a 4.128 obras, então a lista veio paginada e filtrada no banco,
  e não inteira como na tese e no orientador. Calcular a autoria mais completa só para as 20 da página levou a
  função de 308 para 124 ms (15 ms com cache quente).
- Ordenar por título põe primeiro os que começam com aspas ou "?". Ordenar pelo título sem a pontuação do
  começo (`regexp_replace(titulo, '^[^[:alnum:]]+', '')`).
- `useInfiniteQuery` com chave por filtro: se a consulta de um tipo falha, os dados somem e, com eles, o
  filtro, e quem lê fica preso. Os totais não dependem do filtro: lidos do cache de qualquer filtro já
  consultado (`getQueriesData`), o filtro fica, e o erro aparece só no lugar da lista, com "Tentar novamente".
  Guardar o resumo num `useState` dentro de `queryFn` não basta: com dado em cache, `queryFn` não roda.
- Para testar o bloco sem decisão na planilha, gravei 3 ligações temporárias no JSON e o restaurei com
  `npm run capes:programas` (que o refaz a partir das decisões). O JSON publicado continua vazio até a decisão.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Função nova `producao_do_programa`, aplicada no
  Supabase com ok do dono (migration `adr007_producao_do_programa`); advisors com os mesmos 13 avisos antigos.
- A página 3 dos livros do Direito deu md5 diferente entre o banco local e o Supabase: o local usa collation
  `C` (ordem de bytes) e o Supabase `en_US.UTF-8`, que põe "COLEÇÃO" antes de "COLETÂNEA". As mesmas 20 obras,
  em ordem diferente. Lição: comparar páginas ordenadas por texto entre bancos só vale com a mesma collation;
  para conferir, comparar o conjunto (ids) ou os totais, não o md5 da página.

## 2026-12-16 · Teste das telas de produção da CAPES no navegador (ADR 007, etapa 4)

- **Contexto:** as três telas testadas em dev contra o Supabase, com a coleção de Ciência e Engenharia de Materiais
  e uma ligação temporária em `programas-pelas-teses.json` (restaurado). Totais da tela iguais aos do banco (tese 7,
  orientador 265, programa 1.267 obras); estados de dúvida, glosa, sem ponte e sem obras certos; axe sem violações.
- **Corrigido: na tese e no orientador, uma falha momentânea ficava na tela até recarregar a página.** A consulta
  devolvia `{ ok: false }` em vez de lançar, e o React Query guardava isso como sucesso (`staleTime: Infinity`,
  `gcTime` de 24 h). Agora as duas lançam, como o bloco do programa, e as três usam o mesmo botão `TentarNovamente`.
  Conferido no navegador com 500 simulado: recupera pelo botão e também ao reabrir a tese ou o orientador.
  Lição: em `queryFn`, falha tem de ser exceção; devolvida como dado, ela vai para o cache.
- **Corrigido, anterior a esta entrega: com um dossiê aberto, a busca do Motor perdia letras** (ver a seção seguinte).
- Corrigidos também: "tese de ..." em dissertação (a RPC não devolve o nível, então o texto diz "trabalho de ...");
  "Mostrar mais 11 das 11 obras restantes" (`rotuloMostrarMais`, agora um só para orientador e programa); e o texto
  para leitor de tela, que dizia "Mostrando 31 capítulos" com 20 na lista e agora diz "Filtro: 31 capítulos de ...".
- A CAPES publica DOI errado: `10.3390/min1309115` responde 404 no doi.org. O link sai como foi declarado.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · Busca do Motor que perdia letras e as 89 ligações aceitas

- **Duas causas para o mesmo sintoma**, as duas só com um dossiê aberto. (1) A primeira tecla limpa `buscaTermo`, isso
  é uma visita nova, e `useNavigationPosition` levava o foco do campo para o painel. Agora, em visita nova sem termo,
  o foco fica no campo de quem digita; escolher um item ainda leva ao painel. (2) Num dossiê aberto por link de outra
  categoria (pessoa → trabalho), limpar o termo devolvia a categoria antiga, a `key` do `SelectBusca` mudava e o campo
  era recriado, perdendo todas as letras. Editar o campo agora fixa a categoria que está na tela.
  Lição: depois da primeira correção, testar o mesmo gesto por outro caminho de chegada; a segunda só apareceu assim.
- Testar digitação com teclas reais, uma a uma: preencher `value` por script não reproduz perda de foco.
- **Planilha coleção → programa:** o dono aceitou as 89 sugestões "aceitar" (89 coleções, 76 programas). As 10 "conferir"
  seguem sem decisão, e as 29 sem dados não têm o que decidir. `capes:programas` lê `indice-out/`, que não vai para o
  git: rodar antes `npm run indice:producao` (10 s).
- **Chave do OpenAlex é gratuita** e sem cartão: US$ 1 de uso por dia (sem chave, US$ 0,10). Desde
  16/12/2026 a renovação é num horário fixo de cada conta, não mais à meia-noite UTC: ler `resets_at` em `/rate-limit`.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · Medição do OpenAlex para a etapa 5 e animação da troca de tipo (ADR 007)

- **Contexto:** só leitura, com a chave do dono, sem tocar no banco; scripts fora do repositório. Custo: cerca de
  US$ 0,07. Lidas as 12.204 obras com DOI e as 57.186 obras da UFSC de 2017 a 2024 no OpenAlex.
- **Por DOI:** 11.558 achadas (94,7%). Em 637 (5,5%) o título não bate, e quase sempre é o mesmo artigo noutro idioma:
  dois autores em comum confirmam 540. Nas que não confirmam há DOI de outro trabalho e DOI da revista. Regra para a
  etapa 5: DOI declarado só vale se o título bate **ou** dois autores coincidem; DOI sozinho não basta.
- **Entre as 10.921 com título igual ou parecido:** 74,8% têm resumo, 89,1% têm alguma citação, 70% são de acesso aberto.
- **Sem DOI, por título igual e ano vizinho (até 1):** 61,5% dos artigos (16.877), 13,8% dos anais, 8,1% dos capítulos e
  3,1% dos livros. Somando as duas vias, cerca de 71% dos artigos. Precisão medida depois, na
  seção seguinte: 99,8% com as regras de autor, tipo e ISSN.
- **Fora da CAPES:** até 26.321 obras da UFSC. É teto, e não contagem: inclui 2.661 "dissertation" e títulos traduzidos
  que não casaram.
- Filtro `doi:a|b|c` do OpenAlex: DOI com `:`, `,` ou `|` derruba o lote inteiro com erro 400. Buscar esses um a um
  (grátis). Baixar a lista da UFSC por cursor sai por US$ 0,06; buscar título a título custaria 1.000 vezes mais por obra.
- **Troca de tipo na produção declarada:** reusa `eco-step-content` com `key`. No programa a `key` vem do tipo que
  chegou junto com os dados, e não do botão: com `keepPreviousData`, a `key` do botão animaria a lista antiga.
- Evento `animationstart` falha no painel do navegador; para conferir animação, ler `getAnimations()` na montagem.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-16 · OpenAlex nas obras declaradas (ADR 007, etapa 5, primeira parte)

- **Gabarito que já existe:** para medir a ligação por título, tirei o DOI das 11.508 obras de DOI confirmado e comparei o
  par achado com o DOI real. 99,8% de acerto, 72% achadas. Exigir o ISSN declarado cortou os erros de 18 para 13 e
  recusou 192 pares em que o mesmo título está em outra revista. O gabarito só tem obras com DOI.
- **Obra retratada quase ficou sem aviso.** A editora põe "RETRACTED:" no título, e a igualdade de título falhava justo
  nela. Lição: conferir à parte os casos raros que mais importam; a contagem geral (0 retratadas) parecia normal.
- **783 trabalhos do OpenAlex estão ligados a duas ou mais obras nossas**:
  a mesma obra declarada com DOI numa vez e sem DOI noutra, ou com ISSN impresso e digital. `agruparObras` não as junta.
  Feito depois, com regra própria: ver "Obras repetidas", no fim.
- **Anais no OpenAlex como "article"** (877 casos com título e autores iguais) ficaram sem par de propósito: pode ser o
  artigo publicado depois do congresso, que é outra obra.
- **Um trabalho por vez na API é grátis e aceita o navegador (CORS).** Por isso o resumo não vai para o banco.
- **Bloco novo na resposta é opcional na tela** (`openAlexDaObra` devolve `null`): conferido com o banco de hoje, sem a
  tabela, e com ela. Site e banco podem ir ao ar em qualquer ordem.
- **Testar no navegador sem Supabase:** Postgres 17 em contêiner, `producao.sql` e os CSV por `COPY`, e um servidor
  mínimo que responde às funções `producao_*` e repassa o resto ao índice real, com `VITE_INDICE_URL` trocado em
  `.env.development.local`. O Netlify Dev só lê a troca depois de reiniciar.
- A coleta é manual: não há passo no GitHub Actions nem segredo lá. Obra nova da CAPES fica sem par até alguém rodar
  `openalex:coletar` e `indice:producao`.
- Dependências novas: nenhuma. Tabela nova: `producao_openalex` (6,4 MB), com a função `producao_openalex_da`, em
  `indice/producao.sql`. Migration nova: `adr007_producao_openalex`, aplicada no Supabase em 16/12/2026, com a tabela
  vazia até a carga. Antes de aplicar, o `md5(prosrc)` das funções do banco foi comparado com o do repositório (iguais);
  depois, o md5 das respostas sem o campo novo também ficou igual.
- **No ar:** PR 39 na `main`, build da Cloudflare e carga do índice (execução 49937084164, 31.141 linhas, 0 vetores
  recalculados). Ordem usada: tabela no Supabase, merge, carga. Conferido no site publicado.

## 2026-12-16 · Obras repetidas na produção da CAPES (ADR 007)

- **Estar ligada ao mesmo registro do OpenAlex não prova que é a mesma obra.** A via do DOI aceita o par só com os
  autores, e há DOI digitado errado na CAPES: "Yang-Mills" com o DOI de outro artigo do mesmo grupo, o estudo com
  pais e o estudo com mães. Lidos um a um: abaixo de 0,85 de semelhança há pares errados; a partir dali, nenhum.
- **O corte de 0,6 da coleta serve para ligar, não para juntar.** Ligar errado mostra uma citação errada; juntar errado
  some com uma obra.
- **Armadilha evitada: a coleta lia os CSV já derivados.** Com as repetidas juntas, a coleta seguinte só veria uma de
  cada, as outras ficariam sem par e voltariam a se separar. `lerObras` agora parte da CAPES, e a coleta não depende
  mais de `indice:producao` ter rodado antes. Conferido: derivar, ligar e derivar de novo dá o mesmo arquivo.
- `semelhanca` e `tituloPlano` foram para `afericao-padroes.mjs`, porque `openalex-coletar` passou a importar de
  `indice-producao`. A `semelhanca` de `capes-ponte` é outra (Dice) e separaria títulos que só têm subtítulo num lado.
- Dependências, tabelas e migrations novas: nenhuma. Vale no site depois do merge na `main` e de nova carga.
- **Planilha dos 75 casos:** `docs/evidencias/obras-repetidas/conferencia-titulos.csv`, com sugestão por leitura dos títulos
  completos (68 `mesma`, 6 `outra`, 1 `duvida`), aceita por inteiro pelo dono. `juntarRepetidas` a lê, e a decisão vale mais que a
  semelhança. Na `outra`, a obra perde o DOI alheio e os dados do OpenAlex. São 81.066 obras. Sinal útil: três
  das seis distintas têm registro próprio no OpenAlex com outro DOI, isto é, o DOI declarado está errado.

## 2026-12-17 · Carregar sempre todas as coleções e varredura do celular

- **A pergunta "só as maiores ou todas" saiu.** `abrirEscolhaDoAcervo` e `colecoesDaEscolha` passaram a trazer
  todas as coleções dos itens por padrão (`orcamento = Infinity`); o diálogo de `BuscaGlobal` e o aviso de
  "coleções a mais" de `AbrirItemDoAcervo` foram retirados. Sem reserva no pedido, se o índice falha o worker
  baixa as coleções inteiras, e `recorteIncompleto` não aparece mais em sessões novas. O orçamento de 10 MiB
  continua em `busca-global.ts` (chat, ampliar recorte em `RecorteAtivo`). "florianopolis (sc)": 63 coleções,
  ~34,6 MiB, contra 14 antes.
- **Abas e `GrupoOpcoes` no celular são um trilho rolável** (`useTrilhoDeAbas` em `Tabs.tsx`, `.eco-abas-trilho`
  no CSS): uma linha, sem barra, a aba ativa centrada e a ponta com mais abas esmaecida. A partir de `sm` voltam a
  quebrar. O `-mb-px` dos gatilhos vale só no desktop: com `overflow-x: auto` o eixo y também vira rolagem e o
  sublinhado saía cortado.
- **`.btn { white-space: normal }` fica fora das camadas e vence `whitespace-nowrap`** no próprio botão. Para não
  quebrar o rótulo, o `whitespace-nowrap` vai num `span` dentro dele.
- **Gráficos no celular** (`useCelular`, para o que o CSS não alcança no canvas): o título desenhado no ECharts sai
  quando repete o da seção, e o ranking perde a largura mínima de 460 px (rótulos de 110 px, `splitNumber: 3`,
  `hideOverlap`). Antes rolava de lado e cortava título e eixo.
- **Barra inferior sempre centrada.** Abaixo de 480 px ela encostava à esquerda para dar lugar ao UFSCão. Agora,
  abaixo de 420 px, os itens estreitam para 2,5rem (45 px) e o UFSCão vira círculo de 3rem na mesma linha; só abaixo
  de 340 px ele sobe para cima da barra. Conferido em 375 e 430 px: centro da barra no meio da tela, centros
  verticais iguais.
- **Medir em vez de supor:** um script no navegador procurou transbordo horizontal (nenhum, em todas as páginas),
  alvos de toque abaixo de 40 px e grupos de botões quebrados. O que sobrou para olhar foi visual: rótulos longos
  que empilhavam (gráfico/tabela, cartão de trabalho, paginação), resolvidos com rótulo curto no celular e nome
  acessível completo.
- Em aberto: o cartão "Análise recortada" ocupa meia tela no topo do Dashboard e da Análise avançada no celular;
  ícones "i" de métricas têm 25 px de alvo.
- **Troca de página dos trabalhos animada** (`.eco-pagina`, `Trabalhos.tsx`): o `<ol>` ganha `key` da página e
  `data-sentido`; os cartões entram do lado da seta, 40 ms um após o outro. Sem sentido (primeiro desenho, filtro)
  não anima. As setas ficam embaixo da lista, então a troca rola até o primeiro cartão quando ele está acima da
  tela; o movimento reduzido zera duração e atraso pela regra global, sem regra própria.
- **Menu do celular piscava ao fechar.** A saída com `display … allow-discrete` devolvia um quadro do painel no fim em
  alguns navegadores de celular. Agora o painel fica montado e fechado é `visibility: hidden` com atraso na transição;
  o `data-fechando` passou a `useLayoutEffect` (antes da pintura).
- **Abas deslizam como as páginas** (`Tabs.tsx`, `lib/gesto-abas.ts`): a aba que sai fica montada (`forceMount`) até sair,
  e no arrasto a vizinha é montada colada ao lado e segue o dedo (`--aba-arrasto`, registrada com `@property` para a
  volta animar). O toque é de quem está mais por dentro: abas aninhadas, depois abas, depois páginas (`abasNoToque`).
  Armadilhas: animação com `fill-mode: both` segura o `transform` e anula o arrasto (usar `backwards`); e a altura do
  painel tem de ser medida por `getBoundingClientRect` da raiz, não por `offsetTop`, porque a raiz só vira `relative`
  durante o deslize e antes o `offsetTop` vinha da janela (vizinha aparecia mais abaixo).
- **Acessibilidade nas Configurações:** interruptores para alto contraste, fonte legível, mais espaço no texto (mínimos
  da WCAG 1.4.12), sublinhar links, foco reforçado, cursor grande, guia de leitura, pausar animações e VLibras. O
  seletor de Fonte e os grupos Contraste/Movimento saíram (viraram interruptores). O VLibras 7.12 monta o próprio botão
  (`#vlibras-access-wrapper`, em shadow root) quando o script chega; a marcação `[vw]` da documentação antiga não é
  mais usada. O script só é baixado quando a pessoa liga a opção.
- **"Carregar tudo do acervo" aparecia com o item já carregado.** O cartão não olhava o recorte: agora some quando o
  recorte já traz a entidade (`itemCobre`, em `lib/recorte`) ou quando o índice em cache diz que somar não muda nada.
  **Corrigido em 2026-12-23:** ainda ficava na tela quando a carga partia do próprio botão, porque `pediu` nunca voltava
  a falso e anulava a regra. Agora só segura o cartão enquanto `carregando`, para mostrar o andamento. **Lição:** testar
  o "some depois de carregar" também pelo caminho do próprio botão ("Somar" e "Analisar só"), não só pela Home.
- **Título do Motor de busca:** com um item escolhido pelo índice vêm só os registros dele (1.065 de 63 coleções), não
  as coleções inteiras; o título diz "Motor de busca do recorte" e, sem recorte, "das N Coleções carregadas".
- **`npm run test:all` falha com EPERM** ao renomear `public/data/manifest.json` quando o servidor de desenvolvimento
  está aberto (arquivo preso no Windows). Rodar `npx tsc -p tests/tsconfig.json && node scripts/test-all.mjs`.
- **Vizinha cortada embaixo no deslize das abas:** a raiz recortava nos dois eixos (`overflow: clip`) e a vizinha,
  absoluta, não entra na altura dela. Recortar só de lado (`overflow-x: clip; overflow-y: visible`).
- **Motor de busca esquecia o item ao trocar de aba** (Tudo, Documentos, Pessoas, Temas e os subfiltros): a troca
  chamava `navegarPara(tipo, null)`. Agora cada aba lembra o item em `ui['busca.lembrados']` (papel só conta em
  Pessoas e origem só em Temas, para trocar o papel não esquecer o item de Tudo). Aba nunca visitada herda o item
  atual se ele cabe no catálogo dela; item que não existe mais na análise não volta. `null` gravado é aba esvaziada
  de propósito e vale como lembrança (não herda).
- **Logos UFSC/EGC** (Home opção B, cabeçalho opção 3) em `MarcasInstitucionais.tsx`, lidos de
  `public/logos/ufsc-brasao.{svg,png}` e `public/logos/egc.{svg,png}`. Arquivos colocados em 2026-12-17 (brasão em SVG do CorelDRAW, 352 KB; EGC em PNG 2929×851). As
  imagens coladas no chat não ficam em disco. Sem arquivo, o `<img>` cai no `onError` (o Vite devolve o index.html,
  que não decodifica) e fica só o texto.
- **Logos da Home:** só o brasão (sem "UFSC" escrito; o nome fica no `alt`), 36 px, e o EGC com 28 px. Os dois são links
  em nova aba (ufsc.br e ppgegc.paginas.ufsc.br), com área de toque de 44 px e aviso "abre em nova aba" para leitor de tela.
- **Arrasto entre páginas travava no celular.** `--arrasto` (no trilho) e `--aba-arrasto` (na raiz das abas) eram
  variáveis herdadas: cada movimento do dedo fazia o navegador recalcular o estilo de todo o conteúdo das páginas
  (3,4 ms por quadro com só 563 elementos; com o app inteiro montado, passa dos 16 ms). Registradas com
  `@property … inherits: false` caiu para 0,14 ms; nas abas, os painéis diretos pegam o valor com `inherit` explícito.
  Regra: variável que muda a cada quadro não pode ser herdada por uma árvore grande.
- **Também no gesto:** no arrasto só as páginas vizinhas são desenhadas (antes, as quatro de uma vez no primeiro
  quadro), e o "lance" usa a velocidade dos últimos 100 ms (`Lance`, em `lib/gesto-abas`), não a média do gesto:
  começar devagar e soltar rápido dava 0,11 px/ms, abaixo do limite de 0,5, e não trocava.
- **Brasão da UFSC na Home** com 48 px de altura para ter o peso visual do logo do EGC (28 px de altura, mas largo).
- **Sobre** abre com "O que é o Sabemos", antes de "De onde vêm os dados".
- **Deslize entre páginas no estilo "trilho contínuo" (escolha do dono, opção A).** [Desfeito em parte no mesmo dia: o
  cabeçalho e o papel de parede não seguem mais o dedo; ver "Deslize entre páginas: salto ao soltar", abaixo.] Três causas do deslize ruim: (1) a
  página vizinha só montava na primeira visita, e o arrasto mostrava um vão; agora as vizinhas montam com a página
  ociosa (`requestIdleCallback` + `startTransition`, no TrilhoDeAbas); (2) o cabeçalho ficava fora do trilho e
  recolhia com esmaecimento depois de soltar, fazendo o conteúdo pular; agora é absoluto por cima do trilho, as abas
  de análise reservam a altura dele (`--cabecalho-altura`, ResizeObserver) e, na Home, ele espera fora da tela à
  direita e entra deslizando com o Dashboard (no arrasto, seguindo o dedo); (3) o papel de parede esmaecia em outro
  tempo; agora usa `--trilho-tempo` e, no arrasto, a opacidade segue o dedo. Estilos inline do gesto saem ao soltar,
  e a transição do CSS parte de onde o dedo largou.
- **Reflexo dos logos da Home** igual ao do "mos": para imagem não dá `background-clip: text`; a faixa clara é um
  `::after` mascarado pela própria imagem (`mask: var(--logo)`), com a animação `eco-titulo-reflexo`.

## 2026-12-17 · Deslize entre páginas: salto ao soltar

- **O dono achou o deslize entre páginas ruim no celular e pediu que fosse como o das abas.** Dois defeitos, os dois
  no `useGestoDoTrilho`.
- **Salto ao soltar (o principal).** A soltura fazia `flushSync(navigatePage)` e só depois limpava `--arrasto` e
  `data-arrastando`. Dentro do `flushSync`, o `useLayoutEffect` da `BarraInferior` mede o destaque (`offsetWidth`), o
  que obriga o navegador a calcular o estilo no estado do meio: `--aba` já na página nova, `--arrasto` antigo e
  transição desligada. O trilho ia de uma vez para "destino + arrasto" e a transição partia de lá. Medido: arrasto de
  −150 px da Home, a transição começava em −525 px (alvo −375); do Dashboard para a Home com +160 px, começava em
  +160 px em vez de −215 (um salto da largura da tela). Agora o hook tira o arrasto e põe o `--aba` do destino no
  próprio elemento, juntos, antes do `flushSync`; se a navegação não acontecer, devolve o `--aba`. Conferido nas
  quatro páginas e nos dois sentidos: o `transform` logo após soltar é o mesmo de antes de soltar.
  A medição da barra existe desde 2026-12-13 e foi mexida em 2026-12-17; não apurei qual mudança expôs o salto.
- **Cabeçalho e papel de parede seguindo o dedo saíram.** O hook escrevia `transform` no cabeçalho e `opacity` no
  papel de parede a cada `pointermove`. O papel é um SVG de tela cheia com `filter: blur(22px)` e sem camada própria:
  mudar a opacidade por JavaScript o redesenha a cada movimento. Não deu para medir quadros aqui (o painel do
  navegador estava oculto e o `requestAnimationFrame` roda a 1 por segundo), então isto é leitura do código, não
  medição. Agora só o trilho segue o dedo, como nas abas: o cabeçalho continua por cima do trilho (as páginas
  reservam a altura dele, nada pula) e na Home some por `opacity`, em transição do CSS; o papel voltou à transição
  de antes (`--motion-slow`). As páginas vizinhas continuam montando com o app ocioso.
- **Limites iguais para páginas e abas** (`DECISAO_PX`, `FRACAO` 0,2 e `VELOCIDADE` 0,45, em `lib/gesto-abas`). As
  páginas pediam 0,25 da largura ou 0,5 px/ms: o mesmo gesto trocava de aba e não de página.
- **`npm run dev` de uma segunda sessão falha com EPERM** no `sync-data` (renomear `public/data/manifest.json`)
  quando já há um servidor de desenvolvimento aberto na pasta. O teste foi feito no servidor já aberto (porta 5173).
- Em aberto: conferir num celular de verdade; o teste foi com `PointerEvent` sintético em 375 px, que cobre a
  lógica e as posições, não a fluidez.
- Lição: mudança de estado que precisa partir de onde o dedo largou tem de ficar pronta no DOM de uma vez, antes de
  chamar o React. Entre a mutação e o fim do `flushSync` roda código de outros componentes, e qualquer leitura de
  layout ali (`offsetWidth`, `getBoundingClientRect`) fixa o estado do meio como ponto de partida da transição.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-17 · Produção declarada à CAPES não aparecia (no ambiente local)

- **O dono não via o bloco "Produção declarada à CAPES".** No site publicado estava tudo certo: o pacote tem o
  código e a flag ligada, `programas-pelas-teses.json` saiu com as 89 ligações, a função `producao_do_programa`
  responde e o carimbo (`sha256_pos` e `sha256_lotes`) bate com o `manifest.json` publicado.
- **A causa era local.** O `vite` da porta 5173 roda em modo `development`, que não lê `.env.production.local`, e
  não havia `.env.development.local` (o da etapa 4 foi apagado): o `import.meta.env` servido não tinha nenhuma
  `VITE_*`, nem o índice. E o `.env.production.local` não tem `VITE_PRODUCAO_CAPES`, então o build local servido
  pelo `wrangler` (8787) também sai sem o bloco (a condição vira falsa e o código some do pacote).
- Mesmo ligado, o bloco só aparece onde há o que mostrar: na tese de pós com par na ponte, no orientador, e no
  Dashboard só com coleção de pós que esteja entre as 89 ligadas (TCC nunca).
- Para conferir uma flag `VITE_*` sem abrir o navegador: `curl` no módulo pelo Vite
  (`/src/lib/config-indice.ts`) mostra o `import.meta.env` injetado; no pacote publicado, procurar a função
  compilada (`{url:...,chave:...}`) e o texto do bloco nos chunks.
- **Ligado no local no mesmo dia, a pedido do dono:** `.env.development.local` novo com o índice e a flag, e
  `VITE_PRODUCAO_CAPES=1` acrescentada ao `.env.production.local` (os dois ignorados pelo git). Vite parado antes do
  `npm run build` (por causa do EPERM no `manifest.json`) e subido de novo. Conferido no navegador: Administração mostra
  2.190 obras, como o banco; o build servido na 8787 também traz o bloco. O `npm run dev` continua sem
  `VITE_RECORTE_REMOTO` e `VITE_BUSCA_REMOTA`, que o build local tem.
- Lição: "não aparece" num recurso atrás de flag de build pede primeiro saber onde a pessoa está olhando
  (dev, build local ou site) e que `.env` aquele modo lê.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-17 · Janela da produção da CAPES mais leve e paginada

- **Cada página da produção baixava o `manifest.json` inteiro (71 KB, `no-store`)** só para conferir o carimbo, e
  recalculava o SHA dos lotes. Medido no Dashboard: 5 cliques em "Mostrar mais", 5 manifestos. Agora
  `hashesPublicados` guarda o pedido por 5 minutos (falha não fica guardada; quem aborta desiste só da própria
  espera) e `shaDosLotes` guarda o resultado por objeto (`WeakMap`). Depois: 1 manifesto para 6 páginas e 3 filtros.
- **"Mostrar mais" só fazia a lista crescer:** 5 cliques, 121 obras e 1.663 elementos na janela (um programa chega a
  4 mil obras). Trocado, a pedido do dono, por setas "Anterior" e "Próxima" com a faixa no meio ("Obras 21 a 40 de
  2.190 · página 2 de 110", `faixaDaPagina`): a lista fica em 20 obras e cerca de 310 elementos em qualquer página.
  `useQuery` por página com `keepPreviousData`, e o filtro de tipo volta à página 1. As setas usam `aria-disabled`
  nas pontas, para quem chegou à última pelo teclado não perder o foco; se uma página falha, as setas ficam (o total
  vem do cache do mesmo filtro) e dá para voltar. A página nova rola até o alto da lista (suave, ou direta com
  movimento reduzido). `rotuloMostrarMais` continua, usado pelo orientador.
- **Bundle:** o Dashboard importava o componente, e com ele o pedaço compartilhado da produção (20,5 KB, 7,6 KB
  gzip), mesmo sem abrir a janela; o Motor de busca, montado em segundo plano ao lado do Dashboard, também.
  A lista de programas foi para `lib/programas-capes.ts`, sem dependências, e os três componentes vêm por
  `preguicoso` (o programa pré-carrega quando o ponteiro ou o foco chega ao botão, prop nova `precarregar` no
  `BlocoEmJanela`). Dashboard de 60,1 para 54,7 KB, Motor de busca de 57,9 para 54,4 KB; a produção só desce ao
  abrir a janela ou um dossiê de trabalho ou orientador. O JSON das 89 ligações (16 KB, 3 KB gzip) continua no
  Dashboard: é o que decide se o botão aparece.
- **Medir no painel do navegador oculto engana:** a página fica `hidden`, `setTimeout` vai a 1 s, a rolagem suave
  anda a um quadro por segundo e a captura de tela mostra o estado de segundos antes. Tempos, só pela duração das
  requisições (`performance.getEntriesByType`): cada página leva 100 a 150 ms no índice. Ler o estado pelo DOM antes
  de concluir que um clique falhou.
- O buffer de `performance.getEntriesByType('resource')` para em 250 entradas, e o modo dev passa disso: chamar
  `performance.setResourceTimingBufferSize` antes de contar pedidos.
- O axe na janela só acusa `landmark-no-duplicate-banner`/`landmark-unique` no cabeçalho da própria `Janela`
  (boa prática, anterior a esta mudança, vale para todas as janelas).
- **Ícones no filtro por tipo** (pedido do dono), no `FiltroTipo`, que serve às três telas: camadas (Todas), jornal
  (Artigos), apresentação (Anais), livro (Livros) e livro aberto com texto (Capítulos), em `ICONE_TIPO`. `Library`
  ficou de fora: já é o ícone do bloco. Os ícones são `aria-hidden`; o nome do botão segue "Artigos (1.290)".
- Viewport emulado maior que o painel sai reduzido na captura (1024 px viram 360): para ver detalhe, conferir na
  largura natural do painel e medir o resto pelo DOM.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-17 · Setas da produção sem rolagem, e autores da CAPES ligáveis às pessoas do Sabemos

- **Setas: sem rolar até o topo, só esmaecer, e a rolagem presa ao fundo** (pedidos do dono). A troca de página apaga
  a lista atual (`opacity-0`) e a nova entra com `eco-fade-in` (classe do Tailwind com o keyframe existente, para não
  crescer o `index.css`); a troca de tipo segue com `eco-rise-in`. No clique, guarda a distância até o fim do
  rolador (o corpo da janela) e a devolve num `useLayoutEffect` quando a página nova chega. Conferido: em 6 trocas a
  altura variou de 8.150 a 9.330 px e as setas ficaram no mesmo ponto, a 0 px do fim.
- **Análise (sem código): autores da declaração clicáveis.** O código de pessoa da CAPES é o mesmo na produção
  (`ID_PESSOA_DOCENTE/DISCENTE/EGRESSO`) e no catálogo de teses (`ID_PESSOA_DISCENTE/ORIENTADOR`): quando o código
  aparece nos dois, o nome confere em 99,7%. Pela ponte já existente (discente com `autor_confere`, orientador com
  `orientador_principal_confere`) chega-se ao nome do RI, sem casar nomes: 15.428 pessoas da CAPES com um só nome no
  Sabemos, 53 com duas grafias (quase sempre a mesma pessoa: "Paladini, Edson P" e "Paladini, Edson P."). Ligáveis:
  59% das linhas de autor (191 mil de 324 mil); 93% dos docentes, 75% dos discentes, 79% dos egressos; no EGC, 7.865
  de 11.564. A conferência por nome (2 palavras em comum) só reprovou 2 linhas, um par errado da ponte
  ("JESUALDO DA SILVA" → "Silva, Gabriela Da"): vale usá-la como trava. Ligar pelo nome ABNT da CAPES, ao contrário,
  falha com abreviação ("NUNES, A.") e homônimos, e vai contra `VINCULOS-CAPES.md`.
- Script da medição fora do repositório (lê `capes/` e `indice-out/`). Uma barra dupla antes de N, escrita
  num heredoc do Git Bash, chegou ao Python como uma barra só antes da aspa e quebrou o script: gerar com `chr(92)`, como na entrada de escapes.
- **Autores clicáveis feitos** (o dono aprovou a análise). Tabela `ponte_pessoa_ri` derivada por `indice:producao`
  (`pessoasDoSabemos`), função `producao_autores_da` nas três consultas, botão no nome e dossiê da pessoa. A
  derivação deu 12.172 pessoas; ficam fora 52 com dois nomes no RI e 1 pela trava (todo nome declarado para o código
  precisa concordar com o do RI, por `nomesConcordam`). Faltava `ID_PESSOA_DISCENTE` em `lerTesesCapes`.
- **Dossiê de pessoa fora da análise era beco sem saída:** "Nenhum documento associado" e nada mais, porque o
  `CarregarDoAcervo` só aparecia com registros. Agora aparece também no vazio, para pessoa. `por_pessoa` usa o nome
  exato, com os espaços das pontas: o clique procura a grafia carregada (`nomeCarregado`) depois da unificação.
- `<button>` com `display: inline` é calculado como `inline-block` pelo navegador (regra do HTML). No nome do autor
  isso basta: a linha do parágrafo tem 24 px e o alvo fica com 24 px de altura.
- Sem aplicar no Supabase, a tela foi conferida trocando a resposta das funções no navegador por uma com `sabemos`
  (arquivo temporário em `public/`, apagado depois). O SQL foi conferido no PGlite, aplicado duas vezes.
- `INDICE_SIMULAR=1` da carga por HTTPS para antes da produção no `indice-out` local: falta `pessoa_fusao.csv`
  (de antes desta mudança). Rodar `indice:derivar` antes de simular a carga inteira.
- Dependências novas: nenhuma. Tabelas novas: `ponte_pessoa_ri`. Migrations novas: `indice/producao.sql` muda (a
  tabela, `producao_autores_da` e as três funções da produção), aplicada no Supabase como `adr007_ponte_pessoa_ri`.
- Aplicação no Supabase (17/12/2026): antes de mexer, conferir que o carimbo de `producao_meta` é o do `indice-out`
  local e que o md5 dos corpos das funções no ar (`prosrc` sem os CR) é o do `producao.sql` do HEAD. Mudou a contagem
  de obras (81.134 no banco), mas o carimbo era o mesmo; o carimbo é o que vale.
- Esta máquina não tem a chave service_role nem a conexão do pooler. A ponte das pessoas (12.172 linhas) entrou pela
  API pública com uma política de inserção temporária, só na tabela vazia, que exigia um código aleatório num
  cabeçalho (`current_setting('request.headers')`); apagada logo depois, e a escrita anônima conferida recusada
  (HTTP 401). Mandar 490 KB por `execute_sql` custaria a reescrita inteira dos dados em tokens.
- Atenção: o papel `anon` tem o privilégio de INSERT nas tabelas do índice (padrão do Supabase); quem barra é só a
  RLS sem política de escrita. Nunca deixar política de escrita aberta nessas tabelas.
- O código publicado (main) só confere `nome` e `tipo` de cada autor, então aceita o campo `sabemos` antes do
  deploy: os nomes ficam sem link até a próxima versão subir.
- Produção só das pessoas do recorte (pedido do dono): `producao_das_pessoas` no banco e `ProducaoDasPessoas` no
  Dashboard; a lista paginada virou `ProducaoPaginada`, a mesma para programa e pessoas. Conferido pela API (9 obras
  de uma pessoa, 107 de duas, 0 de um nome fora da ponte) e na tela, com o recorte de uma pessoa.
- Python no Git Bash do Windows: `print` redirecionado para arquivo sai em cp1252 e quebra os acentos. Gravar com
  `open(..., encoding='utf-8')` ou rodar com `PYTHONUTF8=1`.
- `Panorama UFSC` virou `Panorama UFSC completo` em todo texto visível, no `aria-label` (o tour procura por ele) e
  no nome da página que vai para o contexto da IA.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: `adr007_producao_das_pessoas` (a função
  `producao_das_pessoas` em `indice/producao.sql`), aplicada no Supabase e conferida por md5.
- "Baixar PDF" no visualizador (pedido do dono): o repositório da UFSC serve PDFs de até 8 MB para exibir, sem CORS
  nem parâmetro que force o download, e o atributo `download` é ignorado em outro domínio. Por escolha do dono, a
  função `netlify/functions/pdf-download.ts` (no Worker como `/api/pdf-download`) busca o arquivo e o repassa em
  fluxo com `Content-Disposition: attachment`. Só aceita `https://repositorio.ufsc.br/bitstream/handle/N/N/arquivo`
  com no máximo `?sequence=N`; resposta que não é PDF (login, embargo) volta como erro dito. Conferida contra o
  repositório real (176.740 bytes, nome original).
- O DSpace da UFSC acha o arquivo pela `sequence` e ignora o nome no caminho: um nome inventado com a sequência certa
  ainda devolve o PDF. Não é falha da função, mas o nome do download vem do endereço que o Sabemos montou.
- No `vite` local, `/api` vai para `localhost:8888` (Netlify Dev); sem ele de pé, o botão de baixar falha no
  desenvolvimento. A função foi conferida rodando direto no Node.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma. Função nova: `pdf-download`.

## 2026-12-17 · Auditoria de desempenho: navegação, JS inicial e o que não entrou

- Pedido do dono: auditar e acelerar o uso, medindo antes e depois. Medido com `scripts/medir-desempenho.mjs`
  (CPU 4×), em A/B intercalado de dois pares, a base contra a árvore com as mudanças.
- **Trocar de página era caro por causa de uma medida, não do React.** A barra inferior lia `offsetWidth` do item da
  vez num `useLayoutEffect` a cada navegação: logo depois de o React trocar a página, o navegador era obrigado a
  recalcular estilo e layout da página inteira dentro do clique (`medir`, 200 ms de 340 no perfil). Agora os quatro
  itens são medidos uma vez e de novo só no redimensionamento. INP: voltar ao Dashboard 340 → 232 ms, ir à Análise
  Avançada 352 → 128 ms, ao Motor de Busca 372 → 220 ms; script por navegação pela metade (1.509 → 742 ms nas nove).
- A hipótese inicial estava errada: memoizar as páginas no `App` (elas rerenderizavam a cada navegação), sozinho, não
  mudou o tempo do clique. Ficou (é barato e correto), mas o ganho veio da medida acima.
  Lição: perfil antes de otimizar. O LoAF acusa `DIV#root.onclick` no React para qualquer coisa que rode no commit,
  inclusive um layout forçado por outro componente.
- `--aba` era herdada (como `--arrasto` já tinha sido): registrada com `@property … inherits: false`. No deslize do
  clique, só as páginas entre a origem e o destino ficam visíveis (`data-movendo="caminho"` e `data-caminho`); antes
  as quatro apareciam e sumiam, e `visibility` é herdada. A volta de um arrasto desistido segue com `data-movendo`
  vazio (mostra as vizinhas).
- JS inicial 184,8 → 159,7 KB gzip (564,9 → 480,5 KB brutos): Sobre, tutorial, exportações e configurações só baixam
  no primeiro uso (`JanelaAdiada`: até lá existe só o botão; ponteiro ou foco já busca o pedaço, e o clique monta a
  janela aberta com `abertaDeInicio`). As configurações traziam junto o `ConfiguracaoIA` e o Select do Radix.
  Conferido no navegador: as quatro abrem, o foco entra e volta ao botão ao fechar, e reabrem pelo gatilho.
- Seletor do Motor de Busca: a lista de sugestões usa `useDeferredValue` e é memoizada; a tecla pinta o campo sem
  esperar as até 300 opções. INP de digitar 360 → 128 ms; abrir dossiê 304 → 184 ms.
- **Tentado e retirado: papel de parede do Cristal em passos.** Pausar as 16 animações do CSS e avançar o relógio
  delas 12 vezes por segundo cortou o custo com a tela parada (GPU 23% → 6%, CPU da página 11% → 5,7%), mas a
  digitação na busca da Home foi de ~90 para ~400 ms de INP em 6 de 6 medições: o quadro da tecla ficava ~400 ms
  esperando o render (`renderStart` do LoAF), sem script nenhum. Sem o passo, 84 → 96 ms (6 amostras de cada lado).
  A causa exata não foi isolada (Chrome sem janela, GL por software). O custo ocioso do papel de parede continua:
  GPU 25 a 35% e main thread 6% com a tela parada, em toda página.
  Lição: economia em repouso não paga atraso em tecla; medir a interação junto, não só o ocioso.
- Armadilha na primeira versão do passo: ler `playState` entre uma escrita de `currentTime` e outra faz o navegador
  recalcular o estilo a cada animação (1.022 ms de `passo` num trecho de 17 s). Leituras antes, escritas depois.
- Em aberto, nos dois lados (não é desta mudança): com a lista de pessoas do Motor de Busca aberta, a página não fica
  ociosa a CPU 4× (~16 s de bloqueio em ~52 s, quadros de 100 a 150 ms sem script). Na primeira medida do dia, no
  commit `53f28aa`, eram 2,5 s em 17 s. Não investigado.
- Armadilhas de medição desta sessão:
  - Parar a tarefa de fundo não matou o laço do A/B (o `bash` filho seguiu): dois lotes rodaram juntos e estragaram
    as medidas. Conferir com `Get-CimInstance Win32_Process` e matar `node`, `bash` e o Chrome sem janela.
  - Usar o navegador do app durante a medição derruba quadros no Chrome medido (INP de 5 s, 0,5 FPS). Nada em paralelo.
  - A outra sessão tinha mudanças não commitadas no Dashboard: a base "antes" foi montada à parte (`git archive HEAD`
    numa pasta temporária, com junções para `node_modules` e `public`), para diferir só nos arquivos desta auditoria.
    Junção se remove com `cmd /c rmdir`, nunca com `rm -rf`, que apagaria o destino.
  - INP varia muito entre execuções; estilo, layout e script por interação (`page.metrics()`) variam menos e agora
    saem no roteiro. `--perfil-n 400` com um build `--minify false` mostra os componentes pelo nome.
- Roteiros: `medir-ocioso.mjs` (novo: CPU da página e do processo de GPU, main thread e fps com a tela parada),
  `medir-bundle.mjs --dist`, e no `medir-desempenho.mjs` o trabalho por interação, `ateRender`/`estiloLayout` dos
  quadros longos e `--perfil-n`.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-17 · Dashboard com panorama, pessoa inteira pela Home e indicadores da CAPES

- **"Carregar tudo do acervo sobre a pessoa" aparecia porque a Home escolhia um papel, não a pessoa.** O índice
  guarda Autor, Orientador e Co-orientador como itens separados, e cada um carregava só os registros daquele papel.
  Agora é uma linha por pessoa, com todos os papéis e coleções. **Lição:** o que a pessoa escolhe na tela tem de ser
  a entidade, não a linha do banco.
- **Panorama textual é conta, não IA:** `panorama-recorte.ts` monta as frases pela contagem do recorte. No texto
  unificado o item maior domina; por isso cada item também tem o seu, recolhível.
- **Gráfico e tabela no mesmo cartão precisam da mesma altura declarada** (`mesmaAltura`, `alturaDoCorpo`), senão a
  troca empurra o vizinho da grade.

## 2026-12-17 · UFSCão com habilidades, tabelas, gráficos e Mermaid

- **`mermaid@latest` era a 13.0.0, publicada na véspera, com outra API de configuração.** Ficou a 12.4.1, última da
  linha anterior. **Lição:** conferir a data da versão antes de aceitar o `latest` de uma major.
- **Mermaid pesa (154 kB gzip, mais um pedaço por tipo de diagrama) e só desce quando há diagrama.** O JS inicial não
  o contém. Na primeira vez em desenvolvimento o Vite otimiza a dependência e recarrega a página sozinho.
- **As cores do mapa mental vêm de `cScale*` e `git0`, não de `primaryColor`:** sem elas as ligações somem no escuro.
- **`[12]` dentro do JSON de um gráfico era lido como citação inválida.** A conferência de citações agora ignora os
  blocos, e o leitor de tela ouve "Gráfico: título" em vez do código.
- **Resposta longa sumia do histórico.** O corte por caracteres descartava a última resposta inteira quando ela não
  cabia; agora vai cortada, junto da pergunta dela.
- **O dossiê do recorte (69 mil caracteres em Direito) quase não cabia no pedido da cortesia.** Nela o catálogo cai de
  120 para 40 trabalhos (41 mil). **Lição:** ao enriquecer um prompt, medir no maior recorte e no caminho com teto.
- **O primeiro pedido de um tema amplo ainda pode dar 500 pelo teto de 3 s do banco com cache frio** ("gestão do
  conhecimento" falhou nas duas tentativas do app e passou logo depois: 2,5 s, e 0,2 s com o cache quente). Não mudou aqui.
- Dependências novas: `mermaid ^12.4.1`. Tabelas novas: nenhuma. Função SQL nova: `producao_indicadores`,
  aplicada no Supabase em 17/12/2026 (migration `adr007_producao_indicadores`).

## 2026-12-17 · Indicadores da CAPES no banco e produção em janela no Motor de Busca

- **Tempo no PGlite não prevê o do Supabase.** Os 86 programas juntos davam 1,96 s local; em produção passam de 3 s
  (erro 57014). O banco tem 3,5 MB de `work_mem`: a consulta ia para o disco e fazia 1,2 milhão de leituras em laço
  aninhado, porque o planejador estima poucas linhas para `= any(parâmetro)`. Com `work_mem` de 32 MB e
  `enable_nestloop = off` na própria função, 1,8 s. **Lição:** medir o maior recorte no banco de verdade, com
  `begin read only` e `explain analyze`, antes de dar por pronta uma função que soma tudo.
- **O planejador desce o filtro para dentro da subconsulta** e refaz a limpeza do nome linha a linha; `offset 0` impede.
- **Comparar versões de uma função exige os mesmos dados.** Os CSVs locais eram de outra carga (81.066 obras contra
  81.134) e pareciam mostrar erro na versão nova. As duas rodando no mesmo banco deram 127 casos iguais.
- No dossiê, a `key` do bloco é o termo: clicar num coautor dentro da janela abre a pessoa e fecha a janela.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations: `adr007_producao_indicadores` e
  `adr007_producao_indicadores_tempo` (a correção de tempo: 1,8 s com os 84 programas, pela API pública).

## 2026-12-17 · Rodapé das respostas do UFSCão, feedback e diagramas com erro de escrita

- **`section 1976–1989 : Fundação` derruba a linha do tempo do Mermaid** ("reading 'events'"): em `timeline`, o título
  da seção não aceita dois-pontos. Também falham rótulos de fluxograma com parênteses e sem aspas. `consertarMermaid`
  corrige os dois antes de desenhar, e a instrução ao modelo mostra a forma certa. **Lição:** erro de sintaxe previsível
  de modelo se conserta no código; a instrução só diminui a frequência.
- **Guardar campos extras na mensagem quebra o envio:** provedores recusam campos desconhecidos. `requisicaoChat` manda
  só `role` e `content`.
- **O modelo pedido não é sempre o que respondeu** (`openrouter/free` sorteia). O rótulo vem do `model` do stream.
- **No Supabase, tabela nova em `public` nasce com todos os privilégios para `anon`.** RLS barra as linhas, mas o
  `revoke all` é o que fecha a porta; o teste imita esse padrão no PGlite.
- **O navegador embutido lista vozes, mas encerra a fala sem falar e sem erro.** Sem `onstart` antes do fim, a tela
  avisa. Tabela em voz alta precisa de separador entre as células, ou "A" e "B" viram "AB".
- **O navegador embutido congela o relógio das animações entre capturas.** O Radix só desmonta a lista do `Select` no
  fim de `eco-pop-out`; com a animação parada em 0 ms, a janela fica sem receber cliques e o texto cai no campo de trás.
  Esperar não adianta. **Lição:** antes de culpar o foco, ver `getAnimations()`; uma captura de tela faz o relógio andar.
- Dependências novas: nenhuma. Tabela nova: `feedback_ufscao`; função nova: `enviar_feedback` (`indice/feedback.sql`),
  aplicadas no Supabase em 17/12/2026 (migration `adr004_e11_feedback_ufscao`). Pela API pública: a função responde,
  a leitura da tabela dá 401. Para testar o envio sem deixar registro: `begin; set local role anon; …; rollback`.

## 2026-12-17 · UFSCão abre na mensagem mais recente

- **Rolar até o fim uma vez, ao abrir, não basta:** diagramas e gráficos chegam depois e empurram o fim. `useAbrirNoFim`
  acompanha o crescimento do conteúdo até o primeiro gesto do leitor; depois disso, não mexe na rolagem.
- **Abrir no fim escondia o Fechar do chat do acervo**, cujo cabeçalho rolava com a conversa: passou a ser fixo.
- Conversa vazia continua abrindo no topo, para o aviso sobre IA ser lido.
- Dependências, tabelas e migrations novas nesta parte: nenhuma.

## 2026-12-17 · Publicação do PR 42: propagação da Cloudflare e cortesia desligada em produção

- **O Worker `sabemos` está sem nenhum segredo** (`wrangler secret list` devolve `[]`, e as versões desde 16/12 só têm
  `ASSETS` e `COTA_CORTESIA`). Sem `DEEPSEEK_API_KEY`, a cortesia responde `disponivel: false` e a oferta some; sem
  `GEMINI_API_KEY`, a função do vetor da pergunta não tem chave. Não veio deste deploy. Em aberto: o dono precisa
  gravar os segredos com `npx wrangler secret put`.
- **Logo após o build dar "success", os servidores da Cloudflare alternam entre a versão antiga e a nova:** HTML novo
  com CSS 404, ou HTML antigo com arquivos que já sumiram (página em branco). Passou sozinho em poucos minutos, e o 404
  sai com `no-store`. **Lição:** conferir o site com várias leituras seguidas, não com uma só.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-18 · Efeitos visuais: Mínimo, Médio e Máximo

- Pedido do dono: escolha de efeitos nas Configurações, acima de Acessibilidade, com o Mínimo voltado a desempenho,
  velocidade e bateria. Preferência `efeitos` em `services/aparencia.ts` (padrão `maximo`, o visual de antes, para
  ninguém ver o app mudar sem escolher), atributo `data-efeitos` na raiz e regras em `src/estilos/efeitos.css`.
- **O que cada nível desliga, a partir das medições de 2026-12-13 e 2026-12-17:** Médio para o fundo (deriva do papel
  de parede, que custava 25 a 35% de GPU parado, e a rede do Verde Luminoso, desenhada uma vez) e tira a ondulação do
  vidro. Mínimo, além disso, tira todo `backdrop-filter` e transparência (o vidro vira painel sólido, como no
  `prefers-reduced-transparency`), o desfoque de 22 px do papel (fica só o céu), o desfoque do carrossel, não monta a
  rede do Verde Luminoso e liga o movimento reduzido (`reduzir` passa a valer também com `efeitos === 'minimo'`). O
  interruptor "Pausar animações" continua independente e fica desligado nesse caso, porque mostra a escolha, não o
  efeito.
- **`data-glass-ripple` deixou de ser só do `<head>`:** `aplicar()` o põe e tira conforme o nível. Antes ninguém o
  removia depois da carga.
- **`efeitos.css` pode ter `backdrop-filter`, mas só `none`:** `tests/cristal.test.ts` passou a conferir isso. O vidro
  do Cristal é desligado pelas variáveis (`--glass-filter`, `--glass-veu-filtro`), com atributos repetidos para vencer o
  vidro denso e o botão flutuante; o Verde Luminoso e as classes `backdrop-blur-*` do Tailwind, direto.
- Armadilha na conferência: ler `getComputedStyle` logo depois do clique, ou com uma transição em curso (a classe
  `transition` do Tailwind inclui `backdrop-filter`), mostrou desfoque que já tinha saído. Ler depois de um intervalo.
- Não medido: o ganho do Mínimo e do Médio com `medir-ocioso.mjs` e `medir-desempenho.mjs`. Em aberto.
- Dependências novas: nenhuma. Tabelas novas: nenhuma. Migrations novas: nenhuma.

## 2026-12-23 · Pacote MCP passa a se chamar `sabemos-mcp`

- **Pasta, pacote, executável e variáveis mudaram:** `ecograd-mcp` → `sabemos-mcp` (0.2.0) e `ECOGRAD_INDICE_*` →
  `SABEMOS_INDICE_*`; os nomes antigos das variáveis ainda são lidos.
- **O npm não renomeia pacote:** o nome novo é uma publicação à parte. `sabemos-mcp` 0.2.0 publicado em 23/12/2026 e
  `ecograd-mcp` marcado como descontinuado, com aviso apontando para ele (continua instalável).
- **Publicar exige a verificação em duas etapas do dono, no terminal dele:** fora de um terminal interativo, o
  `npm publish` para com `EOTP`. Logo após publicar, o registro mostra `0.0.0-stage` por alguns minutos; é
  processamento, não erro. **Lição:** só trocar quem depende do pacote depois que `latest` virar a versão nova.
- **MCP apontado para uma pasta local quebra quando a pasta muda de lugar** (a configuração ainda citava
  `Ecology-Graph`). **Lição:** configurar pelo pacote do npm, não pelo caminho do arquivo.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-23 · API e MCP explicados no Sobre

- **A seção mora em `ApiEMcp.tsx`**, com cinco trechos prontos para copiar. O exemplo da API usa o endereço e a chave
  publicável do próprio build (`config-indice.ts`): se a chave mudar, o exemplo muda junto; sem índice configurado, some.
- **O endereço do MCP e os comandos aparecem em quatro lugares:** `ApiEMcp.tsx`, `README.md`, `sabemos-mcp/README.md` e
  `docs/API.md` (corrigido no mesmo dia: eram três antes da URL `/mcp`). Mudou um, mudar os quatro.
- **O navegador embutido recusa `clipboard.writeText` com o painel oculto.** Serve para ver o aviso de falha; o caminho de
  sucesso se confere trocando `navigator.clipboard` por um dublê.
- **`scrollIntoView` rola também a moldura da janela e esconde o cabeçalho na captura.** Para fotografar um trecho,
  mexer no `scrollTop` do conteúdo.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-23 · Cores sempre distintas nos gráficos

- **A paleta do Cristal tinha 10 dos 28 pares parecidos demais no escuro** (diferença abaixo de 15 em OKLab ×100), porque foi
  montada a olho, com três azuis e dois cinzas. O Verde Luminoso tinha 3 a 4, e no claro seis cores ficavam abaixo de 3:1
  sobre o papel. As quatro paletas agora saem de busca numérica e ficam em `SERIES` (`lib/aparencia-graficos.ts`).
- **`tests/cores-graficos.test.ts` é a trava:** todo par com diferença de 15 ou mais na visão comum e 8 ou mais em protanopia e
  deuteranopia, 3:1 sobre o painel e distância do cinza de "Demais". Trocar uma cor quase sempre derruba outro par: buscar as
  oito juntas.
- **O contorno claro de 1,5 px das barras escondia a cor dos segmentos pequenos.** Barra ficou sem contorno (na cor do
  painel, ele apagaria os segmentos de 1 ou 2 px); ponto de dispersão tem contorno na cor do painel.
- **Mais de oito séries não repetem cor sozinha:** barras e setores ganham textura, linhas ficam tracejadas (em
  `adaptarGrafico`), e na rede radial os grupos a partir do nono dividem o cinza, num só item "Demais (n)" da legenda.
- **Legenda em HTML não passa pelo `Grafico`:** a da rede radial e a do Radar mostravam as cores antigas, diferentes das do
  desenho. Fora do `Grafico`, usar `corDoEstilo`.
- **Escala contínua não usa a paleta de séries.** O mapa de cobertura tem troca própria (`ESCALA_CRISTAL`).
- **Lição:** desviar da cor ruim em cada gráfico ("Outros usa a sétima") esconde o defeito da paleta. Corrigir na origem.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-23 · Gráficos interativos do UFSCão

- **Dez tipos no bloco `grafico`:** barras, barras deitadas, linha, área, pizza, rosca, blocos, radar, mapa de calor e
  dispersão (com bolhas). Leitura e desenho saíram de `ufscao-blocos.ts` para `lib/ufscao-grafico.ts`. Tipo novo entra
  em `NOMES_DOS_TIPOS`, `cabe`, `tiposPossiveis`, `opcaoDoGrafico` e no prompt; o teste cobra que o prompt cite todos.
- **Quem lê troca o tipo, ordena e empilha sem gastar outra pergunta**, só entre os tipos que os dados sustentam: pizza
  com duas séries ou com valor negativo, e linha entre nomes, não aparecem.
- **A legenda do ECharts deixava as outras séries apagadas de vez** ao desligar uma: ele realça a série logo depois de
  escondê-la, e nada desfaz. `legendHoverLink: false` resolve. **Lição:** testar o clique na legenda junto com
  `emphasis.focus`, e tirar o mouse antes de olhar.
- **`setOption` sem mesclar esquece o que a pessoa desligou na legenda.** O bloco guarda a escolha e a devolve em
  `legend.selected` quando muda o tipo ou a ordem.
- **`backgroundColor` no rótulo de treemap pinta o bloco inteiro.** Contorno no texto no lugar da pílula.
- **Só a roda do mouse não amplia:** ela continua rolando a conversa. Zoom é pela barra, pela pinça ou com Ctrl.
- **Aba oculta congela a animação:** uma captura saiu sem os números das células, que estavam no desenho. Conferir pela
  lista do ZRender (`getZr().storage.getDisplayList()`) antes de caçar defeito.
- O pedaço do ECharts, que só desce com gráfico, foi de 236 kB para 266 kB gzip (radar, treemap, zoom e transição).
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-23 · MCP por URL (`/mcp` no Worker)

- **O servidor MCP também responde em `https://sabemos.gustavosimas.com/mcp`**, por Streamable HTTP sem estado e sem login
  (acervo público, ferramentas só de leitura). As ferramentas ficam em `sabemos-mcp/ferramentas.mjs`, uma vez só:
  `index.mjs` serve por stdio e `ecograd-web/worker/mcp.ts` por HTTP. Mudar uma ferramenta muda as duas, mas o npm só
  muda com publicação nova.
- **Escolhido o transporte do SDK v1, não o `createMcpHandler` da Cloudflare.** O segundo exige `agents` (pede React 19, e
  o app usa o 18), `@modelcontextprotocol/server` v2 e zod 4: obrigaria a migrar o pacote do npm. O SDK que o pacote já
  usa tem `WebStandardStreamableHTTPServerTransport`, em `Request`/`Response`, e roda no Worker sem adaptação.
- **`ferramentas.mjs` não pode importar o SDK nem o `zod`: recebe os dois por parâmetro.** O Workers Builds só instala
  `ecograd-web/`, e o esbuild procura o import a partir do arquivo, em `sabemos-mcp/node_modules`, que lá não existe. Na
  máquina de quem desenvolve a pasta existe e o erro não aparece. **Lição:** conferir com `wrangler deploy --dry-run` sem
  `sabemos-mcp/node_modules`.
- **O pacote só leva o que está em `files`:** arquivo novo do MCP entra lá, ou o `npx` quebra. Conferir com
  `npm pack --dry-run`.
- **Lote JSON-RPC furaria o limite por IP** (até cem chamadas num pedido só). É recusado; já saiu do protocolo em 2025-06-18.
- **O limite por IP é folgado de propósito** (600 pontos por minuto; ferramenta vale 5, o resto 1): quem usa o conector no
  claude.ai chega pelos servidores da Anthropic e divide IPs com outras pessoas. Ele é aproximado e conta por centro de
  dados. Quem protege o banco continua sendo o banco (3 s, só `SELECT`, 1.000 linhas), porque a API direta é pública.
  Se aparecer `429` para usuário comum nos logs, subir `simple.limit` no `wrangler.jsonc`.
- **GET em `/mcp` devolve 405.** No modo sem estado, o transporte do SDK abriria um fluxo que nunca recebe nada.
- CPU por pedido, em Node: mediana abaixo de 1 ms, e 48 ms no primeiro, a frio. O plano gratuito de Workers corta em 10 ms;
  não medido em produção. Em aberto.
- Dependências novas em `ecograd-web`: `@modelcontextprotocol/sdk` e `zod` (as do pacote). Binding novo: `LIMITE_MCP`.
  Tabelas e migrations novas: nenhuma.

## 2026-12-24 · Resumo em inglês no lugar do português

- **9% dos registros (8.552 de 95.124) mostravam o resumo em inglês, quase sempre com o português disponível no repositório.** O
  DSpace entrega nota de catalogação, resumo e abstract no mesmo `dc:description`, sem dizer o idioma, e a coleta ficava com o
  mais longo. Agora `escolher_resumo` (`coleta/coletar_ufsc.py`, usada também pelo `pipeline_ufsc.py`) prefere o português,
  depois o que não for só inglês, depois o mais longo. O idioma sai da mesma lista de `detectarIdioma`.
- **O português descartado não estava guardado aqui.** `--rebuscar-resumos` lista as coleções no OAI (2 min, 100 itens por
  pedido) e grava um lote que só troca o campo `resumo`: 7.664 itens, 8.331 registros. Outros 217 itens só têm inglês na fonte.
- **No ar desde 24/12** (PR #45 e recarga do índice, 7.656 vetores refeitos). Conferidas em produção, pelo `/mcp`, as 7.658 obras
  do lote: nenhuma em inglês. A coleta semanal da `main` já usa a regra nova.
- `indice-derivar.mjs` e `indice-embeddings.mjs` ainda escolhem o resumo mais longo entre registros da mesma obra. Conferido: com
  o lote, nenhuma obra fica em inglês por isso.
- **Lição:** "o mais longo" separa o resumo da nota de catalogação, mas não escolhe idioma.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-24 · `/mcp` conferido no `wrangler dev`

- As oito ferramentas responderam contra o índice real, e as recusas (lote, JSON inválido, corpo acima de 64 KB, `DELETE` em
  SQL) funcionaram. O 429 não foi exercitado.

## 2026-12-24 · Chaves de IA no Worker

- **`DEEPSEEK_API_KEY` e `GEMINI_API_KEY` gravadas no Worker `sabemos`** (corrige a entrada que dizia não haver segredo nenhum).
  Conferidas em produção com chamada real: a cortesia responde pela DeepSeek e `embedding-consulta` devolve vetor de 768 dimensões.
- **Decisão: o Gemini fica só na busca por significado.** A DeepSeek não tem API de embeddings (referência lida nesta data), e o
  vetor da pergunta precisa ser do mesmo modelo dos vetores do índice, o `gemini-embedding-2`. O texto do projeto é todo DeepSeek.
- `CORTESIA_SAL` segue sem gravar: a cota por IP usa o sal padrão, que está no código. Gravá-lo zera as cotas já contadas. Em aberto.

## 2026-12-24 · Dois cortes do MCP (pacote 0.4.0)

- **`resumos_das_obras` prometia o resumo completo e cortava em 3.000 caracteres** (`left(d.resumo, 3000)`, no `schema.sql`),
  em 1.017 das 7.658 obras conferidas. O corte fica no banco, porque o "Aprofundar" paga por token; o MCP busca na tabela
  `documento`, que é de leitura pública, o texto do que veio cortado. O id é um título e vai na URL: 20 por pedido, com aspas
  e barra escapadas.
- **`pessoa` devolvia 1.000 linhas para "silva"** (276 mil caracteres), corte do PostgREST e sem aviso. Agora são 50, até 200 com
  `limite`, e `lista_cortada` com aviso quando há mais. A resposta deixou de ser uma lista e virou objeto com `pessoas`.
- O `/mcp` do site muda com o deploy; quem usa `npx sabemos-mcp` só recebe com a publicação da 0.4.0 no npm. Em aberto.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-24 · UFSCão sem resumos quando há recorte carregado

- **O UFSCão tem duas conversas, e só a sem coleção lia resumos.** Com recorte carregado, `promptConsultor` mandava só metadados
  e dizia ao modelo que ele "não recebeu resumos". Agora vão também os resumos dos primeiros trabalhos da lista, os que mais
  casam com a pergunta: até 12 mil caracteres na cortesia e 28 mil com chave própria. A pergunta que falhou foi refeita com o
  `deepseek-flash` e respondida pelos resumos dos 3 trabalhos.
- **O pedido da cortesia já podia passar do teto de 70 mil caracteres**, por causa dos orientadores, com até 41 temas cada. Na
  cortesia vão 15 orientadores com 8 temas, e os resumos ficam com o que sobra depois da conversa. Medido nas 261 coleções, com
  a conversa no limite: nenhuma passa. As 30 maiores juntas, com a conversa no limite, ainda passam (71 mil).
- **A pontuação grudava no último termo:** "juvenal?" não casava com nada, e a última palavra costuma ser o assunto.
- **"E os métodos deles?" escolhia resumos ao acaso**, porque só a última pergunta contava. Agora `selecionarCatalogo` recebe a
  conversa: sem assunto próprio, ou com "deles"/"esses", vêm primeiro os trabalhos citados na resposta anterior (pelo link ou
  pelo título) e o assunto da última pergunta que tinha um; com assunto novo, eles vêm depois do que casa com a pergunta inteira.
  Alternar os dois foi testado e descartado: ao mudar de assunto, 2 dos 5 resumos eram do assunto velho.
- "Sem assunto próprio" sai da lista `VAZIAS`: palavra de conversa que faltar nela conta como assunto. É ali que se corrige.
- Em aberto: um assunto que aparece apenas no texto do resumo não é achado; a escolha usa só os metadados.
- **Lição:** medir o prompt inteiro, com orientadores e contagens. A primeira medição, sem eles, dava 24 mil e escondia o estouro.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-24 · Ciclo novo da CAPES

- **2021–2024 é o último ciclo de produção intelectual e de teses nos dados abertos** (conferido no portal em 24/12/2026). O
  ano-base 2025 já foi declarado, mas não foi publicado; no ciclo anterior, o conjunto só entrou no portal no terceiro ano.
- **O coletor não perceberia o ciclo seguinte**, porque o nome do pacote muda e `CONJUNTOS` é fixo. Agora a coleta mensal lista
  os conjuntos do portal (um pedido, 17 KB) e termina com erro se houver um ano mais novo em alguma das quatro famílias
  coletadas. Continua falhando todo mês até o conjunto entrar em `CONJUNTOS`: é de propósito, é o lembrete.
- Quando ele entrar, `quadrienio` (`indice-producao.mjs`), `QUADRIENIOS` (`indice-conferir-producao.mjs`) e a frase de
  comparação (`producao-indicadores.ts`) também supõem os dois ciclos atuais.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-24 · Produção da CAPES na lista de trabalhos do dossiê

- **Pedido do dono:** a produção declarada aparece também em "Trabalhos e elementos associados", na mesma lista e por ano, com o
  selo "Adicional · CAPES" e borda tracejada (`TrabalhosComCapes.tsx`). O filtro de coleção ganhou "Só o repositório" e "Só a
  produção adicional". Vale onde já havia a janela da CAPES: orientador, e pessoa que orientou. Usa a mesma consulta e o mesmo cache.
- As outras abas e os indicadores continuam só com o repositório, e a tela diz isso. Coleção e "Somente com resumo" escondem as
  obras da CAPES, que não têm nenhum dos dois.
- Dependências, tabelas e migrations novas: nenhuma.

## 2026-12-24 · O que há no RI além de teses, dissertações e TCCs

- **Levantamento pela API REST** (`/rest/communities`, `/rest/collections`), sem baixar arquivo. Especialização (handle 193375): 33
  coleções, 2.697 itens visíveis. Acervos (handle 1): 3.817 coleções, 86.984 itens. Nenhuma coleção de Acervos é coletada como tal.
- **Faltavam trabalhos das coleções que o Sabemos já cobre** (105 de especialização e muitos TCCs e teses); ver a seção seguinte.
- **Vale acrescentar, por ordem:** iniciação científica (cerca de 7 mil trabalhos, 2020 a 2026, com autor, orientador e resumo de
  1.900 caracteres em mediana; o arquivo é vídeo, não PDF); anais de gestão universitária (4.509) e ENSUS (1.846), com autor e resumo.
- **Não vale:** imagens, vídeos e corpus de Libras (cerca de 32 mil) e atos administrativos (cerca de 21 mil). As teses da coleção
  de intérprete de Libras são de outras universidades (UFSCar, UnB, UFG...), e as revistas já estão no OJS e, em parte, no OpenAlex.
- Lição: as bases `.json.gz` sozinhas não são o Sabemos. Comparar com o RI sem aplicar os lotes de `coletas/` dava 199 faltas em vez
  de 105. Usar `aplicar_coletas(bases, lotes_existentes())`.

## 2026-12-24 · Trabalhos que faltavam nas coleções já cobertas

- **2.034 trabalhos novos (2.100 registros, porque um trabalho pode estar em duas coleções) em dois lotes** (`coletas/2026-12-25T02*`): 1.092 TCCs de graduação, 95 de especialização, 637 dissertações e
  276 teses; 2.050 com PDF. A base foi de 95.124 para 97.224 registros. Nenhum registro anterior mudou. Para repetir:
  `python coleta/completar_ufsc.py` (cerca de 5 minutos; `--simular` não grava).
- **Causa principal: a janela por data.** O item que o índice OAI passa a expor depois, com data antiga, nunca mais é visto.
- **Causa secundária: a lista do OAI esconde itens** que ele mesmo entrega pelo handle, inclusive na consulta por data. Eram 30, e só a
  API REST os lista. No REST, percorrer até `numberItems`: a página vem curta quando há item restrito, e parar nela perde o resto.
- **A contagem do RI superestima a falta.** De 7.300 itens fora da base, 798 eram o mesmo trabalho depositado duas vezes. O critério é
  mesmo título e autor parecido (ordem invertida, erro de digitação); título sozinho juntaria dezenas de "Relatório de estágio".
- **Duas regras corrigidas também na coleta semanal:** coleção de portarias, editais e regimentos só aceita o que se declara TCC; e a
  coleção-depósito só aceita nota de defesa que cite a UFSC, senão uma tese da USP ou da UFRGS virava do programa homônimo daqui.
- **Em aberto: cerca de 4.075 teses e dissertações antigas da UFSC** nas coleções "Teses e dissertações do Centro ...". A nota diz só o
  centro, sem o programa, e o Sabemos se organiza por programa. Entrar exige decidir como mostrá-las.
- O `IdDoesNotExist` do Sickle não herda de `OAIError`: capturar só o segundo derruba a passada.
- Dependências, tabelas e migrations novas: nenhuma. O índice do Supabase só recebe os registros quando for reconstruído.

## 2026-12-25 · Iniciação científica e eventos num catálogo à parte (ADR 008)

- **15.448 registros novos em `coletas/extra/`:** 7.208 de iniciação científica (90 coleções) e 8.240 de 14 eventos. Os números do
  acervo não mudaram (97.224), nem o catálogo de busca principal, que o índice no Supabase espelha.
- **Na seleção, `cursosTcc` guarda tudo o que não é pós-graduação.** Quem mostra "TCC" na tela precisa excluir `ehColecaoExtra(nome)`.
  Lição: os testes passavam e a tela chamava o ENSUS de TCC no dossiê e no Dashboard; só apareceu abrindo o app.
- **O manifesto usa a chave `extra/…`, e não `coletas/extra/…`:** `idade-indice.ts` compara todo nome que começa por `coletas/`, e o
  índice passaria a parecer de outra versão.
- **A prévia das coleções tem teto de 128 KB (teste) e está em 126 KB.** Listar a coleção de cada edição estourava (757
  identificadores); a coleção guarda só a comunidade ou o evento de origem. A próxima leva de coleções vai exigir rever o teto.
- **Metadado de evento é irregular:** o ano vem como "08-09" ou "1022" (vale o do nome da edição), e cerca de 1.200 registros traziam
  todas as palavras-chave num campo só, separadas por vírgula ou ponto (`separar_palavras`).
- **`/rest/communities` lista só 195 comunidades.** Para achar as demais, partir do handle e descer por `expand=subCommunities,collections`.
- Etiqueta longa ao lado do nome espreme o nome no celular: o catálogo foi para a linha das contagens.
- **UFSCão e MCP leem os tipos novos por tabelas próprias no índice** (`indice/extras.sql`: `trabalho_extra`, `trabalho_extra_pessoa`,
  duas views em `consulta` e `panorama_extras`). O que conta a partir de `registro` não mudou. Com os 15.448 registros num Postgres
  local, a busca de tema levou de 18 a 754 ms, dentro dos 3 s do papel anônimo.
- **Quem cria essas tabelas é a própria carga, na mesma transação.** Aplicar o SQL antes dos dados deixaria a view vazia no dicionário,
  e o modelo responderia "zero" com cara de certo. Até a carga rodar, o app recebe 404 e a resposta não fala dos tipos novos.
- **Palavra-chave dos extras vem sem acento e o dicionário `portuguese` não tira acento:** `panorama_extras` procura os termos nas duas
  formas. Sem isso, "gestão universitária" não casava com "gestao universitaria".
- **O catálogo que o UFSCão usa para abrir citações não tem os extras** (ficam em `busca-extra-*`). Sem tratamento, clicar em `[n]` levava
  ao site da UFSC em vez do dossiê; agora a própria fonte diz a coleção (`abrirFonte`). Lição: citação nova pede clicar nela na tela.
- **Ressalva geral do prompt vira afirmação falsa quando entra um conjunto novo** (2026-12-25): "pessoas foram unificadas" valia só para teses
  e TCCs, e o UFSCão a repetiu num ranking de iniciação científica, onde não há unificação. Ao acrescentar um conjunto, reler TODAS as regras fixas do prompt.
- **Autor da CAPES sem link apesar de estar no Sabemos** (2026-12-25): a ponte das pessoas vinha só de teses até 2024 com a pessoa como
  orientadora principal; quem orienta TCC, coorienta ou orientou em 2025 ficava fora (Bruno Catarino Bispo). Agora o nome completo também liga (`pessoasPeloNome`, ADR 007). Comparar na ORDEM: "Silva Souza" e "Souza Silva" têm
  as mesmas partes e são pessoas diferentes. A tabela `ponte_pessoa_ri` passou a aceitar `teses` = 0: aplicar o `producao.sql` ANTES da carga,
  senão a restrição antiga derruba a carga inteira.
- Os testes de SQL no PGlite conseguem rodar o `schema.sql` inteiro: criar antes o schema `extensions` e os papéis `anon`,
  `authenticated` e `service_role`.
- Tabelas novas: duas (`trabalho_extra`, `trabalho_extra_pessoa`), criadas pela carga do índice. Dependências novas: nenhuma.

## 2026-12-25 · Painel do dono em `/admin` (primeira etapa)

- **O que é:** visitas (Cloudflare Web Analytics), feedback do UFSCão (Supabase) e consumo da cortesia (Durable Object), numa página montada
  no Worker, sem JavaScript (`worker/admin.ts`, `worker/admin-pagina.ts`). Não é outro app: subdomínio pediria outro projeto e outro deploy.
- **`ctx.access` não chega a Worker com arquivos estáticos** (documentação do Cloudflare): o Access protege o caminho, mas o código não vê
  quem entrou. O painel confere o token `Cf-Access-Jwt-Assertion` com `jose` e fecha se `ACCESS_AUD` estiver vazio. Lição: `jwtVerify`
  com `audience` ausente não confere a etiqueta; testar a configuração vazia.
- **O Web Analytics já estava ligado em toda a zona** (injeção automática no HTML), mas não separa telas: o Sabemos navega pelo `#`, e tudo
  conta como `/`. Também não aceita evento próprio. Contar telas e perguntas exige contador nosso (segunda etapa, em aberto).
- **As visitas com mais de uma semana vêm de amostra de 1 em 10**, e um pedido que junta tudo devolve até os dias recentes nessa resolução (25/12:
  7 visitas viravam 10). O painel pede a última semana à parte e avisa quando há estimativa.
- **`Cache-Control: no-transform` no `/admin` impede a injeção do Web Analytics**, para o painel não contar como visita.
- **Importar `src/lib/feedback.ts` no Worker puxava `document` pelos tipos** de `recorte-remoto.ts`; o módulo deixou de importar.
- **A porta 8787 pode ser de outro `wrangler dev`:** o meu caiu e os testes responderam pelo do vizinho, com outra configuração. Lição: conferir
  quem escuta na porta antes de confiar na resposta.
- **Aplicação "Painel do Sabemos" criada no Access** para `sabemos.gustavosimas.com/admin`, com código por e-mail e só para o dono; a
  etiqueta está em `ACCESS_AUD` (`wrangler.jsonc`). Apagar e recriar a aplicação muda a etiqueta, e o painel fecha até atualizá-la.
- **Publicado em 2026-12-26 (PR 46), com os segredos `CF_ANALYTICS_TOKEN` e `INDICE_CHAVE_SECRETA` gravados.** Conferido com o login do dono:
  11 visitas e 17 páginas em 7 dias, iguais às do Cloudflare. `wrangler secret put` fora de `ecograd-web` pede `--name sabemos`.
- Dependência direta nova: `jose` (já vinha com o SDK do MCP). Tabelas e migrations novas: nenhuma.

## 2026-12-26 · Contadores anônimos e Cristal no painel `/admin` (segunda etapa)

- **Somas no Durable Object, e não numa tabela do Supabase**, como estava previsto: a classe `CotaCortesia` já existia e soma sem corrida; a
  instância `uso` guarda um registro por dia (`uso-AAAA-MM-DD`, UTC). Nada é apagado: são poucas dezenas de números por dia.
- **`POST /api/uso` é público**, então só aceita a lista de `src/lib/uso.ts`, do próprio site e com limite por IP (não guardado). Mesmo assim
  alguém pode inflar os números de propósito: servem de termômetro, não de auditoria. Ferramenta do MCP só o servidor conta.
- **Evento novo entra em `src/lib/uso.ts`**; o Worker e o painel leem a mesma lista. Arquivo baixado conta em `baixarArquivo` e
  `baixarDataUrl`: quem fizer download por fora deles fica sem contagem (o relatório fazia, e passou a usar `baixarArquivo`).
- **O painel usa a folha de estilos do app**, achada no `index.html` publicado (o nome muda a cada build), e o script de aparência dele,
  liberado na CSP pelo sha256. Se o `<head>` mudar de forma, o painel abre sem estilo: `tests/admin.test.ts` confere com o arquivo real.
- **Navegador embutido com o painel oculto não serve para conferir animação**: a transição entre páginas (`@view-transition`) abortava com
  "Page already revealed", e uma captura mostrou texto cinza que não existia. Num Chrome à parte, com clique real, ela roda em cerca de
  430 ms nos três períodos e não aparece com movimento reduzido.
- Dependências, tabelas e migrations novas: nenhuma.
