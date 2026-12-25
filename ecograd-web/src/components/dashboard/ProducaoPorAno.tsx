import { useMemo } from 'react';
import { useSessionField } from '@/hooks/useSessionField';
import { Grafico, LEGENDA_NO_TOPO, numeroDoEixo, TEMA_GRAFICO } from '@/components/ui/Chart';
import { normalizarNivel } from '@/lib/entities';
import type { Documento } from '@/types';
import { ChartColumn, TrendingUp } from 'lucide-react';

const TITULO = 'Produção ao longo dos anos';
const NIVEIS = ['Teses', 'Dissertações', 'TCC', 'Outros', 'Iniciação Científica', 'Trabalhos em Evento'] as const;
const cor = (n: typeof NIVEIS[number]) => TEMA_GRAFICO.paleta[NIVEIS.indexOf(n)];

/**
 * Registros do recorte no tempo: barras por ano, empilhadas por tipo de trabalho, ou linhas acumuladas (pedido do
 * dono, 17/12/2026). Os anos sem registro aparecem vazios.
 */
export function ProducaoPorAno({ docs }: { docs: readonly Documento[] }) {
  const [acumulado, setAcumulado] = useSessionField('dashboard.producao.acumulado', false);
  const { option, linhas, niveis } = useMemo(() => {
    const porAno = new Map<number, Record<string, number>>();
    for (const d of docs) {
      if (d.ano === null || !Number.isFinite(d.ano)) continue;
      const linha = porAno.get(d.ano) ?? {};
      const n = normalizarNivel(d.nivel_academico);
      linha[n] = (linha[n] ?? 0) + 1;
      porAno.set(d.ano, linha);
    }
    const inicio = Math.min(...porAno.keys());
    const anos = Array.from({ length: Math.max(...porAno.keys()) - inicio + 1 }, (_, i) => inicio + i);
    const presentes = NIVEIS.filter((n) => [...porAno.values()].some((l) => l[n]));
    const soma: Record<string, number> = {};
    const tabela = anos.map((ano) => {
      const l = porAno.get(ano) ?? {};
      const valores = Object.fromEntries(presentes.map((n) => [n, acumulado ? (soma[n] = (soma[n] ?? 0) + (l[n] ?? 0)) : l[n] ?? 0]));
      return { ano, total: presentes.reduce((t, n) => t + valores[n], 0), ...valores } as Record<string, number>;
    });
    // Acumulado, o total é uma linha à parte: empilhar as linhas faria a de cima parecer um tipo.
    const linha = (nome: string, chave: string, tom: string) => ({ name: nome, type: 'line' as const, showSymbol: false, lineStyle: { width: 2.5 }, itemStyle: { color: tom },
      ...(chave === 'total' ? { areaStyle: { opacity: 0.12 } } : {}), data: tabela.map((t) => t[chave]) });
    return {
      niveis: presentes,
      linhas: tabela,
      option: {
        grid: { left: 8, right: 16, top: presentes.length > 1 ? 52 : 16, bottom: 8, containLabel: true },
        tooltip: { trigger: 'axis' as const, axisPointer: { type: acumulado ? 'line' as const : 'shadow' as const } },
        legend: presentes.length > 1 ? LEGENDA_NO_TOPO : { show: false },
        xAxis: { type: 'category' as const, data: anos.map(String), boundaryGap: !acumulado, axisLine: { lineStyle: { color: TEMA_GRAFICO.eixo } }, axisLabel: { color: TEMA_GRAFICO.texto, fontSize: 11, hideOverlap: true } },
        yAxis: { type: 'value' as const, minInterval: 1, splitLine: { lineStyle: { color: TEMA_GRAFICO.grade } }, axisLabel: { color: TEMA_GRAFICO.texto, formatter: numeroDoEixo } },
        series: acumulado
          ? [linha('Total', 'total', TEMA_GRAFICO.paleta[4]), ...(presentes.length > 1 ? presentes.map((n) => linha(n, n, cor(n))) : [])]
          : presentes.map((n) => ({ name: n, type: 'bar' as const, stack: 'total', barMaxWidth: 36, itemStyle: { color: cor(n) }, data: tabela.map((l) => l[n]) })),
      },
    };
  }, [docs, acumulado]);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Como mostrar a produção ao longo dos anos">
      <button type="button" className="btn" aria-pressed={!acumulado} onClick={() => setAcumulado(false)}><ChartColumn size={14} className="shrink-0" aria-hidden /> Barras por ano</button>
      <button type="button" className="btn" aria-pressed={acumulado} onClick={() => setAcumulado(true)}><TrendingUp size={14} className="shrink-0" aria-hidden /> Linha acumulada</button>
    </div>
    <Grafico altura={300} mesmaAltura descricaoEmDica option={option} leitura={{
    titulo: TITULO,
    descricao: `${acumulado ? 'Linhas: registros carregados somados desde o primeiro ano até cada ano de publicação, no total e por tipo de trabalho.' : 'Barras: registros carregados por ano de publicação, empilhados por tipo de trabalho.'} Registros sem ano ficam fora. Os anos mais recentes costumam estar incompletos, porque o depósito no repositório é posterior à defesa.`,
    contexto: { acumulado },
    linhas,
    colunas: [{ chave: 'ano', rotulo: 'Ano' }, { chave: 'total', rotulo: acumulado ? 'Registros acumulados (n)' : 'Registros (n)' }, ...(niveis.length > 1 ? niveis.map((n) => ({ chave: n, rotulo: n })) : [])],
  }} />
  </div>;
}
