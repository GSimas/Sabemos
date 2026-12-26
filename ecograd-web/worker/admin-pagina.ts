/**
 * O HTML do painel /admin, montado no Worker. Cores, vidro, fontes e animações são os do app: a página carrega a
 * folha de estilos dele (`Moldura`, em admin.ts) e o `ESTILO` daqui só cuida do que o app não tem. O único script é o
 * de aparência, do index.html; a CSP não deixa outro rodar.
 * Comentário, pergunta e resposta foram escritos por visitantes; por isso tudo passa por `html`, que escapa sozinho.
 */
import { PROBLEMAS } from '../src/lib/feedback';
import { PAPEL_DE_PAREDE } from '../src/lib/papel-de-parede';
import { USO, type Evento } from '../src/lib/uso';

export const PERIODOS = [7, 30, 90];
export const POR_PAGINA = 25;
export const TELAS: Record<string, string> = {
  acervo: 'Conversa do acervo', aprofundada: 'Leitura aprofundada', analise: 'Painel da análise', catalogo: 'Síntese do catálogo',
};

export interface Filtros { dias: number; voto: '' | 'boa' | 'ruim'; tela: string; pagina: number }
export type Secao<T> = { dados: T; erro?: undefined } | { dados?: undefined; erro: string };
export interface Visitas {
  dias: { data: string; visitas: number; paginas: number }[];
  origens: [string, number][]; paises: [string, number][]; aparelhos: [string, number][];
  /** Parte do período veio de amostra, e não da contagem inteira. */
  amostra: boolean;
}
export interface ResumoFeedback { voto: string; problema: string | null }
export interface LinhaFeedback extends ResumoFeedback {
  id: number; criado_em: string; tela: string; comentario: string | null;
  modelo: string | null; pergunta: string | null; resposta: string | null;
}
export interface Feedbacks { resumo: ResumoFeedback[]; totalNoPeriodo: number; lista: LinhaFeedback[]; totalFiltrado: number }
export interface Cortesia { perguntas: number; enderecos: number; esgotados: number; teto: number }
/** Contadores anônimos: `soma` vai de `evento:detalhe` ao total no período; `primeiro` é o dia em que a contagem começou. */
export interface Uso { primeiro: string | null; soma: Record<string, number> }
/** O que a página empresta do app publicado. */
export interface Moldura { folhas: string[]; script: string }
export interface DadosAdmin {
  filtros: Filtros; agora: Date; moldura: Moldura;
  visitas: Secao<Visitas>; uso: Secao<Uso>; feedback: Secao<Feedbacks>; cortesia: Secao<Cortesia>;
}

class Html { constructor(readonly texto: string) {} }
type Valor = Html | string | number | null | undefined | false | Valor[];
const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escrever(v: Valor): string {
  if (Array.isArray(v)) return v.map(escrever).join('');
  if (v instanceof Html) return v.texto;
  return v === null || v === undefined || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}
/** Todo valor interpolado é escapado, menos o que já veio de outro `html`. */
export const html = (partes: TemplateStringsArray, ...valores: Valor[]) =>
  new Html(partes.reduce((s, p, i) => s + escrever(valores[i - 1]) + p));

const n = (v: number) => v.toLocaleString('pt-BR');
const plural = (v: number, um: string, varios: string) => `${n(v)} ${v === 1 ? um : varios}`;
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const paises = new Intl.DisplayNames('pt-BR', { type: 'region' });
const nomePais = (codigo: string) => { try { return paises.of(codigo) ?? codigo; } catch { return codigo || 'Desconhecido'; } };
const APARELHOS: Record<string, string> = { desktop: 'Computador', mobile: 'Celular', tablet: 'Tablet' };
const rotuloProblema = (valor: string) => PROBLEMAS.find((p) => p.valor === valor)?.rotulo ?? valor;

function endereco(f: Filtros, muda: Partial<Filtros>): string {
  const alvo = { ...f, pagina: 1, ...muda };
  const p = new URLSearchParams({ dias: String(alvo.dias) });
  if (alvo.voto) p.set('voto', alvo.voto);
  if (alvo.tela) p.set('tela', alvo.tela);
  if (alvo.pagina > 1) p.set('pagina', String(alvo.pagina));
  return `/admin?${p}`;
}

