/**
 * Produção declarada à CAPES ligada a uma tese do RI (ADR 007, etapa 4).
 *
 * Uma chamada a `producao_da_tese` (indice/producao.sql) traz a tese do catálogo
 * da CAPES ligada a este registro e as obras ligadas a ela. O carimbo da resposta
 * (`producao_meta`) precisa bater com a base e os lotes que o site publica: a
 * ponte foi feita com essa base, e uma ponte de outra versão poderia ligar a tese
 * à produção de outro trabalho.
 *
 * **Nunca é o único caminho, e falha não é ausência.** Índice fora do ar, de outra
 * versão ou com resposta estranha devolve o motivo; a página então diz que não
 * conseguiu consultar, e não que a tese não tem produção.
 */
import { BASE_POS, shaDosLotes } from './idade-indice';
import type { ConfigIndice } from './recorte-remoto';

/** O banco corta a consulta em 3 s; um pouco mais cobre a ida e a volta. */
const TEMPO_LIMITE = 4000;

export const TIPOS_OBRA = ['artigo', 'anais', 'livro', 'capitulo'] as const;
export type TipoObra = typeof TIPOS_OBRA[number];

export interface ProgramaDeclarante { codigo: string; nome: string | null; ano: number }
/**
 * Um autor como a CAPES publicou. `sabemos` é o nome da pessoa no RI, quando a ponte das pessoas a liga pelo
 * código da CAPES, pelas teses ou pelo nome completo (`ponte_pessoa_ri`): o nome então abre a pessoa no Sabemos. Banco de antes da
 * ponte não manda o campo.
 */
export interface AutorDeclarado { nome: string; tipo: string; sabemos?: string | null }
export interface ObraDaTese {
  id: string;
  tipo: TipoObra;
  titulo: string;
  doi: string | null;
  veiculo: string | null;
  ano: number;
  /** Todas as declarações ligadas a esta tese foram desconsideradas pela CAPES na avaliação. */
  glosada: boolean;
  /** Quantas vezes a obra foi declarada à CAPES, por qualquer programa. */
  declaracoes: number;
  declarada_por: ProgramaDeclarante[];
  autores: AutorDeclarado[];
}
export interface TeseCapes {
  programa: string;
  programa_nome: string | null;
  ano: number;
  confianca: 'exato' | 'provavel';
  conferencia: 'mesma' | 'duvida' | null;
}
export interface ProducaoDaTese { teses: TeseCapes[]; obras: ObraDaTese[] }
export interface CarimboProducao { sha256_pos: string | null; sha256_lotes: string | null }

export type RespostaProducao = { ok: true; producao: ProducaoDaTese } | { ok: false; motivo: string };

/** A produção foi derivada da base e dos lotes que o site publica? */
export async function producaoConfere(carimbo: CarimboProducao, files: Record<string, string>): Promise<boolean> {
  if (!carimbo.sha256_pos || !carimbo.sha256_lotes || !files[BASE_POS]) return false;
  return carimbo.sha256_pos === files[BASE_POS] && carimbo.sha256_lotes === await shaDosLotes(files);
}

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const textoOuNulo = (v: unknown): v is string | null => v === null || typeof v === 'string';
const ano = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 1900 && Number(v) <= 2100;

/** Uma obra da resposta tem a forma esperada? Serve à tese e ao orientador. */
export function obraValida(o: unknown): o is ObraDaTese {
  const x = o as Partial<ObraDaTese> | null;
  if (!x || !texto(x.id) || !TIPOS_OBRA.includes(x.tipo as TipoObra) || !texto(x.titulo) || !textoOuNulo(x.doi) || !textoOuNulo(x.veiculo)
    || !ano(x.ano) || typeof x.glosada !== 'boolean' || !Number.isSafeInteger(x.declaracoes) || Number(x.declaracoes) < 1
    || !Array.isArray(x.declarada_por) || !x.declarada_por.length || !Array.isArray(x.autores)) return false;
  return x.declarada_por.every((p) => p && texto(p.codigo) && textoOuNulo(p.nome) && ano(p.ano))
    && x.autores.every((a) => a && texto(a.nome) && typeof a.tipo === 'string' && (a.sabemos === undefined || a.sabemos === null || texto(a.sabemos)));
}

