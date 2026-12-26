/**
 * Feedback de uma resposta do UFSCão: o que a janela oferece e o envio para a função `enviar_feedback`
 * (`indice/feedback.sql`). A configuração vem de fora para o teste não depender do ambiente de build.
 */
// Sem importar nada: o painel /admin do Worker também usa este módulo, e lá não existe `document`.
interface ConfigIndice { url: string; chave: string }

export const LIMITE_FEEDBACK = 4000;

export type Voto = 'boa' | 'ruim';
/** De que conversa a resposta saiu. */
export type TelaDaResposta = 'acervo' | 'aprofundada' | 'analise' | 'catalogo';

/** O valor vazio é "não quero dizer": a escolha é opcional. */
export const PROBLEMAS: readonly { valor: string; rotulo: string }[] = [
  { valor: '', rotulo: 'Selecione…' },
  { valor: 'informacao-incorreta', rotulo: 'Informação incorreta' },
  { valor: 'inventou', rotulo: 'Inventou trabalho, pessoa ou número' },
  { valor: 'fonte-errada', rotulo: 'Citação ou fonte errada' },
  { valor: 'nao-seguiu-o-pedido', rotulo: 'Não fez o que eu pedi' },
  { valor: 'incompleta', rotulo: 'Resposta incompleta' },
  { valor: 'recusa-indevida', rotulo: 'Recusou sem motivo' },
  { valor: 'tabela-ou-grafico', rotulo: 'Tabela, gráfico ou diagrama com problema' },
  { valor: 'erro-na-tela', rotulo: 'Erro na tela ou no funcionamento' },
  { valor: 'demora', rotulo: 'Demorou demais' },
  { valor: 'conteudo-inadequado', rotulo: 'Conteúdo ofensivo ou inadequado' },
  { valor: 'outro', rotulo: 'Outro' },
];

export interface Feedback {
  voto: Voto; tela: TelaDaResposta; problema?: string; comentario?: string; modelo?: string;
  /** Só com a permissão marcada na janela. */
  pergunta?: string; resposta?: string;
}

/** Lança com a frase que a janela mostra; quem chama mantém o que a pessoa escreveu. */
export async function enviarFeedback(config: ConfigIndice, f: Feedback): Promise<void> {
  const falhou = 'O feedback não foi enviado. O que você escreveu continua aqui; tente de novo em instantes.';
  let r: Response;
  try {
    r = await fetch(`${config.url}/rest/v1/rpc/enviar_feedback`, {
      method: 'POST',
      headers: { apikey: config.chave, authorization: `Bearer ${config.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...f, comentario: f.comentario?.slice(0, LIMITE_FEEDBACK) }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch { throw new Error(falhou); }
  if (r.status === 429) throw new Error('Chegaram feedbacks demais na última hora. O que você escreveu continua aqui; tente mais tarde.');
  if (!r.ok) throw new Error(falhou);
}