const cartao = (rotulo: string, valor: string, nota: Valor = '') =>
  html`<div class="kpi"><dt class="kpi-rotulo">${rotulo}</dt><dd class="kpi-valor">${valor}</dd>${nota && html`<dd class="nota">${nota}</dd>`}</div>`;
const aviso = (texto: string) => html`<p class="aviso" role="status">${texto}</p>`;

/** O menor número redondo (1, 2 ou 5 vezes uma potência de 10) que cobre o máximo, para o eixo. */
export function topoDoEixo(maximo: number): number {
  const base = 10 ** Math.floor(Math.log10(Math.max(maximo, 1)));
  return [1, 2, 5, 10].map((m) => m * base).find((t) => t >= maximo) ?? maximo;
}

/** Colunas em CSS, e não em SVG: assim o texto dos eixos fica do mesmo tamanho no celular. */
function graficoDeVisitas(dias: Visitas['dias']): Html {
  const topo = topoDoEixo(Math.max(...dias.map((d) => d.visitas)));
  const marcas = topo % 2 === 0 ? [topo, topo / 2, 0] : [topo, 0];
  const passo = Math.ceil(dias.length / 5);
  return html`<div class="grafico" role="img" aria-label="Visitas por dia, de ${diaMes(dias[0].data)} a ${diaMes(dias[dias.length - 1].data)}. Os valores estão na tabela abaixo.">
    <div class="eixo">${marcas.map((m) => html`<span>${n(m)}</span>`)}</div>
    <div class="area" style="background-size:100% ${100 / (marcas.length - 1)}%">${dias.map((d, i) => html`<span class="dia" style="--p:${i / Math.max(dias.length - 1, 1)}"><i style="height:${(d.visitas / topo) * 100}%"></i><b class="balao">${diaMes(d.data)}: ${plural(d.visitas, 'visita', 'visitas')}, ${plural(d.paginas, 'página vista', 'páginas vistas')}</b></span>`)}</div>
    <div class="datas">${dias.map((d, i) => i % passo === 0 && html`<span style="left:${((i + 0.5) / dias.length) * 100}%">${diaMes(d.data)}</span>`)}</div></div>`;
}

/** Cada linha leva uma barra com a proporção em relação à maior. */
function tabela(titulo: string, linhas: [string, number][]): Html {
  const maior = Math.max(...linhas.map(([, v]) => v), 1);
  return html`<div><h3>${titulo}</h3><table class="barras"><tbody>
  ${linhas.map(([nome, v], i) => html`<tr style="--v:${v / maior};--i:${i}"><th scope="row">${nome}</th><td>${n(v)}</td></tr>`)}</tbody></table></div>`;
}

function secaoVisitas(s: Secao<Visitas>): Html {
  if (!s.dados) return aviso(s.erro);
  const v = s.dados;
  const visitas = v.dias.reduce((t, d) => t + d.visitas, 0), paginas = v.dias.reduce((t, d) => t + d.paginas, 0);
  return html`<dl class="cartoes">${cartao('Visitas', n(visitas))}${cartao('Páginas vistas', n(paginas))}</dl>
    ${visitas > 0 && html`<h3>Visitas por dia</h3>${graficoDeVisitas(v.dias)}
    <details><summary>Ver os dias em tabela</summary><table><thead><tr><th scope="col">Dia</th><th scope="col">Visitas</th><th scope="col">Páginas</th></tr></thead><tbody>
      ${v.dias.filter((d) => d.paginas).map((d) => html`<tr><th scope="row">${diaMes(d.data)}</th><td>${n(d.visitas)}</td><td>${n(d.paginas)}</td></tr>`)}</tbody></table></details>
    <div class="colunas">
      ${tabela('De onde vieram', v.origens.map(([o, q]) => [o || 'Endereço direto', q]))}
      ${tabela('País', v.paises.map(([p, q]) => [nomePais(p), q]))}
      ${tabela('Aparelho', v.aparelhos.map(([a, q]) => [APARELHOS[a] ?? a, q]))}</div>`}
    <p class="nota">Sem cookies e sem robôs conhecidos; as suas visitas também contam. Dias no horário UTC.
      ${v.amostra && 'Os dias com mais de uma semana são estimados pelo Cloudflare a partir de uma amostra: com pouco acesso, leia como ordem de grandeza.'}</p>`;
}