/** A resposta convertida, ou `null` se algo não tem a forma esperada: resultado errado com cara de certo é pior. */
export function producaoValida(corpo: unknown): ProducaoDaTese | null {
  const c = corpo as Partial<ProducaoDaTese> | null;
  if (!c || !Array.isArray(c.teses) || !Array.isArray(c.obras)) return null;
  for (const t of c.teses) {
    if (!t || !texto(t.programa) || !textoOuNulo(t.programa_nome) || !ano(t.ano)
      || (t.confianca !== 'exato' && t.confianca !== 'provavel')
      || (t.conferencia !== null && t.conferencia !== 'mesma' && t.conferencia !== 'duvida')) return null;
  }
  return c.obras.every(obraValida) ? { teses: c.teses, obras: c.obras } : null;
}

/**
 * Os hashes que o site publica (`files` do manifesto), a referência de idade do índice; `undefined` se não vierem.
 *
 * O manifesto tem 70 KB e cada página da produção pedia o seu: agora um pedido serve a todas por
 * `VALIDADE_MANIFESTO`. Uma falha não fica guardada, e o pedido compartilhado não é abortado por quem
 * desistiu de esperar: só a espera de cada um.
 */
export async function hashesPublicados(signal?: AbortSignal): Promise<Record<string, string> | undefined> {
  signal?.throwIfAborted();
  if (!manifesto || Date.now() - manifesto.desde > VALIDADE_MANIFESTO) {
    const pedido = { desde: Date.now(), files: lerManifesto() };
    manifesto = pedido;
    void pedido.files.then((f) => { if (!f && manifesto === pedido) manifesto = undefined; });
  }
  if (!signal) return manifesto.files;
  return Promise.race([manifesto.files, new Promise<never>((_, falhar) => signal.addEventListener('abort', () => falhar(signal.reason), { once: true }))]);
}
const VALIDADE_MANIFESTO = 5 * 60_000;
let manifesto: { desde: number; files: Promise<Record<string, string> | undefined> } | undefined;

async function lerManifesto(): Promise<Record<string, string> | undefined> {
  try {
    const r = await fetch('/data/manifest.json', { cache: 'no-store', signal: AbortSignal.timeout(TEMPO_LIMITE) });
    if (!r.ok) return undefined;
    const { files } = await r.json() as { files?: Record<string, string> };
    return files && typeof files === 'object' ? files : undefined;
  } catch {
    return undefined;
  }
}

export type Consulta<T> = { ok: true; valor: T } | { ok: false; motivo: string };

/**
 * Chama uma função da produção no índice e só devolve o que passou pelo carimbo e
 * pela validação. Nunca lança, a não ser que `signal` aborte.
 */
