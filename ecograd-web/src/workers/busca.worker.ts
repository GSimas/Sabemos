/// <reference lib="webworker" />
/**
 * Worker do catálogo de busca do acervo inteiro.
 *
 * O catálogo tem ~5 MB comprimidos e centenas de milhares de nomes. Baixar,
 * descomprimir, fazer o parse e normalizar cada nome na main thread travava a
 * página por segundos ao focar a busca, e varrer todos os nomes a cada tecla
 * atrasava a digitação. Aqui o catálogo é preparado uma vez e responde às
 * consultas; a página só recebe as dezenas de resultados que vai mostrar.
 *
 * Chega em duas partes (`scripts/busca-index.mjs`): pessoas, palavras-chave e
 * macrotemas primeiro, os títulos depois. Até o catálogo estar inteiro, cada
 * consulta vai ao índice no Supabase quando ele está ligado (ADR 006), e cai na
 * parte já baixada quando ele falha — a resposta diz se foi completa.
 *
 * Quem precisa do índice inteiro na página (conversa, dossiê, nuvens) o recebe
 * em lotes pequenos, cada um processado numa tarefa curta, junto das chaves já
 * normalizadas — ninguém normaliza de novo.
 */
import {
  anexarTitulos, calcularChaves, carregarParteBusca, casarNoAcervo, juntarPapeis, lerManifestoBusca, ordenarAchados, tamanhosDasColecoes,
  type ChavesProntas, type IndiceBusca, type ManifestoBusca, type ResultadoBusca,
} from '../lib/busca-global';
import { buscarNoServidor, servidorResponde } from '../lib/busca-remota';
import type { ConfigIndice } from '../lib/recorte-remoto';
import { termosBusca } from '../lib/utils';

export type PedidoBusca =
  | { tipo: 'preparar'; id: number }
  | { tipo: 'completar'; id: number }
  | { tipo: 'buscar'; id: number; consulta: string; limite: number; remoto?: ConfigIndice }
  | { tipo: 'exportar'; id: number };

/** De onde veio a resposta, e se ela já considera o acervo inteiro (com os títulos). */
export interface AchadosBusca {
  itens: ResultadoBusca[]; completo: boolean; origem: 'local' | 'servidor';
  /** Achados na iniciação científica e nos eventos (ADR 008), à parte para não somar aos registros de ninguém. */
  extras: ResultadoBusca[];
}

export type RespostaBusca =
  | { tipo: 'pronto'; id: number; total: number }
  | { tipo: 'completo'; id: number; total: number }
  | ({ tipo: 'achados'; id: number } & AchadosBusca)
  | { tipo: 'lote'; id: number; itens: IndiceBusca['itens']; chaves: string[]; excecoes: Array<[number, string]> }
  | { tipo: 'fim'; id: number; schema: 1; tipos: IndiceBusca['tipos']; colecoes: IndiceBusca['colecoes'] }
  | { tipo: 'erro'; id: number; mensagem: string };

/** Itens por mensagem: pequeno o bastante para a página desserializar cada lote sem tarefa longa. */
const LOTE = 5000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const responder = (msg: RespostaBusca) => ctx.postMessage(msg);

/**
 * `chaveBusca` passa por `normalize('NFD')`, e no V8 a chave de um nome
 * acentuado fica com dois bytes por caractere mesmo depois de perder os
 * acentos. Uma volta pelo JSON devolve as mesmas chaves com um byte por
 * caractere — cerca de 6 MB a menos no catálogo inteiro. Vai em lotes, depois
 * que a busca já responde, e cada lote devolve a vez às consultas: trocar uma
 * chave pela cópia compacta não muda resultado nenhum. Um cursor só, porque os
 * títulos chegam depois e entram na mesma fila.
 */
const COMPACTAR = 20000;
let compactadas = 0;
let compactando = false;
function compactarAosPoucos(chaves: string[]) {
  if (compactando) return;
  compactando = true;
  const passo = () => {
    const fim = Math.min(chaves.length, compactadas + COMPACTAR);
    const compactas = JSON.parse(JSON.stringify(chaves.slice(compactadas, fim))) as string[];
    for (let i = compactadas; i < fim; i++) chaves[i] = compactas[i - compactadas];
    compactadas = fim;
    if (compactadas < chaves.length) setTimeout(passo, 0);
    else compactando = false;
  };
  setTimeout(passo, 0);
}

interface Catalogo extends ChavesProntas { indice: IndiceBusca; completo: boolean }

// Uma falha de rede não pode ficar guardada: a próxima tentativa baixa de novo.
let manifesto: Promise<ManifestoBusca> | null = null;
function lerManifesto() {
  manifesto ??= lerManifestoBusca();
  manifesto.catch(() => { manifesto = null; });
  return manifesto;
}

let nomes: Promise<Catalogo> | null = null;
let titulos: Promise<Catalogo> | null = null;
let catalogo: Catalogo | null = null;

/** Resolve com a primeira parte pronta para buscar, e já pede os títulos. */
function preparar() {
  if (nomes) return nomes;
  nomes = lerManifesto().then((m) => carregarParteBusca('nomes', m)).then((indice) => {
    catalogo = { indice, ...calcularChaves(indice), completo: false };
    compactarAosPoucos(catalogo.chaves);
    return catalogo;
  });
  nomes.catch(() => { nomes = null; });
  // Os títulos vêm logo atrás, sem ninguém pedir: quem abriu a busca vai precisar deles.
  nomes.then(() => completar()).catch(() => undefined);
  return nomes;
}