function secaoUso(s: Secao<Uso>, inicio: string): Html {
  if (!s.dados) return aviso(s.erro);
  const { primeiro, soma } = s.dados;
  const linhas = (evento: Evento | 'mcp') => Object.entries(soma).filter(([chave]) => chave.startsWith(`${evento}:`))
    .map(([chave, v]): [string, number] => {
      const detalhe = chave.slice(evento.length + 1);
      return [evento === 'mcp' ? detalhe : (USO[evento] as Record<string, string>)[detalhe] ?? detalhe, v];
    }).sort((a, b) => b[1] - a[1]);
  const grupos = { tela: linhas('tela'), pergunta: linhas('pergunta'), erro: linhas('erro'), exportacao: linhas('exportacao'), mcp: linhas('mcp') };
  const total = (g: keyof typeof grupos) => grupos[g].reduce((t, [, v]) => t + v, 0);
  const lista = (titulo: string, g: keyof typeof grupos) => grupos[g].length > 0 && tabela(titulo, grupos[g]);
  return html`<dl class="cartoes">${cartao('Telas abertas', n(total('tela')))}${cartao('Perguntas ao UFSCão', n(total('pergunta')))}
      ${cartao('Respostas com erro', n(total('erro')), total('pergunta') > 0 && `${n(Math.round((total('erro') / total('pergunta')) * 100))}% das perguntas`)}
      ${cartao('Arquivos exportados', n(total('exportacao')))}${cartao('Chamadas ao MCP', n(total('mcp')))}</dl>
    <div class="colunas">${lista('Telas', 'tela')}${lista('Perguntas ao UFSCão', 'pergunta')}${lista('Erros por tipo de pergunta', 'erro')}
      ${lista('Exportações por formato', 'exportacao')}${lista('Ferramentas do MCP', 'mcp')}</div>
    <p class="nota">Só somas por dia (UTC): sem IP, sem identificar visitantes e sem o texto das perguntas.
      ${primeiro ? primeiro > inicio && `A contagem começou em ${diaMes(primeiro)}, depois do início deste período.` : 'Nada foi contado ainda.'}</p>`;
}

function secaoCortesia(s: Secao<Cortesia>): Html {
  if (!s.dados) return aviso(s.erro);
  const c = s.dados;
  return html`<dl class="cartoes">
      ${cartao('Perguntas respondidas', n(c.perguntas), `de ${n(c.teto)} do teto do projeto`)}
      ${cartao('Endereços que perguntaram', n(c.enderecos), 'uma rede compartilhada conta como um')}
      ${cartao('Usaram a cota inteira', n(c.esgotados))}</dl>
    <div class="medidor" role="meter" aria-label="Consumo do teto da cortesia" aria-valuemin="0" aria-valuemax="${c.teto}" aria-valuenow="${Math.min(c.perguntas, c.teto)}"><i style="width:${Math.min(c.perguntas / c.teto, 1) * 100}%"></i></div>
    <p class="nota">Total desde o início, sem relação com o período escolhido. As perguntas feitas com a chave da própria pessoa aparecem só na contagem de uso.</p>`;
}

const item = (l: LinhaFeedback, i: number) => html`<li class="card" style="--i:${Math.min(i, 8)}">
  <p class="cabeca"><strong class="${l.voto === 'boa' ? 'boa' : 'ruim'}">${l.voto === 'boa' ? '▲ Boa' : '▼ Ruim'}</strong>
    <time datetime="${l.criado_em}">${quando.format(new Date(l.criado_em))}</time><span>${TELAS[l.tela] ?? l.tela}</span>${l.modelo && html`<span>${l.modelo}</span>`}</p>
  ${l.problema && html`<p><b>${rotuloProblema(l.problema)}</b></p>`}
  ${l.comentario ? html`<p class="texto">${l.comentario}</p>` : html`<p class="nota">Sem comentário.</p>`}
  ${l.pergunta && html`<details><summary>Pergunta</summary><p class="texto">${l.pergunta}</p></details>`}
  ${l.resposta && html`<details><summary>Resposta do UFSCão</summary><p class="texto">${l.resposta}</p></details>`}</li>`;

