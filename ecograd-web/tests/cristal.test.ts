import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/*
 * Estilo Cristal: contraste composto como o navegador compõe e a disciplina do
 * material no código. Os valores vêm de src/estilos/cristal-tokens.css (nada
 * copiado à mão). Composição: tom do papel → (véu de --eco-bg) → saturate(1.6)
 * → brightness → tinta do vidro por cima → (cartão por cima). O desfoque não
 * entra: num trecho liso do papel ele não muda a cor, e é ali o pior caso.
 */

type RGB = number[];
const css = readFileSync('src/estilos/cristal-tokens.css', 'utf8');
function bloco(seletor: string) {
  const corpo = css.slice(css.indexOf(seletor + ' {')).split('}')[0];
  const v: Record<string, string> = {};
  for (const m of corpo.matchAll(/--([\w-]+):\s*([^;]+);/g)) v[m[1]] = m[2].trim();
  return v;
}
const CLARO = bloco(':root[data-look="glass"]:not([data-contraste="alto"])');
const ESCURO = { ...CLARO, ...bloco(':root[data-look="glass"]:not([data-contraste="alto"])[data-tema="escuro"]') };

const cor = (v: string): RGB => v.startsWith('#') ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.split(/\s+/).map(Number);
const pct = (v: string) => parseFloat(v) / 100;
const clamp = (v: number) => Math.min(255, Math.max(0, v));
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v * (1 - t) + b[i] * t);
const saturar = ([r, g, b]: RGB, s: number) => [
  (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b,
  (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b,
  (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b,
].map(clamp);
const lum = (c: RGB) => c.map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function medidas(t: Record<string, string>, nome: string) {
  const bg = cor(t['eco-bg']);
  const tintas: Record<string, RGB> = { texto: cor(t['slate-100']), suave: cor(t['slate-300']), fraco: cor(t['slate-500']), destaque: cor(t['eco-accent']) };
  const base: Record<string, RGB> = { 'wall-0': cor(t['glass-wall-0']), 'wall-1': cor(t['glass-wall-1']), 'wall-2': cor(t['glass-wall-2']), 'wall-3': cor(t['glass-wall-3']) };
  if (nome === 'claro') base['wall-hi'] = cor(t['glass-wall-hi']);
  const realces: Record<string, RGB> = { 'wall-hi': cor(t['glass-wall-hi']), branco: [255, 255, 255] };
  const vidro = (tom: RGB, veu: boolean) => {
    let c = veu ? mix(tom, bg, pct(t['glass-scrim'])) : tom;
    c = saturar(c, 1.6).map((v) => clamp(v * pct(t['glass-brightness'])));
    return mix(c, cor(t['glass-tint']), pct(t['glass-opacity']));
  };
  const cartao = (tom: RGB) => mix(vidro(tom, true), [255, 255, 255], pct(t['glass-card']));
  const denso = (tom: RGB) => mix(saturar(tom, 1.6), cor(t['glass-dense-tint']), pct(t['glass-dense-opacity']));
  const repouso = (tom: RGB) => mix(bg, tom, pct(t['glass-wall-rest']));
  return { tintas, base, realces, vidro, cartao, denso, repouso, bg };
}

// Abaixo da meta, conhecidos e mostrados ao dono do produto em 2026-12-13 (aprendizados.md).
// Uma entrada nova aqui é regressão; uma que some é melhora (tire-a da lista).
const PENDENCIAS = new Set([
  // Exceção que o Lab aceitou (texto claro sobre os realces, dentro da janela, ~3,5:1): aceita pelo dono em 2026-12-13.
  'escuro · janela vidro · realces · suave', 'escuro · janela vidro · realces · fraco', 'escuro · janela vidro · realces · destaque',
  'escuro · janela vidro · realces · texto',
  'escuro · janela cartão · realces · texto', 'escuro · janela cartão · realces · suave', 'escuro · janela cartão · realces · fraco', 'escuro · janela cartão · realces · destaque',
  // Texto suave e fraco sobre o vidro da janela no wall-3 claro: 4,49:1, um centésimo abaixo.
  'claro · janela vidro · wall-3 · suave', 'claro · janela vidro · wall-3 · fraco',
]);

test('Cristal: contraste WCAG nas metas da seção 6 (com as pendências conhecidas listadas)', () => {
  const falhas: string[] = [];
  const exigir = (rotulo: string, v: number, meta: number) => { if (v < meta) falhas.push(rotulo); };
  for (const [nome, t] of [['claro', CLARO], ['escuro', ESCURO]] as const) {
    const m = medidas(t, nome);
    for (const [tinta, c] of Object.entries(m.tintas)) {
      for (const [tom, fundo] of Object.entries(m.base)) {
        // Dentro de uma janela (com véu): tudo a 4,5:1, no vidro e no cartão.
        exigir(`${nome} · janela vidro · ${tom} · ${tinta}`, contraste(c, m.vidro(fundo, true)), 4.5);
        exigir(`${nome} · janela cartão · ${tom} · ${tinta}`, contraste(c, m.cartao(fundo)), 4.5);
        // Página inicial, sem véu: texto a 4,5:1, as demais tintas a 3:1.
        exigir(`${nome} · início vidro · ${tom} · ${tinta}`, contraste(c, m.vidro(fundo, false)), tinta === 'texto' ? 4.5 : 3);
        // Vidro denso (menus, diálogos) sobre o papel.
        exigir(`${nome} · denso · ${tom} · ${tinta}`, contraste(c, m.denso(fundo)), 4.5);
      }
      for (const [tom, fundo] of Object.entries(m.realces)) {
        exigir(`${nome} · janela vidro · realces · ${tinta}`, contraste(c, m.vidro(fundo, true)), 4.5);
        exigir(`${nome} · janela cartão · realces · ${tinta}`, contraste(c, m.cartao(fundo)), 4.5);
        void tom;
      }
      // Blocos e indicadores do Dashboard: vidro de janela, sem véu, sobre o papel em repouso.
      for (const [tom, fundo] of Object.entries({ ...m.base, ...m.realces })) exigir(`${nome} · bloco no repouso · ${tom} · ${tinta}`, contraste(c, m.vidro(m.repouso(fundo), false)), 4.5);
      // Páginas que escrevem direto no fundo: tudo a 4,5:1 sobre qualquer ponto do papel em repouso.
      for (const [tom, fundo] of Object.entries({ ...m.base, ...m.realces })) exigir(`${nome} · repouso · ${tom} · ${tinta}`, contraste(c, m.repouso(fundo)), 4.5);
    }
    // Texto direto sobre o papel (o título da apresentação): 4:1 nos tons de base.
    for (const [tom, fundo] of Object.entries(m.base)) exigir(`${nome} · direto no papel · ${tom}`, contraste(m.tintas.texto, fundo), 4);
  }
  // Vidro denso sobre branco puro, no claro: todas as tintas a 4,5:1.
  const m = medidas(CLARO, 'claro');
  for (const [tinta, c] of Object.entries(m.tintas)) exigir(`claro · denso no branco · ${tinta}`, contraste(c, m.denso([255, 255, 255])), 4.5);

  const unicas = [...new Set(falhas)];
  const novas = unicas.filter((f) => !PENDENCIAS.has(f));
  const resolvidas = [...PENDENCIAS].filter((p) => !unicas.includes(p));
  assert.deepEqual(novas, [], `contraste abaixo da meta: ${novas.join('; ')}`);
  assert.deepEqual(resolvidas, [], `pendência resolvida, tire da lista: ${resolvidas.join('; ')}`);
});

test('Cristal: as tintas do tema passam 4,5:1 sobre fundo e painel opacos', () => {
  for (const t of [CLARO, ESCURO]) for (const s of ['eco-bg', 'eco-panel']) for (const n of ['slate-100', 'slate-300', 'slate-500', 'eco-accent', 'tipo-documento', 'tipo-pessoa', 'tipo-tema'])
    assert.ok(contraste(cor(t[n]), cor(t[s])) >= 4.5, `${n}/${s}`);
});

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? arquivos(p) : [p]; });
}

