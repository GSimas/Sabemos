/**
 * O painel do dono, em /admin: visitas (Cloudflare Web Analytics), feedback do UFSCão (Supabase) e consumo da
 * cortesia (Durable Object). Só lê.
 *
 * Quem barra o visitante é o Cloudflare Access, antes do Worker. Aqui o token assinado por ele é conferido de novo:
 * se a regra do Access for apagada ou o caminho mudar, a página fecha em vez de abrir. `ctx.access` faria isso sem
 * código, mas o Cloudflare não o repassa a Workers com arquivos estáticos, como este.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { PERGUNTAS_POR_IP, tetoPerguntas } from '../netlify/functions/lib/cota-cortesia';
import {
  paginaAdmin, PERIODOS, POR_PAGINA, TELAS,
  type Cortesia, type Feedbacks, type Moldura, type Filtros, type LinhaFeedback, type ResumoFeedback, type Secao, type Uso, type Visitas,
} from './admin-pagina';

/** Sem uma destas, a seção que depende dela diz o que falta; sem as do Access, nada abre. */
export interface EnvAdmin {
  /** Os arquivos do app: o painel usa a folha de estilos e o script de aparência do index.html. */
  ASSETS?: { fetch(req: Request): Promise<Response> };
  /** Endereço da equipe no Access, que assina o token: https://<equipe>.cloudflareaccess.com */
  ACCESS_EQUIPE?: string;
  /** A etiqueta (AUD) da aplicação do Access que protege /admin. */
  ACCESS_AUD?: string;
  CF_CONTA?: string;
  /** Segredo: token do Cloudflare só com "Account Analytics: Read". */
  CF_ANALYTICS_TOKEN?: string;
  INDICE_URL?: string;
  /** Segredo: chave `sb_secret_…` do Supabase. A publicável não lê a tabela do feedback. */
  INDICE_CHAVE_SECRETA?: string;
}

export interface CotaDaCortesia { resumo(limite: number): Promise<Omit<Cortesia, 'teto'>> }
export interface ContadorDeUso { uso(desde: string): Promise<Uso> }

const SITE = 'sabemos.gustavosimas.com';
const DIA = 24 * 60 * 60 * 1000;
const TEMPO_LIMITE = 10_000;

const CABECALHOS = {
  'content-type': 'text/html; charset=utf-8',
  // `no-transform` também impede o Cloudflare de injetar o Web Analytics: o painel não conta como visita.
  'cache-control': 'private, no-store, no-transform',
  'content-security-policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'same-origin',
  'x-robots-tag': 'noindex, nofollow',
};

let certificados: { equipe: string; chaves: JWTVerifyGetKey } | undefined;
function chavesDaEquipe(equipe: string): JWTVerifyGetKey {
  if (certificados?.equipe !== equipe) {
    certificados = { equipe, chaves: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', equipe)) };
  }
  return certificados.chaves;
}

export async function autorizado(req: Request, env: EnvAdmin, chaves?: JWTVerifyGetKey): Promise<boolean> {
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!env.ACCESS_EQUIPE || !env.ACCESS_AUD || !token) return false;
  try {
    await jwtVerify(token, chaves ?? chavesDaEquipe(env.ACCESS_EQUIPE), {
      issuer: env.ACCESS_EQUIPE, audience: env.ACCESS_AUD, algorithms: ['RS256'],
    });
    return true;
  } catch (falha) {
    console.warn('/admin recusado:', falha instanceof Error ? falha.message : falha);
    return false;
  }
}

/** Só valores conhecidos passam: eles vão para o endereço da consulta ao Supabase. */
export function lerFiltros(url: URL): Filtros {
  const p = url.searchParams;
  const dias = Number(p.get('dias')), pagina = Number(p.get('pagina'));
  const voto = p.get('voto'), tela = p.get('tela') ?? '';
  return {
    dias: PERIODOS.includes(dias) ? dias : 30,
    voto: voto === 'boa' || voto === 'ruim' ? voto : '',
    tela: Object.hasOwn(TELAS, tela) ? tela : '',
    pagina: Number.isInteger(pagina) && pagina > 0 && pagina <= 1000 ? pagina : 1,
  };
}

/** O primeiro instante do período. Dias em UTC, como o Cloudflare os conta. */
const inicioDoPeriodo = (dias: number, agora: Date) =>
  new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()) - (dias - 1) * DIA);