function secaoFeedback(s: Secao<Feedbacks>, f: Filtros): Html {
  if (!s.dados) return aviso(s.erro);
  const { resumo, totalNoPeriodo, lista, totalFiltrado } = s.dados;
  const boas = resumo.filter((r) => r.voto === 'boa').length;
  const problemas = new Map<string, number>();
  for (const r of resumo) if (r.problema) problemas.set(r.problema, (problemas.get(r.problema) ?? 0) + 1);
  const paginas = Math.max(1, Math.ceil(totalFiltrado / POR_PAGINA));
  const opcao = (valor: string, rotulo: string, atual: string) => html`<option value="${valor}"${valor === atual && html` selected`}>${rotulo}</option>`;
  return html`<dl class="cartoes">${cartao('Feedbacks', n(totalNoPeriodo))}${cartao('Boas respostas', n(boas))}${cartao('Respostas ruins', n(resumo.length - boas))}</dl>
    ${totalNoPeriodo > resumo.length && aviso(`Boas, ruins e problemas contam só os ${n(resumo.length)} feedbacks mais recentes.`)}
    ${problemas.size > 0 && tabela('Problemas apontados', [...problemas].sort((a, b) => b[1] - a[1]).map(([p, q]) => [rotuloProblema(p), q]))}
    <form action="/admin" method="get"><input type="hidden" name="dias" value="${f.dias}">
      <label>Voto <select class="input" name="voto">${opcao('', 'Todos', f.voto)}${opcao('boa', 'Boa resposta', f.voto)}${opcao('ruim', 'Resposta ruim', f.voto)}</select></label>
      <label>Tela <select class="input" name="tela">${opcao('', 'Todas', f.tela)}${Object.entries(TELAS).map(([v, r]) => opcao(v, r, f.tela))}</select></label>
      <button class="btn btn-primary">Filtrar</button></form>
    ${lista.length ? html`<ul class="lista">${lista.map(item)}</ul>` : html`<p>Nenhum feedback com estes filtros.</p>`}
    ${paginas > 1 && html`<nav class="paginas" aria-label="Páginas do feedback">
      ${f.pagina > 1 && html`<a class="btn" href="${endereco(f, { pagina: f.pagina - 1 })}">Mais recentes</a>`}
      <span>Página ${f.pagina} de ${paginas}</span>
      ${f.pagina < paginas && html`<a class="btn" href="${endereco(f, { pagina: f.pagina + 1 })}">Mais antigos</a>`}</nav>`}`;
}