test('Cristal: backdrop-filter só no material, e data-glass só nas peças aprovadas, nunca num loop', () => {
  const fontes = arquivos('src');
  // CSS: o filtro do estilo mora em cristal.css; o `.eco-vidro` do Verde Luminoso fica em index.css e é neutralizado no Cristal.
  // efeitos.css só desliga o desfoque (efeitos mínimos): nele `backdrop-filter` só pode valer `none`.
  for (const f of fontes.filter((f) => f.endsWith('.css'))) {
    const texto = readFileSync(f, 'utf8');
    if (f.endsWith(join('estilos', 'efeitos.css'))) {
      for (const m of texto.matchAll(/backdrop-filter:\s*([^;]+);/g)) assert.equal(m[1].trim(), 'none', `efeitos.css liga desfoque: ${m[1]}`);
      continue;
    }
    if (/backdrop-filter/.test(texto)) assert.ok(f.endsWith(join('estilos', 'cristal.css')) || f.endsWith('index.css'), `backdrop-filter fora do material: ${f}`);
  }
  const APROVADAS: Record<string, number> = {
    'components/layout/Janela.tsx': 2, 'components/layout/TutorialModal.tsx': 2, 'components/layout/BarraInferior.tsx': 1, 'components/layout/BuscaGlobal.tsx': 2,
    'components/ui/MenuAncorado.tsx': 1, 'components/ui/Select.tsx': 1, 'components/chat/ConsultorIA.tsx': 2,
    // Blocos e indicadores do Dashboard em vidro de janela: decisão do dono (2026-12-13),
    // mesmo passando de 5 peças filtradas por tela; o `Kpi` só vira vidro com `vidro`.
    'components/ui/BlocoEmJanela.tsx': 1, 'components/ui/Dica.tsx': 1, 'components/ui/primitives.tsx': 1,
    // Ajuda redonda junto ao título da Home: pedido do dono (2026-12-13).
    'components/layout/Apresentacao.tsx': 1,
  };
  const achadas: Record<string, number> = {};
  for (const f of fontes.filter((f) => f.endsWith('.tsx'))) {
    const linhas = readFileSync(f, 'utf8').split('\n');
    linhas.forEach((l, i) => {
      // `data-glass` como atributo (não `data-glass-ripple`).
      const n = (l.match(/data-glass(?![\w-])/g) ?? []).length;
      if (!n) return;
      const chave = f.replace(/\\/g, '/').replace(/^src\//, '');
      achadas[chave] = (achadas[chave] ?? 0) + n;
      assert.ok(!/\.map\(/.test(l) && !/\.map\(/.test(linhas[i - 1] ?? ''), `data-glass dentro de um loop: ${chave}:${i + 1}`);
    });
  }
  assert.deepEqual(achadas, APROVADAS);
});
