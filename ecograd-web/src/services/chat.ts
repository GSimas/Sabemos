import { conversaVazia, useSabemosStore } from '../stores/useSabemosStore';
import { herdadoDaTelaInicial, historicoEnviado, LIMITE_HISTORICO_CORTESIA, LIMITE_MENSAGEM } from '../lib/ia-contexto';
import { CHAVE_CONVERSA_ACERVO, turnosHerdados } from '../lib/ufscao-acervo';
import { promptConsultor, type DossieConsultor } from '../lib/consultor-prompt';
import { ehCortesia, lerConfigIA, validarConfigIA, type ConfigIA } from '../lib/provedores-ia';
import { contandoPergunta } from '../lib/uso';
import { conversarComIA } from './conversar-ia';
import type { ChatMessage } from '../types';
/** O que este servico precisa saber da conversa da tela inicial, sem importar o servico dela. */
type ConversaDaTelaInicial=ReadonlyArray<{pergunta:string;texto:string;aprofundamento?:{texto:string}}>;
let controller:AbortController|null=null;
export function interromperConversa(){controller?.abort();}
export function limparConversa(){controller?.abort();controller=null;const entrada=useSabemosStore.getState().chat.entrada;useSabemosStore.setState({chat:{...conversaVazia(),entrada}});}
async function responder(dossie:DossieConsultor,config:ConfigIA,historico:readonly ChatMessage[],onTexto:(t:string)=>void,onModelo:(m:string)=>void,signal:AbortSignal):Promise<ChatMessage>{
 // O dossiê é montado para ESTA pergunta: sem ela iria o acervo inteiro a cada mensagem.
 const pergunta=[...historico].reverse().find(m=>m.role==='user')?.content??'';
 // A conversa da tela inicial entra antes da do painel, e só na solicitação:
 // guardar em `chat.mensagens` a mostraria duas vezes na tela.
 const herdados=herdadoDaTelaInicial(turnosHerdados((useSabemosStore.getState().ui[CHAVE_CONVERSA_ACERVO] as ConversaDaTelaInicial)??[]));
 // A cortesia sai da chave do projeto: nela vão menos conversa, menos catálogo e menos resumos.
 const cortesia=ehCortesia(config);
 const enviado=historicoEnviado(historico,cortesia?LIMITE_HISTORICO_CORTESIA:undefined);
 let modelo:string|undefined;
 const mensagens=[...herdados,...enviado];
 const content=await contandoPergunta(cortesia?'cortesia':'propria',signal,()=>conversarComIA(config,promptConsultor(dossie,pergunta,herdados.length/2,cortesia,mensagens),mensagens,onTexto,signal,'conversar',m=>{modelo=m;onModelo(m);}));
 return {role:'assistant',content,modelo};
}
/** BYOK: a chamada sai do navegador direto para o provedor escolhido pelo usuário. */
export async function enviarMensagem(dossie:DossieConsultor,repetir=false,config:ConfigIA|null=lerConfigIA()){
 const {chat,analysisId,setChat}=useSabemosStore.getState();
 if(chat.streaming||(chat.contexto&&chat.contexto!==analysisId))return;
 if(!repetir&&(!chat.entrada.trim()||chat.entrada.length>LIMITE_MENSAGEM))return;
 if(repetir&&(!chat.tentativa||chat.tentativa.contexto!==analysisId))return;
 const invalida=config?validarConfigIA(config):'Configure um provedor e sua chave de API para conversar.';
 if(!config||invalida){setChat({erro:invalida});return;}
 const request=new AbortController();controller=request;
 const historico:ChatMessage[]=repetir?chat.tentativa!.historico:[...chat.mensagens,...(chat.parcial?[{role:'assistant' as const,content:`[Resposta parcial interrompida] ${chat.parcial}`,modelo:chat.modeloParcial}]:[]),{role:'user',content:chat.entrada.trim()}];
 const atualizar=(v:Parameters<typeof setChat>[0])=>{if(controller===request&&useSabemosStore.getState().analysisId===analysisId)setChat(v);};
 atualizar({mensagens:historico,entrada:repetir?chat.entrada:'',parcial:'',refazendo:undefined,erro:null,streaming:true,contexto:analysisId,tentativa:{historico,contexto:analysisId},parciaisAnteriores:repetir&&chat.parcial?[...(chat.parciaisAnteriores??[]),chat.parcial]:chat.parciaisAnteriores});
 try{
  const resposta=await responder(dossie,config,historico,texto=>atualizar({parcial:texto}),modelo=>atualizar({modeloParcial:modelo}),request.signal);
  atualizar({mensagens:[...historico,resposta],parcial:'',tentativa:undefined});
 }catch(e){atualizar({erro:request.signal.aborted?'Resposta interrompida por você. Pergunta e texto parcial preservados.':`${e instanceof Error?e.message:'Falha na resposta.'} Pergunta e texto parcial preservados.`});}
 finally{atualizar({streaming:false});if(controller===request)controller=null;}
}
/** Refaz a resposta `indice` no lugar dela, com a conversa até a pergunta que a gerou. A anterior só sai quando a nova chega inteira. */
export async function refazerResposta(dossie:DossieConsultor,indice:number,config:ConfigIA|null=lerConfigIA()){
 const {chat,analysisId,setChat}=useSabemosStore.getState();
 if(chat.streaming||chat.contexto!==analysisId||chat.mensagens[indice]?.role!=='assistant')return;
 const invalida=config?validarConfigIA(config):'Configure um provedor e sua chave de API para conversar.';
 if(!config||invalida){setChat({erro:invalida});return;}
 const request=new AbortController();controller=request;
 const atualizar=(v:Parameters<typeof setChat>[0])=>{if(controller===request&&useSabemosStore.getState().analysisId===analysisId)setChat(v);};
 atualizar({erro:null,streaming:true,refazendo:{indice,texto:''}});
 try{
  const resposta=await responder(dossie,config,chat.mensagens.slice(0,indice),texto=>atualizar({refazendo:{indice,texto}}),()=>{},request.signal);
  atualizar({mensagens:chat.mensagens.map((m,i)=>i===indice?resposta:m)});
 }catch(e){atualizar({erro:`${request.signal.aborted?'Interrompida por você.':e instanceof Error?e.message:'Falha na resposta.'} A resposta anterior foi mantida.`});}
 finally{atualizar({streaming:false,refazendo:undefined});if(controller===request)controller=null;}
}
useSabemosStore.subscribe((s,p)=>{if(s.analysisId!==p.analysisId){interromperConversa();controller=null;if(s.chat.streaming)useSabemosStore.getState().setChat({streaming:false,erro:'Interrompida porque a análise mudou. A conversa anterior foi preservada.'});}});