/** O catálogo extra, já com as chaves. Sem ele a busca principal segue igual, então a falha não derruba nada. */
let extra: (ChavesProntas & { indice: IndiceBusca }) | null = null;
const MAX_EXTRAS = 15;
async function prepararExtra() {
  if (extra) return;
  try {
    const m = await lerManifesto();
    if (!m.buscaExtra) return;
    const indice = await carregarParteBusca('extra', m);
    extra = { indice, ...calcularChaves(indice) };
  } catch (erro) {
    console.warn('A busca em iniciação científica e eventos não carregou.', erro);
  }
}
const buscarExtras = (termos: string[]) =>
  (extra ? juntarPapeis(ordenarAchados(extra.indice, casarNoAcervo(extra.chaves, termos), 500)).slice(0, MAX_EXTRAS) : []);

/** Resolve com o catálogo inteiro: os títulos anexados ao fim da primeira parte. */
function completar() {
  titulos ??= Promise.all([preparar(), lerManifesto().then((m) => carregarParteBusca('titulos', m)), prepararExtra()]).then(([c, parte]) => {
    if (!c.completo) {
      anexarTitulos(c.indice, parte, c);
      c.completo = true;
      // As posições guardadas da última consulta não incluem os títulos.
      ultima = null;
      compactarAosPoucos(c.chaves);
    }
    return c;
  });
  titulos.catch(() => { titulos = null; });
  return titulos;
}

/**
 * A última consulta e as posições que ela casou. Quando a nova consulta só
 * acrescenta ao que já foi digitado — cada termo antigo continua contido no
 * termo novo da mesma posição —, toda resposta nova está entre as antigas, e a
 * varredura se restringe a elas. É o caso comum de quem digita letra a letra.
 */
let ultima: { termos: string[]; posicoes: number[] } | null = null;
const refina = (novos: readonly string[], antigos: readonly string[]) =>
  antigos.length <= novos.length && antigos.every((t, j) => novos[j].includes(t));

/**
 * O índice no Supabase só é perguntado enquanto o catálogo não está inteiro, e
 * deixa de ser na primeira falha: fora do ar ou de outra versão, ele continuaria
 * assim, e cada tecla esperaria o tempo limite à toa.
 */
let servidorFora: string | null = null;

async function buscar(consulta: string, limite: number, remoto?: ConfigIndice): Promise<AchadosBusca> {
  const termos = termosBusca(consulta);
  if (termos.join('').length < 2) return { itens: [], completo: true, origem: 'local', extras: [] };
  if (remoto && !catalogo?.completo && !servidorFora && servidorResponde(termos)) {
    const m = await lerManifesto();
    const r = await buscarNoServidor(remoto, termos, limite, m.files, tamanhosDasColecoes(m));
    if (r.ok) return { itens: r.itens, completo: true, origem: 'servidor', extras: buscarExtras(termos) };
    servidorFora = r.motivo;
    console.info(`Busca pelo índice desligada nesta visita: ${r.motivo}. A busca usa o catálogo.`);
  }
  const c = await preparar();
  const candidatos = ultima && refina(termos, ultima.termos) ? ultima.posicoes : undefined;
  const achados = casarNoAcervo(c.chaves, termos, candidatos);
  ultima = { termos, posicoes: achados.map(([, i]) => i) };
  return { itens: ordenarAchados(c.indice, achados, limite), completo: c.completo, origem: 'local', extras: buscarExtras(termos) };
}

ctx.addEventListener('message', async (evento: MessageEvent<PedidoBusca>) => {
  const pedido = evento.data;
  try {
    if (pedido.tipo === 'preparar') {
      const c = await preparar();
      responder({ tipo: 'pronto', id: pedido.id, total: c.indice.itens.length });
    } else if (pedido.tipo === 'completar') {
      const c = await completar();
      responder({ tipo: 'completo', id: pedido.id, total: c.indice.itens.length });
    } else if (pedido.tipo === 'buscar') {
      responder({ tipo: 'achados', id: pedido.id, ...await buscar(pedido.consulta, pedido.limite, pedido.remoto) });
    } else {
      const { indice, chaves, excecoes } = await completar();
      for (let inicio = 0; inicio < indice.itens.length; inicio += LOTE) {
        const fim = Math.min(indice.itens.length, inicio + LOTE);
        const lote: Array<[number, string]> = [];
        for (let i = inicio; i < fim; i++) { const c = excecoes.get(i); if (c !== undefined) lote.push([i, c]); }
        responder({ tipo: 'lote', id: pedido.id, itens: indice.itens.slice(inicio, fim), chaves: chaves.slice(inicio, fim), excecoes: lote });
      }
      responder({ tipo: 'fim', id: pedido.id, schema: 1, tipos: indice.tipos, colecoes: indice.colecoes });
    }
  } catch (erro) {
    responder({ tipo: 'erro', id: pedido.id, mensagem: erro instanceof Error ? erro.message : String(erro) });
  }
});
