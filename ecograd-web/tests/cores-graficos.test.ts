import assert from 'node:assert/strict';
import test from 'node:test';
import { adaptarGrafico, corDoEstilo } from '../src/lib/aparencia-graficos';
import { COR_DOS_DEMAIS, CORES_QUADRANTE, TEMA_GRAFICO } from '../src/lib/tema-grafico';
import { CORES_QUADRANTE_TEMATICO } from '../src/lib/mapa-tematico';

/*
 * Diferença de cor em OKLab ×100. Daltonismo pela simulação de Machado, Oliveira e Fernandes (2009), severidade 1.
 * Abaixo de 15 (visão comum) ou de 8 (daltonismo), duas séries se confundem.
 */
type Cor = [number, number, number];
const linear = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Cor;
const vezes = (m: Cor[], c: Cor) => m.map((l) => l[0] * c[0] + l[1] * c[1] + l[2] * c[2]) as Cor;
const oklab = (c: Cor) => vezes([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]],
  vezes([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], c).map(Math.cbrt) as Cor);
const VISOES: Record<string, { matriz: Cor[]; minimo: number }> = {
  comum: { matriz: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], minimo: 15 },
  protanopia: { matriz: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]], minimo: 8 },
  deuteranopia: { matriz: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]], minimo: 8 },
};
const distancia = (a: string, b: string, matriz: Cor[]) => {
  const [x, y] = [a, b].map((h) => oklab(vezes(matriz, linear(h)).map((v) => Math.min(1, Math.max(0, v))) as Cor));
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const luz = (h: string) => { const [r, g, b] = linear(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a: string, b: string) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const cristal of [false, true]) for (const claro of [false, true]) {
  test(`toda dupla de cores de série é distinta: ${cristal ? 'Cristal' : 'Verde Luminoso'} ${claro ? 'claro' : 'escuro'}`, () => {
    const cores = TEMA_GRAFICO.paleta.map((c) => corDoEstilo(c, claro, cristal));
    const painel = corDoEstilo(TEMA_GRAFICO.fundoTooltip, claro, cristal);
    cores.forEach((a, i) => {
      assert.ok(contraste(a, painel) >= 3, `cor ${i + 1} (${a}) some no painel: ${contraste(a, painel).toFixed(2)}:1`);
      assert.ok(distancia(a, corDoEstilo(COR_DOS_DEMAIS, claro, cristal), VISOES.comum.matriz) >= 9, `cor ${i + 1} (${a}) parece o cinza de "Demais"`);
      for (let j = i + 1; j < cores.length; j += 1) for (const [visao, { matriz, minimo }] of Object.entries(VISOES)) {
        const d = distancia(a, cores[j], matriz);
        assert.ok(d >= minimo, `cores ${i + 1} e ${j + 1} (${a}, ${cores[j]}) se confundem na visão ${visao}: ${d.toFixed(1)}`);
      }
    });
  });
}

test('os quadrantes usam cores da paleta, uma para cada', () => {
  for (const quadrantes of [CORES_QUADRANTE, CORES_QUADRANTE_TEMATICO]) {
    const cores = Object.values(quadrantes);
    assert.equal(new Set(cores).size, cores.length);
    for (const c of cores) assert.ok(TEMA_GRAFICO.paleta.includes(c), `${c} não está na paleta`);
  }
});

test('acabadas as cores, barras e setores ganham textura e linhas ficam tracejadas', () => {
  type Saida = { aria?: { decal?: { show: boolean } }; series: Array<{ lineStyle?: { type?: string } }> };
  const com = (type: string, n: number) => adaptarGrafico({ series: Array.from({ length: n }, () => ({ type })) }, false, false, true) as unknown as Saida;
  assert.equal(com('bar', 8).aria, undefined);
  assert.equal(com('bar', 9).aria?.decal?.show, true);
  assert.deepEqual(com('line', 9).series.map((s) => s.lineStyle?.type === 'dashed').lastIndexOf(false), 7);
  const pizza = adaptarGrafico({ series: [{ type: 'pie', data: Array.from({ length: 9 }, () => ({ value: 1 })) }] }, false, false) as unknown as Saida;
  assert.equal(pizza.aria?.decal?.show, true);
});
