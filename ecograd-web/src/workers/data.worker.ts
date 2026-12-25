/// <reference lib="webworker" />
/**
 * Worker de ingestão. Baixa, descomprime e filtra as bases `.json.gz` fora da
 * main thread — o `JSON.parse` de centenas de MB bloquearia a UI por segundos.
 * Só os documentos já filtrados atravessam a fronteira do worker.
 */
import { versaoPublicada } from '../lib/base-version';
import { carregarManifestoColecoes, type CollectionManifest } from '../lib/collection-loader';
import type { Documento } from '@/types';
import { carregarBasePPG, carregarBaseTCC, nomesExtras, normalizarDocumentos } from '../lib/data-loader';
import { recortarDocs, resumoRecorte, type ItemRecorte } from '../lib/recorte';
import { registrosDoRecorte, type ConfigIndice, type RegistroRemoto } from '../lib/recorte-remoto';
import { chaveBusca } from '../lib/utils';

export interface DataWorkerRequest {
  type: 'carregar';
  programas: string[];
  cursosTcc: string[];
  objetivo?: string;
  /** Itens que delimitam a análise. Vazio: as coleções inteiras. */
  recorte?: ItemRecorte[];
  /**
   * Recorte servido pelo índice (ADR 005). Ausente, o recorte é feito sobre as
   * coleções baixadas, como sempre foi.
   */
  indice?: ConfigIndice;
  /**
   * Coleções a baixar se o índice não servir o recorte. Com o índice, `programas`
   * e `cursosTcc` são todas as coleções dos itens — o banco traz só os registros
   * deles —, e baixá-las inteiras passaria do orçamento de download. Ausente:
   * as próprias `programas` e `cursosTcc`.
   */
  reserva?: SelecaoCarregada;
}

export interface SelecaoCarregada { programas: string[]; cursosTcc: string[] }

/** De onde vieram os registros: do índice (ADR 005) ou das coleções baixadas inteiras. */
export type OrigemRecorte = 'indice' | 'colecoes';

/**
 * O índice devia servir o recorte e não serviu, e a reserva deixou coleções de
 * fora: a análise é menor que o que a busca mostrou, sem que ninguém tenha escolhido isso.
 */
export interface RecorteIncompleto { omitidas: number; motivo: string }

export type DataWorkerResponse =
  | { type: 'progress'; text: string; value?: number | null }
  /**
   * `selecao` é o que de fato foi carregado: a reserva, quando o índice não serviu.
   * `motivoIndice` diz por que o índice, consultado, não serviu.
   */
  | { type: 'pronto'; docs: Documento[]; baseVersion: string; origem: OrigemRecorte; selecao: SelecaoCarregada; motivoIndice?: string }
  | { type: 'error'; message: string };

/** Percentual da barra reservado aos downloads; o restante cobre a consolidação. */
const DOWNLOADS_ATE = 95;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function responder(msg: DataWorkerResponse): void {
  ctx.postMessage(msg);
}

/** Baixa coleções inteiras da CDN. Os downloads ocupam a barra a partir de `inicio`. */
async function baixarColecoes(programas: string[], cursosTcc: string[], manifest: CollectionManifest, inicio = 0): Promise<Documento[]> {
  const combinados: Documento[] = [];
  // Os downloads ocupam a barra até DOWNLOADS_ATE; o resto fica para a
  // consolidação, que roda depois e não tem progresso próprio. Cada base
  // recebe a fatia proporcional ao número de coleções que ela vai baixar.
  const total = programas.length + cursosTcc.length;
  const fatia = (base: number, peso: number) => (text: string, fracao: number) =>
    responder({ type: 'progress', text, value: Math.round(inicio + (DOWNLOADS_ATE - inicio) * (base + peso * fracao)) });
  const pesoPpg = total ? programas.length / total : 0;

  if (programas.length > 0) {
    for (const doc of await carregarBasePPG(programas, undefined, manifest, fatia(0, pesoPpg))) combinados.push(doc);
  }
  if (cursosTcc.length > 0) {
    for (const doc of await carregarBaseTCC(cursosTcc, undefined, manifest, fatia(pesoPpg, 1 - pesoPpg))) combinados.push(doc);
  }
  return combinados;
}

/**
 * O recorte pelo índice: só as coleções escolhidas inteiras vêm da CDN, e os
 * registros dos itens vêm do banco. `null` quando não há item a pedir; `{ motivo }`
 * quando o índice não serve — e aí o chamador segue pelo caminho das coleções.
 */