interface GrupoRum {
  sum: { visits: number };
  count: number;
  avg: { sampleInterval: number };
  dimensions: { date: string; refererHost: string; countryName: string; deviceType: string };
}

export async function lerVisitas(env: EnvAdmin, dias: number, agora: Date): Promise<Visitas> {
  const inicio = inicioDoPeriodo(dias, agora);
  // O Cloudflare guarda tudo dos últimos dias e uma amostra do resto, e um pedido só devolve o período inteiro na
  // resolução pior. Separar a última semana mantém a contagem dela exata.
  const semana = inicioDoPeriodo(7, agora);
  const trecho = (nome: string, de: Date, ate: Date) => `${nome}: rumPageloadEventsAdaptiveGroups(limit: 5000, filter: {
    datetime_geq: "${de.toISOString()}", datetime_lt: "${ate.toISOString()}", requestHost: "${SITE}", bot: 0
  }) { count sum { visits } avg { sampleInterval } dimensions { date refererHost countryName deviceType } }`;
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}` },
    body: JSON.stringify({
      query: `query ($conta: String!) { viewer { accounts(filter: { accountTag: $conta }) {
        ${trecho('recentes', semana, agora)} ${dias > 7 ? trecho('antigas', inicio, semana) : ''} } } }`,
      variables: { conta: env.CF_CONTA },
    }),
    signal: AbortSignal.timeout(TEMPO_LIMITE),
  });
  if (!r.ok) throw new Error(`O Cloudflare respondeu HTTP ${r.status}.`);
  const corpo = await r.json() as {
    errors?: { message: string }[] | null;
    data?: { viewer: { accounts: Record<string, GrupoRum[]>[] } } | null;
  };
  const conta = corpo.data?.viewer.accounts[0];
  if (corpo.errors?.length || !conta) throw new Error(`O Cloudflare recusou a consulta: ${corpo.errors?.[0]?.message ?? 'conta não encontrada'}`);

  const grupos = [...conta.recentes, ...(conta.antigas ?? [])];
  const porDia = new Map<string, { visitas: number; paginas: number }>();
  for (let t = inicio.getTime(); t <= agora.getTime(); t += DIA) {
    porDia.set(new Date(t).toISOString().slice(0, 10), { visitas: 0, paginas: 0 });
  }
  for (const g of grupos) {
    const dia = porDia.get(g.dimensions.date);
    if (dia) { dia.visitas += g.sum.visits; dia.paginas += g.count; }
  }
  const somar = (chave: 'refererHost' | 'countryName' | 'deviceType') => {
    const soma = new Map<string, number>();
    for (const g of grupos) if (g.sum.visits) soma.set(g.dimensions[chave], (soma.get(g.dimensions[chave]) ?? 0) + g.sum.visits);
    return [...soma].sort((a, b) => b[1] - a[1]).slice(0, 8);
  };
  return {
    dias: [...porDia].map(([data, v]) => ({ data, ...v })),
    origens: somar('refererHost'), paises: somar('countryName'), aparelhos: somar('deviceType'),
    amostra: grupos.some((g) => g.avg.sampleInterval > 1),
  };
}

async function consultarFeedback<T>(env: EnvAdmin, parametros: Record<string, string>): Promise<{ linhas: T[]; total: number }> {
  const r = await fetch(`${env.INDICE_URL}/rest/v1/feedback_ufscao?${new URLSearchParams(parametros)}`, {
    // Só `apikey`: a chave `sb_secret_…` não é um JWT e não vai em Authorization.
    headers: { apikey: env.INDICE_CHAVE_SECRETA ?? '', prefer: 'count=exact' },
    signal: AbortSignal.timeout(TEMPO_LIMITE),
  });
  // 416: a página pedida passa do fim, e não há o que mostrar nela.
  if (!r.ok && r.status !== 416) throw new Error(`O Supabase respondeu HTTP ${r.status}.`);
  const total = Number(r.headers.get('content-range')?.split('/')[1]) || 0;
  return { linhas: r.ok ? await r.json() as T[] : [], total };
}

export async function lerFeedback(env: EnvAdmin, f: Filtros, agora: Date): Promise<Feedbacks> {
  const criado_em = `gte.${inicioDoPeriodo(f.dias, agora).toISOString()}`;
  const [resumo, lista] = await Promise.all([
    // ponytail: soma até 1.000 registros aqui; se o período passar disso, contar por função no banco.
    consultarFeedback<ResumoFeedback>(env, { select: 'voto,problema', criado_em, order: 'id.desc', limit: '1000' }),
    consultarFeedback<LinhaFeedback>(env, {
      select: 'id,criado_em,voto,tela,problema,comentario,modelo,pergunta,resposta', criado_em,
      ...(f.voto && { voto: `eq.${f.voto}` }), ...(f.tela && { tela: `eq.${f.tela}` }),
      order: 'id.desc', limit: String(POR_PAGINA), offset: String((f.pagina - 1) * POR_PAGINA),
    }),
  ]);
  return { resumo: resumo.linhas, totalNoPeriodo: resumo.total, lista: lista.linhas, totalFiltrado: lista.total };
}

/**
 * A aparência do app, tirada do index.html publicado: a folha de estilos (o nome dela muda a cada build) e o script
 * que aplica tema, efeitos e movimento escolhidos nas Configurações antes da primeira pintura. Assim o painel segue o
 * Cristal sem copiar nada. Sem o arquivo, a página abre com o estilo do navegador, e os dados continuam lá.
 */
export async function lerMoldura(req: Request, env: EnvAdmin): Promise<Moldura> {
  try {
    const pagina = await (await env.ASSETS!.fetch(new Request(new URL('/', req.url)))).text();
    return {
      folhas: [...pagina.matchAll(/<link rel="stylesheet"[^>]*? href="(\/assets\/[\w.-]+\.css)"/g)].map((m) => m[1]),
      script: /<script>([\s\S]*?)<\/script>/.exec(pagina)?.[1] ?? '',
    };
  } catch (falha) {
    console.error('/admin, aparência:', falha);
    return { folhas: [], script: '' };
  }
}

/** Só o script de aparência roda, reconhecido pelo próprio conteúdo: nada escrito por visitante passa por ele. */
async function politica(script: string): Promise<string> {
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script)));
  return `${CABECALHOS['content-security-policy']}; script-src 'sha256-${btoa(String.fromCharCode(...resumo))}'`;
}

/** Uma fonte fora do ar ou sem segredo não derruba as outras: a seção dela diz o que houve. */
async function secao<T>(faltam: (string | false)[], ler: () => Promise<T>): Promise<Secao<T>> {
  const ausentes = faltam.filter(Boolean);
  if (ausentes.length) return { erro: `Falta configurar no Worker: ${ausentes.join(', ')}.` };
  try {
    return { dados: await ler() };
  } catch (falha) {
    console.error('/admin:', falha);
    return { erro: falha instanceof Error ? falha.message : 'A leitura falhou.' };
  }
}

export async function atenderAdmin(req: Request, env: EnvAdmin, cota: CotaDaCortesia, uso: ContadorDeUso, chaves?: JWTVerifyGetKey): Promise<Response> {
  if (!await autorizado(req, env, chaves)) {
    return new Response('Acesso restrito.', { status: 403, headers: { ...CABECALHOS, 'content-type': 'text/plain; charset=utf-8' } });
  }
  if (req.method !== 'GET') return new Response('Use GET.', { status: 405, headers: { ...CABECALHOS, allow: 'GET' } });

  const agora = new Date();
  const filtros = lerFiltros(new URL(req.url));
  const [visitas, usoDoPeriodo, feedback, cortesia, moldura] = await Promise.all([
    secao([!env.CF_CONTA && 'CF_CONTA', !env.CF_ANALYTICS_TOKEN && 'CF_ANALYTICS_TOKEN'], () => lerVisitas(env, filtros.dias, agora)),
    secao([], () => uso.uso(inicioDoPeriodo(filtros.dias, agora).toISOString().slice(0, 10))),
    secao([!env.INDICE_URL && 'INDICE_URL', !env.INDICE_CHAVE_SECRETA && 'INDICE_CHAVE_SECRETA'], () => lerFeedback(env, filtros, agora)),
    secao([], async () => ({ ...await cota.resumo(PERGUNTAS_POR_IP), teto: tetoPerguntas() })),
    lerMoldura(req, env),
  ]);
  return new Response(paginaAdmin({ filtros, visitas, uso: usoDoPeriodo, feedback, cortesia, moldura, agora }), {
    headers: { ...CABECALHOS, 'content-security-policy': await politica(moldura.script) },
  });
}
