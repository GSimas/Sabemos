import assert from 'node:assert/strict';
import {test} from 'node:test';
import {limparMermaid, partesDaResposta, textoSemBlocos} from '../src/lib/ufscao-blocos';
import {lerGrafico, NOMES_DOS_TIPOS, opcaoDoGrafico, ordenarGrafico, tabelaDoGrafico, tiposPossiveis, type TipoDeGrafico} from '../src/lib/ufscao-grafico';
import {adaptarGrafico} from '../src/lib/aparencia-graficos';
import {REGRA_HABILIDADES} from '../src/lib/ufscao-habilidades';
import {citacoesInvalidas} from '../src/lib/ufscao-acervo';
import {historicoEnviado, LIMITE_HISTORICO} from '../src/lib/ia-contexto';
import {markdownParaHtml} from '../src/lib/markdown';
import {configCortesia, type ConfigIA} from '../src/lib/provedores-ia';
import {conversarComIA} from '../src/services/conversar-ia';

const GRAFICO='{"tipo":"barras","titulo":"T","categorias":["a","b"],"series":[{"nome":"n","valores":[12,5]}]}';

test('a resposta se divide em texto, gráfico e diagrama, e cerca de outra linguagem fica no texto',()=>{
 const p=partesDaResposta(`Antes\n\`\`\`grafico\n${GRAFICO}\n\`\`\`\nMeio\n\`\`\`js\n\`\`\`mermaid\n\`\`\`\n~~~mermaid\nflowchart LR\n~~~`);
 assert.deepEqual(p.map(x=>x.tipo),['texto','grafico','texto','mermaid']);
 assert.match(p[2].conteudo,/```js\n```mermaid\n```/);
 const aberta=partesDaResposta('Oi\n```mermaid\nflowchart LR\n  A-->').at(-1)!;
 assert.equal(aberta.tipo,'mermaid');assert.equal(aberta.aberta,true);
 assert.deepEqual(partesDaResposta(''),[]);
});

test('o exemplo do prompt é um gráfico válido, e número em bloco não conta como citação',()=>{
 const exemplos=partesDaResposta(REGRA_HABILIDADES).filter(p=>p.tipo==='grafico').map(p=>lerGrafico(p.conteudo));
 assert.deepEqual(exemplos.map(e=>e?.tipo),['barras','dispersao']);
 for(const t of Object.keys(NOMES_DOS_TIPOS))assert.match(REGRA_HABILIDADES,new RegExp(`\\b${t}\\b`),`o prompt ensina ${t}`);
 const g=exemplos[0]!;
 assert.equal(g.categorias.length,3);
 assert.equal((opcaoDoGrafico(g).series as unknown[]).length,1);
 const resposta=`Veja [1].\n\`\`\`grafico\n{"tipo":"linha","categorias":["a"],"series":[{"valores":[99]}]}\n\`\`\``;
 assert.deepEqual(citacoesInvalidas(resposta,3),[]);
 assert.equal(textoSemBlocos(resposta),'Veja [1].');
});

test('gráfico com dados que não fecham é recusado em vez de desenhado errado',()=>{
 assert.ok(lerGrafico(GRAFICO));
 assert.ok(lerGrafico(GRAFICO.replace('[12,5]','[12,null,]')),'vírgula sobrando não derruba');
 for(const ruim of ['[12]','[12,"5"]','[12,5,7]','"12"'])assert.equal(lerGrafico(GRAFICO.replace('[12,5]',ruim)),null,ruim);
 for(const ruim of ['','null','[]','{"tipo":"radar"}',GRAFICO.replace('barras','radar'),GRAFICO.replace('barras','constructor'),GRAFICO.replace('barras','mapa')])assert.equal(lerGrafico(ruim),null,ruim);
 assert.equal(lerGrafico(GRAFICO.replace('barras','pizza').replace('[12,5]','[12,-5]')),null);
 assert.equal(lerGrafico(GRAFICO.replace('"a"','"[[Silva, Ana]]"'))!.categorias[0],'Silva, Ana');
});

const ler=(o:object)=>lerGrafico(JSON.stringify(o));
const DUAS={tipo:'barras',categorias:['Ana','Rui','Lia'],series:[{nome:'Teses',valores:[1,9,null]},{nome:'TCC',valores:[3,2,4]}]};
const PONTOS={tipo:'scatter',eixo_x:'Ano',eixo_y:'Obras',series:[{nome:'A',pontos:[{nome:'[[Silva, Ana]]',x:2001,y:1500,tamanho:4},{nome:'Rui',x:2024,y:3}]}]};

test('todo tipo oferecido vira opção do ECharts, com destaque no hover e cor nos dois estilos',()=>{
 for(const base of [DUAS,{...DUAS,series:DUAS.series.slice(0,1)},{...DUAS,categorias:['2021','2022','2023']},PONTOS]){
  const g=ler(base)!;const tipos=tiposPossiveis(g);
  assert.ok(tipos.includes(g.tipo));
  for(const tipo of tipos){
   const o=opcaoDoGrafico({...g,tipo});
   for(const s of o.series as Array<{emphasis?:object;id?:string}>){assert.ok(s.emphasis,`${tipo} reage ao mouse`);assert.ok(s.id);}
   for(const cristal of [true,false])assert.ok(adaptarGrafico(o,true,false,cristal),tipo);
  }
 }
});

test('só se oferece o tipo que os dados sustentam',()=>{
 const tipos=(o:object)=>tiposPossiveis(ler(o)!);
 assert.ok(!tipos(DUAS).some(t=>['pizza','rosca','blocos','linha','area'].includes(t)),'duas séries de nomes');
 assert.ok(tipos({...DUAS,series:DUAS.series.slice(0,1)}).includes('pizza'));
 assert.ok(tipos({...DUAS,categorias:['2021','2022','2023']}).includes('linha'));
 assert.ok(!tipos({...DUAS,series:[{nome:'saldo',valores:[1,-2,3]}]}).includes('pizza'),'negativo não é parte de um todo');
 assert.deepEqual(tipos(PONTOS),['dispersao']);
});

test('ordenar leva cada valor com a sua categoria',()=>{
 const g=ordenarGrafico(ler(DUAS)!);
 assert.deepEqual(g.categorias,['Rui','Ana','Lia']);
 assert.deepEqual(g.series.map(s=>s.valores),[[9,1,null],[2,3,4]]);
});

test('dispersão: ponto sem número é recusado, e ano não ganha ponto de milhar',()=>{
 const g=ler(PONTOS)!;
 assert.equal(g.series[0].pontos![0].nome,'Silva, Ana');
 const {linhas,colunas}=tabelaDoGrafico(g);
 assert.equal(linhas[0].x,'2001');assert.equal(linhas[0].y,'1.500');
 assert.deepEqual(colunas.map(c=>c.rotulo),['Ponto','Ano','Obras','Tamanho']);
 for(const ruim of [{x:'1',y:2},{x:1},null,{x:1,y:2,tamanho:-1}])assert.equal(ler({tipo:'dispersao',series:[{nome:'A',pontos:[ruim]}]}),null);
 assert.equal(ler({tipo:'dispersao',series:[{nome:'A',pontos:[]}]}),null);
 assert.equal(ler({...PONTOS,tipo:'Dispersão'})!.tipo,'dispersao');
});

test('gráfico longo abre numa janela percorrível: o trecho recente no tempo, o topo num ranking',()=>{
 const n=70,valores=Array.from({length:n},(_,i)=>i);
 const zoom=(tipo:TipoDeGrafico,categorias:string[])=>(opcaoDoGrafico(ler({tipo,categorias,series:[{nome:'n',valores}]})!).dataZoom as Array<{startValue:number;endValue:number}>)[0];
 assert.equal(zoom('barras',valores.map(i=>String(1950+i))).endValue,n-1);
 assert.equal(zoom('barras_horizontais',valores.map(i=>`Nome ${i}`)).startValue,0);
 assert.equal(opcaoDoGrafico(ler(DUAS)!).dataZoom,undefined);
});

test('o diagrama chega ao Mermaid sem configuração, cor nem endereço',()=>{
 const limpo=limparMermaid('---\nconfig:\n  themeCSS: x\n---\n%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\n  A["[[Silva, Ana]]"] --> B@{ img: "https://mau.example/x.png?q=1" }\n  style A fill:url(https://mau.example)\n  click A "https://mau.example"');
 assert.doesNotMatch(limpo,/mau\.example|config|init|style|click|\[\[/);
 assert.match(limpo,/^flowchart LR\n {2}A\["Silva, Ana"\] --> B/);
});

test('markdown de resposta longa: código, citação, régua e lista que continua o número',()=>{
 const html=markdownParaHtml('1. um\n\n2. dois\n\n> citado\n> mais\n\n---\n\n```sql\nselect **a** < 1\n```');
 assert.match(html,/<ol>\n<li>um/);assert.match(html,/<ol start="2">\n<li>dois/);
 assert.match(html,/<blockquote><p>citado mais<\/p><\/blockquote>/);assert.match(html,/<hr>/);
 assert.match(html,/<pre><code>select \*\*a\*\* &lt; 1<\/code><\/pre>/);
});

test('a resposta que não cabe no histórico vai cortada, com a pergunta dela, e não some',()=>{
 const h=historicoEnviado([{role:'user',content:'faça a síntese'},{role:'assistant',content:'x'.repeat(LIMITE_HISTORICO*2)},{role:'user',content:'e agora?'}]);
 assert.deepEqual(h.map(m=>m.role),['user','assistant','user']);
 assert.ok(h.reduce((n,m)=>n+m.content.length,0)<=LIMITE_HISTORICO+60);
 assert.match(h[1].content,/cortada aqui por tamanho/);
});

const sse=(texto:string,fim:string)=>new Response(`data: ${JSON.stringify({choices:[{delta:{content:texto},finish_reason:fim}]})}\n\n`);
const cfg:ConfigIA={provedor:'openai',modelo:'m',baseUrl:'https://api.openai.com/v1',chave:'sk'};
const comRespostas=async(respostas:Response[],run:(corpos:Array<{messages:Array<{role:string;content:string}>}>)=>Promise<void>)=>{
 const f=globalThis.fetch;const corpos:Array<{messages:Array<{role:string;content:string}>}>=[];
 globalThis.fetch=(async(_u:unknown,o:{body:string})=>{corpos.push(JSON.parse(o.body));return respostas.shift()!;}) as unknown as typeof fetch;
 try{await run(corpos);}finally{globalThis.fetch=f;}
};

test('resposta cortada pelo teto do provedor continua sozinha de onde parou',async()=>{
 await comRespostas([sse('Parte um, ','length'),sse('parte dois.','stop')],async corpos=>{
  const vistos:string[]=[];
  const texto=await conversarComIA(cfg,'s',[{role:'user',content:'p'}],t=>vistos.push(t),new AbortController().signal);
  assert.equal(texto,'Parte um, parte dois.');assert.equal(vistos.at(-1),texto);
  assert.deepEqual(corpos[1].messages.map(m=>m.role),['system','user','assistant','user']);
  assert.equal(corpos[1].messages[2].content,'Parte um, ');
 });
});

test('na cortesia o corte não gasta outra pergunta: a resposta fica, fecha o bloco e avisa',async()=>{
 await comRespostas([sse('Veja\n```mermaid\nflowchart LR','length')],async corpos=>{
  const texto=await conversarComIA(configCortesia(),'s',[{role:'user',content:'p'}],()=>{},new AbortController().signal,'responder');
  assert.equal(corpos.length,1);assert.match(texto,/limite de tamanho da cortesia/);
  assert.deepEqual(partesDaResposta(texto).map(p=>p.tipo),['texto','mermaid','texto']);
 });
});

test('os deslizes que o Mermaid recusa são consertados, e o que já estava certo não muda',()=>{
  const linha=limparMermaid('timeline\n  title A: b\n  section 1976–1989 : Fundação\n    1984–1986 : Temas: Energia, Controle\n    1994: Dissertação : Tese\n    Temas: Baterias');
  assert.equal(linha,'timeline\n  title A: b\n  section 1976–1989 – Fundação\n    1984–1986 : Temas – Energia, Controle\n    1994: Dissertação : Tese\n    Temas: Baterias');
  assert.equal(limparMermaid('flowchart TD\n A[Um (dois)] -->|a (b)| B{c (d)}'),'flowchart TD\n A["Um (dois)"] -->|"a (b)"| B{"c (d)"}');
  for(const certo of ['flowchart TD\n A["Nome [x] |y|"] --> B[(Base)]\n B --> C[[Sub]]','mindmap\n  root((A: b))\n    B [c]'])assert.equal(limparMermaid(certo),certo);
});
