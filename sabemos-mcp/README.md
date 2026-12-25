# sabemos-mcp

O acervo acadêmico da UFSC indexado pelo [Sabemos](https://sabemos.gustavosimas.com) — **95.124
registros** de teses, dissertações e TCCs, **88.300 trabalhos distintos** em **261 coleções** — como
ferramentas de um assistente.

Os dados vêm do [Repositório Institucional da UFSC](http://repositorio.ufsc.br/). O Sabemos não
produz dado novo: coleta, normaliza e indexa o que já está depositado lá, e toda obra devolvida
preserva o link para a página original.

## Usar pela URL

```
https://sabemos.gustavosimas.com/mcp
```

É só colar esse endereço no assistente. Não há nada para instalar, nem conta, nem chave.

- **Claude (site, Desktop e celular):** em Configurações → Conectores, escolha adicionar um conector
  personalizado e cole a URL. O que for adicionado no site aparece nos outros.
- **Claude Code:**

  ```bash
  claude mcp add --transport http sabemos https://sabemos.gustavosimas.com/mcp
  ```

- **Cursor e outros clientes que leem um arquivo de configuração:**

  ```json
  { "mcpServers": { "sabemos": { "url": "https://sabemos.gustavosimas.com/mcp" } } }
  ```

O transporte é Streamable HTTP, sem sessão. Cada endereço IP pode chamar cerca de 120 ferramentas por
minuto, e um pedido pode ter até 64 KB. Acima disso, a resposta é `429` ou `413`.

## Usar na sua máquina, pelo npm

A alternativa para cliente que só aceita servidor local, ou para apontar para outro índice. Pede
Node.js 18 ou mais novo, e as ferramentas são as mesmas.

```bash
claude mcp add sabemos -- npx -y sabemos-mcp
```

Em qualquer outro cliente MCP, o mesmo comando:

```json
{ "mcpServers": { "sabemos": { "command": "npx", "args": ["-y", "sabemos-mcp"] } } }
```

O servidor roda por stdio e fala direto com o índice público. A chave que ele embute é a publicável
(`anon`), somente leitura, a mesma que o site já entrega a qualquer navegador. Para apontar para outra
instalação, defina `SABEMOS_INDICE_URL` e `SABEMOS_INDICE_CHAVE`.

## Ferramentas

| Ferramenta | Para quê |
| --- | --- |
| `panorama_tematico` | o retrato exato de um tema: total, distribuições, orientadores e amostra com resumo — comece por aqui |
| `iniciacao_cientifica_e_eventos` | o mesmo retrato na iniciação científica e nos anais de eventos, um conjunto à parte que nunca se soma aos outros |
| `obras_do_tema` | os ids de **todas** as obras do tema, para ler o conjunto inteiro em vez da amostra |
| `resumos_das_obras` | resumo completo, em páginas, na ordem que numera as citações |
| `consultar_sql` | um `SELECT` somente leitura sobre pessoas, orientações, coleções, rede |
| `dicionario` | o esquema consultável — leia antes de escrever SQL |
| `contar_acervo` | tamanho do acervo e versão do índice |
| `pessoa` | quem é, em que papel, com quantas obras; as 50 primeiras (até 200 com `limite`), com aviso se houver mais |
| `serie_anual` | registros por ano, com o ano ainda em coleta marcado |

Todas são somente leitura e vêm marcadas assim (`readOnlyHint`).

O tema não é uma string: é uma lista de **grupos de sinônimos**, combinados em E entre grupos e em OU
dentro de cada grupo. `[["empreendedorismo","empreendedora"],["feminino","mulheres"]]` acha o que
`"empreendedorismo feminino"` sozinho não acharia, porque o acervo escreve de outro jeito.

## Três coisas que o assistente precisa respeitar

**Contagem vem de SQL, não da amostra.** `panorama_tematico` devolve o total exato *e* uma amostra de
até 30 obras. Somar a amostra dá número errado com aparência de certeza.

**Registro e trabalho distinto são números diferentes.** A mesma obra catalogada em duas coleções
conta duas vezes como registro. Em SQL, obras é `count(distinct documento_id)`.

**O último ano está em coleta.** Ele aparece marcado com `em_coleta`. Tratá-lo como produção fechada
inventa uma queda que não existe.

Além disso: macrotema é classificação automática (NMF) da base, não categoria oficial do programa; e
a unificação de grafias de nomes é automática e conservadora, sem curadoria humana.

## Frescor

O índice é derivado das bases e reconstruído pelo GitHub Actions depois da coleta semanal, nas
madrugadas de segunda. `contar_acervo` devolve o `base_version` que identifica as bases que o
geraram.

## Teste

```bash
node test.mjs
```

Verifica os contratos contra o índice real — é o que este pacote é, então não há o que testar sem
rede.

## Sob o capô

`ferramentas.mjs` define as ferramentas uma vez só. `index.mjs` as serve por stdio, e o Worker do site
([`worker/mcp.ts`](https://github.com/GSimas/Sabemos/blob/main/ecograd-web/worker/mcp.ts)), por HTTP.
Nos dois casos quem responde é o PostgREST do índice, uma API HTTP pública documentada em [`docs/API.md`](https://github.com/GSimas/Sabemos/blob/main/docs/API.md). Tudo o
que este pacote faz, um `curl` também faz.