/** Só o que a folha do app não tem. Cores, raios, tempos e curvas vêm dos tokens dela (src/index.css, src/estilos/). */
const ESTILO = new Html(`
@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}
::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation-duration:var(--motion-slow);animation-timing-function:var(--ease-emphasized)}
:root[data-movimento="reduzido"]::view-transition-group(*),:root[data-movimento="reduzido"]::view-transition-old(*),:root[data-movimento="reduzido"]::view-transition-new(*){animation:none}
main{max-width:64rem;margin:auto;padding:2.5rem 1rem 5rem}
h1{font-size:2.75rem;line-height:1.1;margin:.75rem 0 .5rem}h2{font-size:1.35rem;margin-bottom:1rem}h3{font-size:1rem;margin:1.5rem 0 .5rem}
main a:not(.btn,.periodos a){color:rgb(var(--eco-accent));text-decoration:underline;text-underline-offset:3px}
.topo{text-shadow:0 1px 3px rgb(var(--eco-bg)/.9),0 0 14px rgb(var(--eco-bg)/.75);animation:eco-page-in var(--motion-slow) var(--ease-emphasized) backwards}
.periodos{position:sticky;top:.75rem;z-index:5;display:flex;width:fit-content;margin:1.5rem 0 0;padding:.25rem;border:1px solid;border-radius:var(--raio-pilula,0);view-transition-name:periodos}
.periodos a{position:relative;display:grid;place-items:center;min-height:2.75rem;padding:0 1.15rem;border-radius:inherit;font-weight:600;font-size:.9375rem;color:rgb(var(--slate-300));transition:color var(--motion-fast) var(--ease-standard),transform var(--motion-fast) var(--ease-standard)}
.periodos a:hover{color:rgb(var(--slate-100))}.periodos a:active{transform:scale(.97)}.periodos a[aria-current]{color:rgb(var(--eco-on-action));text-shadow:none}
.periodos i{position:absolute;inset:0;z-index:-1;border-radius:inherit;background:rgb(var(--eco-action));view-transition-name:periodo}
.painel{margin-top:1.25rem;padding:1.5rem;border-radius:var(--raio-janela,0);animation:eco-rise-in var(--motion-slow) var(--ease-emphasized) calc(var(--i)*70ms) backwards}
.cartoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr));gap:.75rem;margin:0}.kpi dd{margin:0}
.nota,time,.cabeca span{color:rgb(var(--slate-400));font-size:.875rem}p.nota{margin-top:1rem}
.grafico{display:grid;grid-template-columns:auto 1fr;gap:0 .5rem;margin:1rem 0 .5rem;color:rgb(var(--slate-400));font-size:.75rem;line-height:1rem;font-variant-numeric:tabular-nums}
.eixo{display:flex;flex-direction:column;justify-content:space-between;text-align:right;margin:-.5rem 0}
.area{display:flex;height:11rem;border-bottom:1px solid var(--glass-line,rgb(var(--eco-border)));background:linear-gradient(var(--glass-line,rgb(var(--eco-border))) 1px,transparent 1px)}
.dia{position:relative;flex:1;display:flex;align-items:flex-end;justify-content:center;padding:0 .5px}
.dia i{width:100%;max-width:1.5rem;background:rgb(var(--eco-accent));border-radius:4px 4px 0 0;transform-origin:bottom;animation:crescer-alto 620ms var(--ease-emphasized) calc(180ms + var(--p)*260ms) backwards;transition:opacity var(--motion-fast) var(--ease-standard)}
.area:hover i{opacity:.45}.area .dia:hover i{opacity:1}
.balao{display:none;position:absolute;bottom:calc(100% + .4rem);left:50%;z-index:2;transform:translateX(calc(var(--p)*-100%));width:max-content;padding:.4rem .7rem;border:1px solid var(--glass-rim,rgb(var(--eco-border)));border-radius:var(--raio-controle,0);background:rgb(var(--eco-panel));color:rgb(var(--slate-100));font-weight:500;text-shadow:none;pointer-events:none}
.dia:hover .balao{display:block;animation:eco-fade-in var(--motion-fast) var(--ease-standard)}
.datas{grid-column:2;position:relative;height:1.5rem}.datas span{position:absolute;top:.4rem;transform:translateX(-50%)}
@keyframes crescer-alto{from{transform:scaleY(0)}}@keyframes crescer-largo{from{transform:scaleX(0)}}
main table{width:100%;border-collapse:collapse;font-size:.9375rem}main :is(th,td){padding:.5rem 0;text-align:left;font-weight:400;border-bottom:1px solid var(--glass-line,rgb(var(--eco-border)));overflow-wrap:anywhere}
main :is(td,thead th:not(:first-child)){text-align:right;font-variant-numeric:tabular-nums}main td{color:rgb(var(--slate-100));font-weight:600}
.barras tr{position:relative;transition:background-color var(--motion-fast) var(--ease-standard)}.barras tr:hover{background:rgb(var(--hover)/.05)}
.barras th::after{content:'';position:absolute;left:0;bottom:-1px;height:2px;width:calc(var(--v)*100%);border-radius:2px;background:rgb(var(--eco-accent));transform-origin:left;animation:crescer-largo 620ms var(--ease-emphasized) calc(220ms + var(--i)*45ms) backwards}
.colunas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr));gap:0 2rem}
summary{cursor:pointer;color:rgb(var(--eco-accent));list-style:none}summary::-webkit-details-marker{display:none}
summary::before{content:'›';display:inline-block;width:1rem;transition:transform var(--motion-base) var(--ease-emphasized)}details[open]>summary::before{transform:rotate(90deg) translate(.1rem,.2rem)}
.medidor{height:.5rem;margin-top:1.25rem;border-radius:var(--raio-pilula,0);background:rgb(var(--hover)/.12);overflow:hidden}
.medidor i{display:block;height:100%;min-width:2px;border-radius:inherit;background:rgb(var(--eco-accent));transform-origin:left;animation:crescer-largo 620ms var(--ease-emphasized) 300ms backwards}
form{display:flex;flex-wrap:wrap;gap:1rem;align-items:end;margin:1.5rem 0}label{display:grid;gap:.25rem;font-size:.875rem;color:rgb(var(--slate-400))}select.input{width:auto}
.lista{display:grid;gap:.75rem;margin:0;padding:0;list-style:none}.lista li{animation:eco-rise-in 320ms var(--ease-emphasized) calc(260ms + var(--i)*45ms) backwards}.lista p{margin:.25rem 0}
.cabeca{display:flex;flex-wrap:wrap;gap:.25rem 1rem;align-items:baseline}.texto{white-space:pre-wrap;overflow-wrap:anywhere}
.boa{color:rgb(var(--success))}.ruim{color:rgb(var(--error))}.paginas{display:flex;gap:1rem;align-items:center;margin-top:1.25rem}
@media(max-width:639px){h1{font-size:2.25rem}.painel{padding:1.1rem}.periodos{width:auto}.periodos a{flex:1;padding:0 .5rem}}
@media(forced-colors:active){.dia i,.barras th::after,.medidor i{background:CanvasText}}`);

