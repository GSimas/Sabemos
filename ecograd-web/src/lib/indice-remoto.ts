/**
 * Cliente do índice da Etapa 2 (ADR 001, revisado pelo ADR 003).
 *
 * O índice é um Postgres no Supabase que guarda o acervo inteiro com o texto
 * dos resumos indexado. É o que permite responder panorama temático na tela
 * inicial sem baixar coleção nenhuma — 79% de revocação contra os 46% da busca
 * por rótulo, medidos contra a triagem assinada.
 *
 * Três regras do ADR moram aqui:
 *
 * **D1 — o índice é derivado, e pode estar atrás.** `indice_meta` guarda o
 * sha256 das duas bases que o geraram **e dos lotes da coleta semanal**, e o
 * `manifest.json` publicado guarda os mesmos hashes. Comparar os dois é a
 * checagem de idade, e ela é obrigatória: sem ela, o índice envelhece em
 * silêncio e responde sobre uma base que não é mais a que o usuário vê na tela.
 *
 * Os lotes contam separado porque as bases **nunca são reescritas**: a coleta
 * semanal acrescenta `coletas/<data>.json.gz`, o site aplica por cima, e os
 * hashes das duas bases continuam idênticos. Comparar só elas dizia "em dia"
 * sobre um índice sem os documentos da última coleta.
 *
 * **D1 de novo — se cair, o resto continua inteiro.** Nenhuma falha daqui pode
 * derrubar a conversa: `estadoDoIndice` nunca lança, e devolve o motivo da
 * indisponibilidade para a resposta declarar em vez de silenciar.
 *
 * A chave é a publicável (`anon`), pública por desenho: o RLS é somente leitura
 * e não existe tabela de escrita alcançável (o feedback do UFSCão entra só pela
 * função `enviar_feedback`, que grava e não lê). Ela não é segredo, e por isso vai
 * em `VITE_`, ao contrário da `service_role`, que só existe na carga.
 */

import { BASE_POS, BASE_TCC, indiceConfere } from './idade-indice';
import { CHAVE_INDICE, URL_INDICE, indiceConfigurado } from './config-indice';

export { indiceConfigurado };

const TEMPO_LIMITE = 8000;

export interface EstadoIndice {
  disponivel: boolean;
  /** Falso quando o índice foi gerado de bases diferentes das publicadas. */
  atualizado: boolean;
  baseVersion: string | null;
  geradoEm: string | null;
  /** Por que não dá para usar, quando não dá. Texto para a resposta declarar. */
  motivo?: string;
}

const INDISPONIVEL = (motivo: string): EstadoIndice =>
  ({ disponivel: false, atualizado: false, baseVersion: null, geradoEm: null, motivo });