export async function chamarProducao<T>(
  config: ConfigIndice, funcao: string, parametros: object, files: Record<string, string> | undefined,
  validar: (corpo: unknown) => T | null, signal?: AbortSignal,
): Promise<Consulta<T>> {
  if (!files) return { ok: false, motivo: 'manifesto sem hashes das bases' };
  try {
    const tempo = AbortSignal.timeout(TEMPO_LIMITE);
    const r = await fetch(`${config.url}/rest/v1/rpc/${funcao}`, {
      method: 'POST',
      headers: { apikey: config.chave, authorization: `Bearer ${config.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify(parametros),
      signal: signal ? AbortSignal.any([signal, tempo]) : tempo,
    });
    if (!r.ok) return { ok: false, motivo: `índice respondeu ${r.status}` };
    const corpo = await r.json() as CarimboProducao | null;
    if (!corpo || !await producaoConfere(corpo, files)) return { ok: false, motivo: 'índice de outra versão da base' };
    const valor = validar(corpo);
    return valor ? { ok: true, valor } : { ok: false, motivo: 'resposta inválida do índice' };
  } catch (erro) {
    signal?.throwIfAborted();
    const fora = erro instanceof DOMException && erro.name === 'TimeoutError';
    return { ok: false, motivo: fora ? 'o índice não respondeu a tempo' : 'não foi possível falar com o índice' };
  }
}

/** A produção ligada à tese com esta URL do RI. Nunca lança, a não ser que `signal` aborte. */
export async function buscarProducaoDaTese(
  config: ConfigIndice, url: string, files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<RespostaProducao> {
  const r = await chamarProducao(config, 'producao_da_tese', { tese_url: url }, files, producaoValida, signal);
  return r.ok ? { ok: true, producao: r.valor } : r;
}

const PAPEL: Record<string, string> = {
  DOCENTE: 'docente', DISCENTE: 'discente', EGRESSO: 'egresso', 'PARTICIPANTE EXTERNO': 'participante externo', 'PÓS-DOC': 'pós-doc',
};
/** Papel do autor na declaração, como a CAPES publica, em minúsculas; '-' e desconhecido ficam sem papel. */
export const papelDoAutor = (tipo: string) => PAPEL[tipo.trim()] ?? null;

export const ROTULO_TIPO: Record<TipoObra, [singular: string, plural: string]> = {
  artigo: ['Artigo em periódico', 'Artigos'],
  anais: ['Trabalho em anais', 'Anais'],
  livro: ['Livro', 'Livros'],
  capitulo: ['Capítulo de livro', 'Capítulos'],
};

/** Quantas obras há de cada tipo, na ordem de `TIPOS_OBRA`, só os tipos presentes. */
export const contarPorTipo = (obras: readonly { tipo: TipoObra }[]) =>
  TIPOS_OBRA.map((t) => [t, obras.filter((o) => o.tipo === t).length] as const).filter(([, n]) => n > 0);

/** "11 artigos, 1 trabalho em anais": a contagem em palavras. */
export const resumoPorTipo = (contagem: ReturnType<typeof contarPorTipo>) =>
  contagem.map(([t, n]) => `${n.toLocaleString('pt-BR')} ${(n === 1 ? ROTULO_TIPO[t][0] : ROTULO_TIPO[t][1]).toLowerCase()}`).join(', ');

/** As obras de um tipo; `null` é todas. */
export const filtrarPorTipo = <T extends { tipo: TipoObra }>(obras: readonly T[], tipo: TipoObra | null): T[] =>
  tipo ? obras.filter((o) => o.tipo === tipo) : [...obras];

/** O filtro em uso, para leitor de tela: "Filtro: 77 artigos de 377 obras." Não diz quantas estão na lista, que vem aos poucos. */
export const anuncioDoFiltro = (tipo: TipoObra | null, filtradas: number, total: number) => tipo
  ? `Filtro: ${filtradas.toLocaleString('pt-BR')} ${(filtradas === 1 ? ROTULO_TIPO[tipo][0] : ROTULO_TIPO[tipo][1]).toLowerCase()} de ${total.toLocaleString('pt-BR')} obras.`
  : `Sem filtro: ${total.toLocaleString('pt-BR')} obras.`;

/** Texto do botão que traz mais obras: "Mostrar mais 20 das 255 obras restantes", "Mostrar as 11 obras restantes". */
export const rotuloMostrarMais = (restantes: number, porVez: number) => restantes === 1 ? 'Mostrar a obra restante'
  : restantes <= porVez ? `Mostrar as ${restantes} obras restantes`
    : `Mostrar mais ${porVez} das ${restantes.toLocaleString('pt-BR')} obras restantes`;

/** O que a dica de cada lista diz sobre os nomes que abrem a pessoa no Sabemos. */
export const NOTA_AUTORES_NO_SABEMOS = 'Nomes sublinhados abrem a pessoa no Sabemos. A ligação vem das teses e dissertações do RI ligadas à pessoa no cadastro da CAPES. Sem tese ligada, vale o nome completo, se ele for igual e de uma pessoa só nos dois lados: confira, porque pode haver homônimo. Quem não se encaixa em nenhum dos dois casos aparece sem link.';

/** "CONTABILIDADE (41001010054P2), ano-base 2023": a procedência que toda obra mostra (ADR 007, decisão 7). */
export const procedencia = (p: ProgramaDeclarante) => `${p.nome ?? 'programa'} (${p.codigo}), ano-base ${p.ano}`;

/** Como a tese do RI foi ligada à da CAPES, em palavras. */
export function comoFoiLigada(t: TeseCapes): string {
  const regra = t.confianca === 'exato' ? 'pelo mesmo título' : 'pelo nome do discente e pelo ano (o mesmo ou o vizinho), com título diferente';
  if (t.conferencia === 'mesma') return `Ligado ${regra}; conferido à mão.`;
  if (t.conferencia === 'duvida') return `Ligado ${regra}; conferido à mão, com dúvida.`;
  return `Ligado ${regra}.`;
}