const secao = (id: string, titulo: string, i: number, conteudo: Html) =>
  html`<section class="card painel" data-glass="janela" data-sobre-vidro style="--i:${i}" aria-labelledby="t-${id}"><h2 id="t-${id}">${titulo}</h2>${conteudo}</section>`;

/** O `<html>` já nasce no Cristal, com a aparência de partida do app; o script troca pelo que a pessoa escolheu. */
export function paginaAdmin({ filtros, visitas, uso, feedback, cortesia, moldura, agora }: DadosAdmin): string {
  const inicio = new Date(agora.getTime() - (filtros.dias - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `<!doctype html>${html`<html lang="pt-BR" data-look="glass" data-tema="escuro" data-contraste="padrao" data-tamanho="medio" data-efeitos="maximo" data-movimento="padrao"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Painel do Sabemos</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><script>${new Html(moldura.script)}</script>
${moldura.folhas.map((f) => html`<link rel="stylesheet" href="${f}">`)}<style>${ESTILO}</style></head><body>
<div class="cristal-papel" aria-hidden="true" data-repouso="true">${new Html(PAPEL_DE_PAREDE)}</div><main>
<header class="topo"><span class="eco-sobretitulo">Só para o dono</span><h1>Painel do <span class="eco-destaque">Sabemos</span></h1><p class="nota">Lido em ${quando.format(agora)}. <a href="/">Abrir o Sabemos</a></p></header>
<nav class="periodos" data-glass="denso" aria-label="Período">${PERIODOS.map((d) => html`<a href="${endereco(filtros, { dias: d })}"${d === filtros.dias && html` aria-current="page"`}>${d === filtros.dias && html`<i></i>`}${d} dias</a>`)}</nav>
${secao('visitas', 'Visitas', 0, secaoVisitas(visitas))}
${secao('uso', 'Uso do Sabemos', 1, secaoUso(uso, inicio))}
${secao('feedback', 'Feedback do UFSCão', 2, secaoFeedback(feedback, filtros))}
${secao('cortesia', 'Cortesia do UFSCão', 3, secaoCortesia(cortesia))}
</main></body></html>`.texto}`;
}