async function rpc<T>(funcao: string, argumentos: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${URL_INDICE}/rest/v1/rpc/${funcao}`, {
    method: 'POST',
    headers: { apikey: CHAVE_INDICE, authorization: `Bearer ${CHAVE_INDICE}`, 'content-type': 'application/json' },
    body: JSON.stringify(argumentos),
    signal: AbortSignal.timeout(TEMPO_LIMITE),
  });
  if (!r.ok) throw new Error(`índice respondeu ${r.status}`);
  return r.json() as Promise<T>;
}

/**
 * Estado do índice, comparado com a base publicada. Nunca lança: o chamador
 * recebe `disponivel: false` com o motivo, e a conversa segue pelo catálogo.
 */
export async function estadoDoIndice(): Promise<EstadoIndice> {
  if (!indiceConfigurado()) return INDISPONIVEL('O índice não está configurado nesta instalação.');
  try {
    const [metaResposta, manifesto] = await Promise.all([
      fetch(`${URL_INDICE}/rest/v1/indice_meta?select=base_version,sha256_pos,sha256_tcc,sha256_lotes,gerado_em`, {
        headers: { apikey: CHAVE_INDICE, authorization: `Bearer ${CHAVE_INDICE}` },
        signal: AbortSignal.timeout(TEMPO_LIMITE),
      }),
      fetch('/data/manifest.json', { cache: 'no-store', signal: AbortSignal.timeout(TEMPO_LIMITE) }),
    ]);
    if (!metaResposta.ok) return INDISPONIVEL(`O índice respondeu ${metaResposta.status}.`);

    const linhas = await metaResposta.json() as Array<{ base_version: string; sha256_pos: string; sha256_tcc: string; sha256_lotes: string | null; gerado_em: string }>;
    const meta = linhas[0];
    // Carga interrompida deixa as tabelas parciais e `indice_meta` vazia, de
    // propósito: sem o carimbo final, o índice não responde sobre meia base.
    if (!meta) return INDISPONIVEL('O índice está sem carimbo de carga concluída.');

    let atualizado = true;
    if (manifesto.ok) {
      const { files } = await manifesto.json() as { files?: Record<string, string> };
      if (files?.[BASE_POS] && files?.[BASE_TCC]) atualizado = await indiceConfere(meta, files);
    }
    return { disponivel: true, atualizado, baseVersion: meta.base_version, geradoEm: meta.gerado_em };
  } catch (erro) {
    const fora = erro instanceof DOMException && erro.name === 'TimeoutError';
    return INDISPONIVEL(fora ? 'O índice não respondeu a tempo.' : 'Não foi possível falar com o índice.');
  }
}

export interface AchadoNoIndice { documento_id: string; titulo: string; aderencia: number }

/**
 * Recorte temático sobre o acervo inteiro, lendo o texto do resumo.
 *
 * O limite padrão é a profundidade da decisão D8 — 15 a 25 resumos por
 * pergunta —, e é onde a medição encontrou o melhor par: 79% de revocação com
 * 76% de precisão. Subir o limite melhora a revocação e derruba a precisão.
 */
export const buscarNoIndice = (consulta: string, limite = 25) =>
  rpc<AchadoNoIndice[]>('buscar_texto', { consulta, limite });

/** Os termos que o acervo usa para o tema, e que a consulta literal não alcança. */
export const tesauroDoIndice = (consulta: string, termos = 8) =>
  rpc<Array<{ lexema: string; na_semente: number; no_acervo: number; lift: number }>>('tesauro', { consulta, termos });

export interface PanoramaIndice {
  registros: number; trabalhos_distintos: number; com_resumo: number; sem_resumo: number;
  colecoes: number; base_version: string; unidade: string;
}
export const panoramaDoIndice = () => rpc<PanoramaIndice[]>('contar_acervo');

export const serieDoIndice = (colecao?: string) =>
  rpc<Array<{ ano: number; registros: number; em_coleta: boolean }>>('serie_anual', { colecao_filtro: colecao ?? null });

export const colecaoNoIndice = (nome: string) =>
  rpc<Array<{ colecao: string; registros: number; trabalhos_distintos: number; sem_resumo: number; ano_min: number; ano_max: number; niveis: string }>>(
    'recorte_da_colecao', { nome });

export const pessoaNoIndice = (nome: string) =>
  rpc<Array<{ grafia: string; papel: string; registros: number; trabalhos_distintos: number; colecoes: number; unidade: string }>>(
    'pessoa_no_indice', { nome });

export const macrotemasDoIndice = (limite = 10) =>
  rpc<Array<{ macrotema: string; registros: number; origem: string }>>('top_macrotemas', { limite });

/**
 * SQL do modelo, executado como `consulta_leitor` sobre as views do schema
 * `consulta` (ADR 004). O banco recusa escrita, múltiplas instruções e o que
 * passar de 3 segundos; o erro volta com a mensagem do Postgres, que é o que o
 * modelo precisa para corrigir a consulta.
 */
export async function consultarIndice(sql: string, limite = 200): Promise<{ linhas: Record<string, unknown>[]; truncado: boolean }> {
  const r = await fetch(`${URL_INDICE}/rest/v1/rpc/consultar`, {
    method: 'POST',
    headers: { apikey: CHAVE_INDICE, authorization: `Bearer ${CHAVE_INDICE}`, 'content-type': 'application/json' },
    body: JSON.stringify({ consulta_sql: sql, limite }),
    signal: AbortSignal.timeout(TEMPO_LIMITE),
  });
  const corpo = await r.json().catch(() => null) as { linhas?: Record<string, unknown>[]; truncado?: boolean; message?: string } | null;
  if (!r.ok) throw new Error(corpo?.message ?? `índice respondeu ${r.status}`);
  return { linhas: corpo?.linhas ?? [], truncado: corpo?.truncado === true };
}

/** O esquema consultável, que o modelo lê antes de escrever SQL. */
export const dicionarioDoIndice = () =>
  consultarIndice('select visao, descricao_visao, coluna, tipo, descricao from dicionario', 1000)
    .then((r) => r.linhas as unknown as import('./ufscao-acervo').LinhaDicionario[]);

/**
 * Panorama exato e amostra representativa de um tema. Tema muito amplo pode
 * passar dos 3 segundos com o cache do banco frio; a segunda tentativa costuma
 * achar o cache quente, então repete uma vez antes de desistir.
 */
export async function panoramaTematico(grupos: string[][], filtros: { colecao?: string; ano_min?: number; ano_max?: number } = {}, vetor: number[] | null = null, amostra = 20) {
  const corpo = {
    grupos, amostra, colecao_filtro: filtros.colecao ?? null, ano_min: filtros.ano_min ?? null, ano_max: filtros.ano_max ?? null,
    vetor: vetor ? `[${vetor.join(',')}]` : null,
  };
  try {
    return await rpc<import('./ufscao-acervo').Panorama>('panorama_tematico', corpo);
  } catch {
    return rpc<import('./ufscao-acervo').Panorama>('panorama_tematico', corpo);
  }
}

/**
 * O mesmo tema na iniciação científica e nos trabalhos de evento (ADR 008), contados à parte. `null` quando o índice
 * é anterior a `indice/extras.sql`: aí a resposta não fala deles, em vez de dizer que não há nenhum.
 */
export async function panoramaExtras(grupos: string[][], filtros: { colecao?: string; ano_min?: number; ano_max?: number } = {}, amostra = 6) {
  const r = await fetch(`${URL_INDICE}/rest/v1/rpc/panorama_extras`, {
    method: 'POST',
    headers: { apikey: CHAVE_INDICE, authorization: `Bearer ${CHAVE_INDICE}`, 'content-type': 'application/json' },
    body: JSON.stringify({ grupos, amostra, colecao_filtro: filtros.colecao ?? null, ano_min: filtros.ano_min ?? null, ano_max: filtros.ano_max ?? null }),
    signal: AbortSignal.timeout(TEMPO_LIMITE),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`índice respondeu ${r.status}`);
  return r.json() as Promise<import('./ufscao-acervo').PanoramaExtras>;
}

export const registrosDoTituloNoIndice = (titulo: string) =>
  rpc<Array<{ documento_id: string; titulo: string; colecao: string; ano: number; url: string }>>(
    'registros_do_titulo', { titulo_busca: titulo });

export interface ObrasDoTema {
  consulta: string | null;
  /** Obras que casaram os termos — o total exato do tema (D2: sem o vetor). */
  obras: number;
  /** Quantas delas têm resumo utilizável: são as que dá para ler. */
  com_resumo: number;
  teto: number;
  /** Até `teto` ids, em ordem de aderência. É essa ordem que numera as citações. */
  ids: string[];
}

/**
 * Todas as obras do tema, para o "Aprofundar" da fase C — só a lista de ids,
 * que é o que custa caro montar. Os resumos vêm depois, por `resumosDasObras`.
 *
 * Medido em 17/09/2026 contra o acervo: o recorte de Q10 (121 obras) sai em
 * 0,6 s, e "gestão do conhecimento" (1.186 obras) oscilou entre 1,0 s e 2,8 s —
 * perto demais do teto de 3 s do papel anônimo. Por isso a segunda tentativa,
 * que costuma achar o cache quente; e por isso o estouro vira uma frase que diz
 * o que fazer, em vez de "índice respondeu 500". Tema desse porte chega aqui:
 * `panorama_tematico` o conta, então a tela oferece o botão.
 */
export async function obrasDoTema(
  grupos: string[][], filtros: { colecao?: string; ano_min?: number; ano_max?: number } = {}, teto?: number,
): Promise<ObrasDoTema> {
  const corpo = {
    grupos, colecao_filtro: filtros.colecao ?? null, ano_min: filtros.ano_min ?? null, ano_max: filtros.ano_max ?? null,
    ...(teto ? { teto } : {}),
  };
  for (let tentativa = 0; ; tentativa += 1) {
    const r = await fetch(`${URL_INDICE}/rest/v1/rpc/obras_do_tema`, {
      method: 'POST',
      headers: { apikey: CHAVE_INDICE, authorization: `Bearer ${CHAVE_INDICE}`, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE),
    });
    if (r.ok) return await r.json() as ObrasDoTema;
    const erro = await r.json().catch(() => null) as { code?: string; message?: string } | null;
    // 57014 é `statement_timeout` do Postgres.
    if (erro?.code === '57014') {
      if (tentativa === 0) continue;
      throw new Error('O tema tem obras demais para listar dentro do limite de tempo do banco. Dá para aprofundar um recorte menor: restrinja por programa ou por período e pergunte de novo.');
    }
    throw new Error(erro?.message ?? `índice respondeu ${r.status}`);
  }
}

export interface ObraComResumo {
  documento_id: string; titulo: string; ano: number | null; colecao: string;
  nivel: string | null; url: string | null; autores: string[] | null; orientador: string | null; resumo: string;
}

/**
 * Resumo completo de uma página de obras, na ordem em que os ids vêm. A função
 * do banco corta em 200 ids por chamada e não avisa; quem chama pagina em 100,
 * bem abaixo disso. Medido: 100 resumos são cerca de 270 KB em 0,4 s.
 */
export const resumosDasObras = (ids: readonly string[]) => rpc<ObraComResumo[]>('resumos_das_obras', { ids });
