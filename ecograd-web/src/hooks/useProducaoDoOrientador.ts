import { useQuery } from '@tanstack/react-query';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { hashesPublicados } from '@/lib/producao-tese';
import { buscarProducaoDoOrientador, urlsDasTeses } from '@/lib/producao-orientador';

/** Uma consulta só para a janela da produção e para a lista de trabalhos do dossiê: a mesma chave de cache. */
export function useProducaoDoOrientador(config: ConfigIndice, urls: readonly string[]) {
  const enviadas = urlsDasTeses(urls);
  const consulta = useQuery({
    queryKey: ['producao-do-orientador', enviadas],
    // Lança: devolvida como dado, a falha ficaria no cache até recarregar a página.
    queryFn: async ({ signal }) => {
      const r = await buscarProducaoDoOrientador(config, enviadas, await hashesPublicados(signal), signal);
      if (!r.ok) throw new Error(r.motivo);
      return r.valor.pessoas;
    },
    staleTime: Infinity,
    retry: false,
  });
  return { consulta, enviadas };
}