async function carregarPeloIndice(
  indice: ConfigIndice, programas: string[], cursosTcc: string[], recorte: ItemRecorte[], manifest: CollectionManifest,
): Promise<Documento[] | { motivo: string } | null> {
  const itens = recorte.filter((i) => i.tipo !== 'Coleção');
  if (!itens.length) return null;
  // O índice não tem iniciação científica nem eventos: essas coleções vêm da CDN, e o recorte as filtra depois.
  const extras = nomesExtras(cursosTcc, manifest);
  if (programas.length + cursosTcc.length === extras.length) return null;
  responder({ type: 'progress', text: 'Buscando os registros do recorte no índice...', value: 5 });
  const files = (manifest as CollectionManifest & { files?: Record<string, string> }).files;
  const resposta = await registrosDoRecorte(indice, itens, files);
  // Zero registros com o índice em dia seria o mesmo zero nas coleções — a não
  // ser que as chaves divergissem. As coleções conferem de graça nesse caso raro.
  const motivo = !resposta.ok ? resposta.motivo : !resposta.registros.length ? 'nenhum registro no índice' : null;
  if (!resposta.ok || motivo) {
    responder({ type: 'progress', text: `O índice não serviu o recorte (${motivo}). Baixando as coleções...`, value: 5 });
    return { motivo: motivo ?? 'resposta inválida' };
  }
  // Uma coleção que entrou de propósito no recorte vem inteira, como antes.
  const chave = (n: string) => chaveBusca(n.trim());
  const inteiras = new Set(recorte.filter((i) => i.tipo === 'Coleção').map((i) => chave(i.nome)));
  const progs = programas.filter((p) => inteiras.has(chave(p)));
  const cursos = cursosTcc.filter((c) => inteiras.has(chave(c)) || extras.includes(c));
  const baixadas = new Set([...progs, ...cursos].map(chave));
  const daCdn = await baixarColecoes(progs, cursos, manifest, 10);
  // O que o banco trouxe de uma coleção já baixada inteira já está em `daCdn`.
  // Com catálogo extra na seleção, o banco só completa as coleções escolhidas: quem marcou só a iniciação
  // científica de uma pessoa não pediu as teses dela.
  const pedidas = new Set([...programas, ...cursosTcc].map(chave));
  const doBanco = resposta.registros.filter((x: RegistroRemoto) => {
    const colecao = chave(String(x.r.programa_origem ?? ''));
    return !baixadas.has(colecao) && (!extras.length || pedidas.has(colecao));
  });
  const docs = [...daCdn, ...normalizarDocumentos(doBanco.map((x) => x.r))];
  const colecoes = new Set(doBanco.map((x) => String(x.r.programa_origem ?? ''))).size;
  const inteirasTexto = baixadas.size ? `, mais ${baixadas.size} ${baixadas.size === 1 ? 'coleção inteira' : 'coleções inteiras'}` : ', sem baixar coleção inteira';
  responder({ type: 'progress', text: `Recorte pelo índice: ${doBanco.length} registros de ${colecoes} coleções${inteirasTexto}.`, value: DOWNLOADS_ATE });
  return docs;
}

ctx.addEventListener('message', async (evento: MessageEvent<DataWorkerRequest>) => {
  const { programas, cursosTcc, recorte = [], indice, reserva } = evento.data;
  try {
    responder({ type: 'progress', text: 'Lendo o catálogo de coleções...', value: 0 });
    const manifest = await carregarManifestoColecoes();
    const baseVersion = manifest.version;
    const tentativa = indice ? await carregarPeloIndice(indice, programas, cursosTcc, recorte, manifest) : null;
    const peloIndice = Array.isArray(tentativa) ? tentativa : null;
    const motivoIndice = tentativa && !Array.isArray(tentativa) ? tentativa.motivo : undefined;
    const selecao = peloIndice ? { programas, cursosTcc } : reserva ?? { programas, cursosTcc };
    const combinados = peloIndice ?? await baixarColecoes(selecao.programas, selecao.cursosTcc, manifest);

    responder({ type: 'progress', text: `Consolidando ${combinados.length} documentos...`, value: DOWNLOADS_ATE });
    if (!combinados.length) throw new Error('Nenhum documento encontrado para a seleção atual.');
    // O recorte é aplicado aqui, e não na main thread: só os documentos do item
    // escolhido atravessam a fronteira do worker e ocupam memória na página.
    const docs = recortarDocs(combinados, recorte);
    if (!docs.length) throw new Error(`Nenhum documento das coleções corresponde a ${resumoRecorte(recorte)}. A busca usa um catálogo do acervo inteiro; o recorte local pode estar defasado.`);
    if (await versaoPublicada() !== baseVersion) throw new Error('A base foi atualizada durante a leitura. Reinicie o carregamento.');
    responder({ type: 'pronto', docs, baseVersion, origem: peloIndice ? 'indice' : 'colecoes', selecao, ...(motivoIndice ? { motivoIndice } : {}) });
  } catch (erro) {
    responder({ type: 'error', message: erro instanceof Error ? erro.message : String(erro) });
  }
});
