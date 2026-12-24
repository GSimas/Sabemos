import { markdownParaHtml } from './markdown';
import { semMarcas } from './mencoes';
import { partesDaResposta } from './ufscao-blocos';
import { lerGrafico } from './ufscao-grafico';

/** O texto corrido de uma resposta em markdown, como ela deve ser ouvida: no leitor de tela e no botão "Ouvir". */
export function textoDoMarkdown(markdown: string): string {
  // JSON e código não se leem em voz alta: o bloco é anunciado, e o texto em volta diz o que ele mostra.
  const falado = partesDaResposta(markdown).map((p) => {
    if (p.tipo === 'texto') return p.conteudo;
    if (p.tipo === 'mermaid') return 'Diagrama na conversa.';
    const g = lerGrafico(p.conteudo);
    return g ? `Gráfico: ${g.titulo}, com os dados em tabela na conversa.` : 'Um gráfico veio com erro e não foi desenhado.';
  }).join('\n\n');
  // Sem a vírgula e o espaço, as células de uma tabela seriam lidas como uma palavra só.
  const html = markdownParaHtml(semMarcas(falado)).replace(/<\/t[dh]>/g, ', $&').replace(/<\/(?:p|li|tr|h\d)>/g, ' $&');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Frases de até `maximo` caracteres: o Chrome emudece no meio de uma fala longa. */
export function trechosParaFala(texto: string, maximo = 220): string[] {
  const trechos: string[] = [];
  let atual = '';
  for (const palavra of texto.replace(/\[\d{1,3}(?:\s*[,;]\s*\d{1,3})*\]/g, '').split(/\s+/).filter(Boolean)) {
    if (atual && atual.length + palavra.length + 1 > maximo) { trechos.push(atual); atual = ''; }
    atual = atual ? `${atual} ${palavra}` : palavra;
    if (atual.length > maximo / 3 && /[.!?:;]$/.test(palavra)) { trechos.push(atual); atual = ''; }
  }
  return atual ? [...trechos, atual] : trechos;
}

export interface FonteCopiada { numero: number; titulo: string; ano?: number | null; url?: string | null }

/** O markdown da resposta sem as marcas internas e, se ela cita obras por número, com a lista das citadas: sem isso o "[3]" colado em outro lugar não diz nada. */
export function textoParaCopiar(markdown: string, fontes: readonly FonteCopiada[] = []): string {
  const citados = new Set([...markdown.matchAll(/\[(\d{1,3}(?:\s*[,;]\s*\d{1,3})*)\]/g)].flatMap((m) => m[1].split(/\s*[,;]\s*/).map(Number)));
  const lista = fontes.filter((f) => citados.has(f.numero))
    .map((f) => `[${f.numero}] ${f.titulo || 'Trabalho sem título'}${f.ano ? ` (${f.ano})` : ''}${f.url ? `. ${f.url}` : ''}`);
  return semMarcas(markdown) + (lista.length ? `\n\nFontes:\n${lista.join('\n')}` : '');
}
