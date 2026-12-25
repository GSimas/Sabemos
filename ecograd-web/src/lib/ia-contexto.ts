import type { ChatMessage, Documento } from '../types';
export const LIMITE_MENSAGEM=8000;
/** Cabe uma resposta longa inteira mais a conversa em volta dela (cerca de 30 mil tokens). */
export const LIMITE_HISTORICO=120000;
export const LIMITE_HISTORICO_CORTESIA=24000;
/** Teto do pedido inteiro na cortesia, prompt mais conversa: `ia-cortesia.ts` recusa acima disto. */
export const LIMITE_PEDIDO_CORTESIA=70000;
export const MAX_MENSAGENS=40;
export function historicoEnviado(mensagens:readonly ChatMessage[],limite=LIMITE_HISTORICO) {
  const saida:ChatMessage[]=[];let resto=limite,i=mensagens.length-1;
  for(;i>=0&&saida.length<MAX_MENSAGENS&&mensagens[i].content.length<=resto;i--){saida.unshift(mensagens[i]);resto-=mensagens[i].content.length;}
  // A última resposta não coube inteira: vai o começo dela, com a pergunta que a gerou, porque é dela que a próxima pergunta trata.
  if(saida.length===1&&i>0&&mensagens[i].role==='assistant'){
    const pergunta=mensagens[i-1];
    return [pergunta,{...mensagens[i],content:`${mensagens[i].content.slice(0,Math.max(0,resto-pergunta.content.length))}\n[resposta cortada aqui por tamanho]`},...saida];
  }
  while(saida[0]?.role==='assistant')saida.shift();
  return saida;
}
/**
 * A conversa da tela inicial virada histórico do painel flutuante.
 *
 * Vai antes das mensagens do próprio painel, e não entra em `chat.mensagens`:
 * o painel a mostra à parte, e reenviá-la como se fosse dele duplicaria a
 * conversa na tela. O aviso de que essas respostas cobrem outro recorte está
 * no prompt de sistema, onde o modelo não pode confundi-lo com fala do usuário.
 */
export function herdadoDaTelaInicial(turnos:readonly {pergunta:string;resposta:string}[]):ChatMessage[] {
  return turnos.flatMap((t)=>[{role:'user' as const,content:t.pergunta},{role:'assistant' as const,content:t.resposta}]);
}
/** Preserve the existing evenly spaced sample, while exposing the exact server character cut. */
export function amostraSintese(docs:readonly Documento[]) {
  const linhas:string[]=[];const salto=Math.max(1,Math.floor(docs.length/25));
  for(let i=0;i<docs.length&&linhas.length<25;i+=salto)linhas.push(`- ${docs[i].titulo} | ${docs[i].palavras_chave.join(', ')}`);
  const completo=linhas.join('\n');return {texto:completo.slice(0,20000),quantidade:linhas.length,salto,truncada:completo.length>20000,total:docs.length};
}
