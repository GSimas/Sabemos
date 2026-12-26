/**
 * O HTML do painel /admin, montado no Worker e sem JavaScript: a CSP da página não deixa script nenhum rodar.
 * Comentário, pergunta e resposta foram escritos por visitantes; por isso tudo passa por `html`, que escapa sozinho.
 */
import { PROBLEMAS } from '../src/lib/feedback';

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
export interface DadosAdmin {
  filtros: Filtros; agora: Date;
  visitas: Secao<Visitas>; feedback: Secao<Feedbacks>; cortesia: Secao<Cortesia>;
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
  html`<div class="cartao"><dt>${rotulo}</dt><dd>${valor}</dd>${nota && html`<dd class="nota">${nota}</dd>`}</div>`;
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
    <div class="area" style="background-size:100% ${100 / (marcas.length - 1)}%">${dias.map((d) => html`<span class="dia" title="${diaMes(d.data)}: ${plural(d.visitas, 'visita', 'visitas')}, ${plural(d.paginas, 'página vista', 'páginas vistas')}"><i style="height:${(d.visitas / topo) * 100}%"></i></span>`)}</div>
    <div class="datas">${dias.map((d, i) => i % passo === 0 && html`<span style="left:${((i + 0.5) / dias.length) * 100}%">${diaMes(d.data)}</span>`)}</div></div>`;
}

const tabela = (titulo: string, linhas: [string, number][]) => html`<div><h3>${titulo}</h3><table><tbody>
  ${linhas.map(([nome, v]) => html`<tr><th scope="row">${nome}</th><td>${n(v)}</td></tr>`)}</tbody></table></div>`;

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

function secaoCortesia(s: Secao<Cortesia>): Html {
  if (!s.dados) return aviso(s.erro);
  const c = s.dados;
  return html`<dl class="cartoes">
      ${cartao('Perguntas respondidas', n(c.perguntas), `de ${n(c.teto)} do teto do projeto`)}
      ${cartao('Endereços que perguntaram', n(c.enderecos), 'uma rede compartilhada conta como um')}
      ${cartao('Usaram a cota inteira', n(c.esgotados))}</dl>
    <progress max="${c.teto}" value="${Math.min(c.perguntas, c.teto)}" aria-label="Consumo do teto da cortesia"></progress>
    <p class="nota">Total desde o início, sem relação com o período escolhido. Perguntas feitas com a chave da própria pessoa não passam pelo servidor e não aparecem aqui.</p>`;
}

const item = (l: LinhaFeedback) => html`<li>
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
      <label>Voto <select name="voto">${opcao('', 'Todos', f.voto)}${opcao('boa', 'Boa resposta', f.voto)}${opcao('ruim', 'Resposta ruim', f.voto)}</select></label>
      <label>Tela <select name="tela">${opcao('', 'Todas', f.tela)}${Object.entries(TELAS).map(([v, r]) => opcao(v, r, f.tela))}</select></label>
      <button>Filtrar</button></form>
    ${lista.length ? html`<ul class="lista">${lista.map(item)}</ul>` : html`<p>Nenhum feedback com estes filtros.</p>`}
    ${paginas > 1 && html`<nav class="paginas" aria-label="Páginas do feedback">
      ${f.pagina > 1 && html`<a href="${endereco(f, { pagina: f.pagina - 1 })}">Mais recentes</a>`}
      <span>Página ${f.pagina} de ${paginas}</span>
      ${f.pagina < paginas && html`<a href="${endereco(f, { pagina: f.pagina + 1 })}">Mais antigos</a>`}</nav>`}`;
}

/** Cores do Sabemos (src/index.css). As das barras foram conferidas nos dois fundos. */
const ESTILO = new Html(`
:root{color-scheme:light dark;--fundo:#f0eee6;--painel:#f8f7f2;--borda:#cfcfc7;--texto:#07110f;--suave:#4d5954;--acao:#236e5e;--barra:#008060;--boa:#206930;--ruim:#a02c18}
@media(prefers-color-scheme:dark){:root{--fundo:#07110f;--painel:#0d1c17;--borda:#2c3834;--texto:#f0eee6;--suave:#9ca7a2;--acao:#b8ff4a;--barra:#6aa324;--boa:#8fdc78;--ruim:#ff9176}}
*{box-sizing:border-box}body{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.6 Manrope,Arial,system-ui,sans-serif}
main{max-width:60rem;margin:auto;padding:1.5rem 1rem 4rem}h1{font:400 2.25rem/1.2 'Instrument Serif',Georgia,serif;margin:0}
h2{font-size:1.25rem;margin:0 0 1rem}h3{font-size:1rem;margin:1.25rem 0 .5rem}section{background:var(--painel);border:1px solid var(--borda);padding:1.25rem;margin-top:1.25rem}
a{color:var(--acao)}.topo{display:flex;flex-wrap:wrap;gap:1rem;align-items:end;justify-content:space-between}
.periodos{display:flex}.periodos a{border:1px solid var(--borda);padding:.5rem .9rem;text-decoration:none;margin-left:-1px}.periodos a[aria-current]{background:var(--acao);color:var(--fundo)}
.cartoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:1rem;margin:0}.cartao{border-top:1px solid var(--borda);padding-top:.5rem}
dt,.nota,time,.cabeca span{color:var(--suave);font-size:.875rem}dd{margin:0;font-size:2rem;font-weight:600;line-height:1.3}dd.nota{font-size:.875rem;font-weight:400}
.grafico{display:grid;grid-template-columns:auto 1fr;gap:0 .5rem;margin:1rem 0 .5rem;color:var(--suave);font-size:.75rem;line-height:1rem;font-variant-numeric:tabular-nums}
.eixo{display:flex;flex-direction:column;justify-content:space-between;text-align:right;margin:-.5rem 0}.area{display:flex;height:10rem;border-bottom:1px solid var(--borda);background:linear-gradient(var(--borda) 1px,transparent 1px)}
.dia{flex:1;display:flex;align-items:flex-end;justify-content:center;padding:0 .5px}.dia i{width:100%;max-width:1.5rem;background:var(--barra);border-radius:4px 4px 0 0}.dia:hover i{opacity:.75}
.datas{grid-column:2;position:relative;height:1.5rem}.datas span{position:absolute;top:.4rem;transform:translateX(-50%)}
table{border-collapse:collapse;width:100%}th,td{text-align:left;font-weight:400;padding:.35rem 0;border-bottom:1px solid var(--borda);overflow-wrap:anywhere}td,thead th:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}
.colunas{display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:0 2rem}summary{cursor:pointer;padding:.35rem 0;color:var(--acao)}
progress{width:100%;height:.5rem;margin-top:1rem;accent-color:var(--barra)}form{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;margin:1.25rem 0}
select,button{font:inherit;padding:.4rem .7rem;border:1px solid var(--suave);background:var(--painel);color:var(--texto)}button{background:var(--acao);border-color:var(--acao);color:var(--fundo);cursor:pointer}
.lista{list-style:none;margin:0;padding:0}.lista li{border-top:1px solid var(--borda);padding:1rem 0}.lista p{margin:.25rem 0}.cabeca{display:flex;flex-wrap:wrap;gap:.25rem 1rem;align-items:baseline}
.texto{white-space:pre-wrap;overflow-wrap:anywhere}.boa{color:var(--boa)}.ruim{color:var(--ruim)}.aviso{border-left:3px solid var(--ruim);padding:.25rem .75rem;margin:1rem 0}.paginas{display:flex;gap:1rem}
:focus-visible{outline:2px solid var(--acao);outline-offset:2px}`);

export function paginaAdmin({ filtros, visitas, feedback, cortesia, agora }: DadosAdmin): string {
  return `<!doctype html>${html`<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Painel do Sabemos</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>${ESTILO}</style></head><body><main>
<header class="topo"><div><h1>Painel do Sabemos</h1><span class="nota">Lido em ${quando.format(agora)}. <a href="/">Abrir o Sabemos</a></span></div>
<nav class="periodos" aria-label="Período">${PERIODOS.map((d) => html`<a href="${endereco(filtros, { dias: d })}"${d === filtros.dias && html` aria-current="page"`}>${d} dias</a>`)}</nav></header>
<section aria-labelledby="t-visitas"><h2 id="t-visitas">Visitas</h2>${secaoVisitas(visitas)}</section>
<section aria-labelledby="t-feedback"><h2 id="t-feedback">Feedback do UFSCão</h2>${secaoFeedback(feedback, filtros)}</section>
<section aria-labelledby="t-cortesia"><h2 id="t-cortesia">Cortesia do UFSCão</h2>${secaoCortesia(cortesia)}</section>
</main></body></html>`.texto}`;
}
