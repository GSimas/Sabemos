import { PAPEL_DE_PAREDE } from '@/lib/papel-de-parede';

/**
 * Papel de parede do estilo Cristal: céu em degradê, uma vela clara, duas dobras,
 * quatro esferas e um anel, com as cores dos tokens `--glass-wall-*`. Sem forma
 * atrás não há vidro: brilho difuso parece igual com ou sem desfoque.
 *
 * Leva junto o filtro `#glass-ripple`, que o material usa no `backdrop-filter`
 * (só no Chromium, a partir de 768 px). É montado só no Cristal e some no alto
 * contraste e na impressão (src/estilos/cristal.css). `repouso`: a página escreve
 * direto no fundo, e o papel esmaece para `--glass-wall-rest`.
 *
 * As dobras e a vela passam 60 unidades de cada borda, para a deriva de até 50
 * nunca mostrar a ponta; vela e esferas ficam fora do miolo, onde está o título.
 * A esfera pequena do Lab (900, 225) caía sobre o sobretítulo da apresentação e
 * desceu para o canto esquerdo (170, 610).
 */
export function PapelDeParede({ repouso }: { repouso: boolean }) {
  return <div className="cristal-papel" aria-hidden="true" data-repouso={repouso || undefined} dangerouslySetInnerHTML={{ __html: PAPEL_DE_PAREDE }} />;
}
