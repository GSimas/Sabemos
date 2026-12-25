import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMITE_PEDIDO_CORTESIA } from '../src/lib/ia-contexto';
import { citadosNaConversa, MAX_CATALOGO, MAX_RESUMOS_CORTESIA, promptConsultor, selecionarCatalogo, selecionarDocentes, selecionarResumos, type DossieConsultor, type ItemCatalogo } from '../src/lib/consultor-prompt';

const item = (i: number, extra: Partial<ItemCatalogo> = {}): ItemCatalogo => ({
  titulo: `Trabalho ${i}`, autores: [`Autor ${i}`], orientador: `Orientador ${i}`,
  macrotema: 'Outros', conceitos: ['generico'], url: `https://exemplo/${i}`, ...extra,
});

const catalogo = [
  ...Array.from({ length: 900 }, (_, i) => item(i)),
  item(901, { titulo: 'Governança de dados na saúde', conceitos: ['governanca', 'saude'] }),
  item(902, { titulo: 'Cidades inteligentes e governança', macrotema: 'Cidades Inteligentes', conceitos: ['governanca'] }),
];

test('a seleção põe na frente o que casa com a pergunta e respeita o teto', () => {
  const s = selecionarCatalogo(catalogo, 'Quero pesquisar governança de dados na saúde. Quem poderia orientar?');
  assert.equal(s.itens.length, MAX_CATALOGO);
  assert.equal(s.total, 902);
  assert.deepEqual(s.itens.slice(0, 2).map((i) => i.titulo), ['Governança de dados na saúde', 'Cidades inteligentes e governança']);
  assert.ok(s.relevantes >= 2 && s.relevantes < 902, 'só alguns casam');
});

test('pergunta sem termos úteis vira amostra espaçada, não os primeiros do catálogo', () => {
  const s = selecionarCatalogo(catalogo, 'Quais trabalhos?');
  assert.equal(s.relevantes, 0);
  assert.equal(s.itens.length, MAX_CATALOGO);
  assert.notDeepEqual(s.itens.slice(0, 3).map((i) => i.titulo), catalogo.slice(0, 3).map((i) => i.titulo));
});

test('pontuação e palavras do pedido não atrapalham o assunto', () => {
  const s = selecionarCatalogo([...catalogo, item(903, { titulo: 'Resultados de pesquisas diversas' })], 'Faça um resumo dos achados das pesquisas sobre (saúde)?');
  assert.equal(s.relevantes, 1);
  assert.equal(s.itens[0].titulo, 'Governança de dados na saúde');
});

test('catálogo menor que o teto vai inteiro', () => {
  const s = selecionarCatalogo(catalogo.slice(0, 10), 'governança');
  assert.equal(s.itens.length, 10);
});

test('orientadores: casam com a pergunta primeiro, depois os de maior volume, sempre com teto', () => {
  const docentes = [
    { nome: 'Silva, Ana', total: 90, temas: ['Educação'] },
    ...Array.from({ length: 300 }, (_, i) => ({ nome: `Docente ${i}`, total: 300 - i, temas: ['Outros'] })),
    { nome: 'Costa, Bia', total: 3, temas: ['Cidades Inteligentes'] },
  ];
  const escolhidos = selecionarDocentes(docentes, 'quem orienta cidades inteligentes?');
  assert.equal(escolhidos[0].nome, 'Costa, Bia', 'tema citado vem antes do volume');
  assert.equal(escolhidos.length, 40);
});

test('o prompt declara que é seleção, não a base inteira, e encolhe de verdade', () => {
  const dossie: DossieConsultor = {
    nomePrograma: 'Programa X', totalDocumentos: 902,
    lideresVolume: [], pontesInterdisciplinares: [], principaisConceitos: [],
    docentes: Array.from({ length: 300 }, (_, i) => ({ nome: `Docente ${i}`, total: i, temas: ['Outros'] })),
    catalogo,
  };
  const texto = promptConsultor(dossie, 'governança de dados na saúde');
  assert.match(texto, /TRABALHOS \(120 de 902 registros do recorte carregado\)/);
  assert.match(texto, /40 de 300 orientadores/);
  assert.match(texto, /Não conclua que um trabalho ausente não existe/);
  // O dossiê antigo levava 1.500 trabalhos e todos os orientadores em toda mensagem.
  assert.ok(texto.length < 25000, `prompt com ${texto.length} caracteres`);
});

test('o resumo do que casa com a pergunta vai junto, e o prompt não diz que ficou sem', () => {
  const comResumo = catalogo.map((c, i) => ({ ...c, resumo: `Resumo de ${c.titulo}, número ${i}. ${'Texto do resumo. '.repeat(100)}` }));
  const dossie: DossieConsultor = {
    nomePrograma: 'Programa X', totalDocumentos: 902, lideresVolume: [], pontesInterdisciplinares: [], principaisConceitos: [], docentes: [], catalogo: comResumo,
  };
  const texto = promptConsultor(dossie, 'quais os achados sobre governança de dados na saúde?', 0, true);
  const secao = texto.slice(texto.indexOf('--- RESUMOS ('));
  assert.ok(secao.indexOf('Resumo de Governança de dados na saúde') > 0, 'faltou o resumo do trabalho perguntado');
  assert.ok(secao.indexOf('Resumo de Governança') < secao.indexOf('Resumo de Cidades'), 'a ordem é a da relevância');
  assert.ok(secao.length < MAX_RESUMOS_CORTESIA + 1500, `resumos com ${secao.length} caracteres`);
  assert.doesNotMatch(texto, /Não recebeu resumos/);
  assert.match(promptConsultor({ ...dossie, catalogo }, 'governança'), /Nenhum dos trabalhos listados tem resumo/);
});

test('resumos: teto respeitado, repetido uma vez só, longo cortado com aviso e dado cercado', () => {
  const r = selecionarResumos([item(1, { resumo: 'a'.repeat(5000) }), item(2), item(3, { resumo: 'b'.repeat(300) }), item(4, { resumo: 'b'.repeat(300) }), item(5, { resumo: 'c'.repeat(900) })], 4000);
  assert.deepEqual(r.map((x) => x.titulo), ['Trabalho 1', 'Trabalho 3']);
  assert.match(r[0].resumo, /\[resumo cortado aqui por tamanho\]$/);
  assert.ok(r.reduce((n, x) => n + x.resumo.length, 0) <= 4000);
});

test('cortesia: recorte grande com conversa cheia cabe no teto, e quem cede são os resumos', () => {
  const temas = [...Array.from({ length: 40 }, (_, i) => `Tema de nome comprido número ${i}`), 'Contabilidade'];
  const dossie: DossieConsultor = {
    nomePrograma: 'Programa X', totalDocumentos: 902, lideresVolume: [], pontesInterdisciplinares: [], principaisConceitos: [],
    docentes: Array.from({ length: 300 }, (_, i) => ({ nome: `Docente ${i}`, total: i, temas })),
    catalogo: catalogo.map((c) => ({ ...c, titulo: `${c.titulo} ${'com título longo '.repeat(12)}`, resumo: `${c.titulo} ${'texto '.repeat(300)}` })),
  };
  const conversa = (n: number) => [{ role: 'user', content: 'x'.repeat(n) }];
  const cheio = promptConsultor(dossie, 'governança', 3, true, conversa(38000));
  assert.ok(cheio.length + 38000 <= LIMITE_PEDIDO_CORTESIA, `pedido com ${cheio.length + 38000}`);
  assert.ok(cheio.length < promptConsultor(dossie, 'governança', 3, true).length, 'conversa longa deixa menos resumos');
  assert.match(promptConsultor(dossie, 'governança', 3, true, conversa(60000)), /Nenhum resumo coube/);
  assert.match(promptConsultor(dossie, 'quem orienta contabilidade?', 0, true), /temas: Contabilidade, .* e mais 33/);
});

const conversaSobreSaude = [
  { role: 'user', content: 'quais trabalhos tratam de governança de dados na saúde?' },
  { role: 'assistant', content: 'Um só: [Governança de dados](https://exemplo/901).' },
];
const seguir = (pergunta: string) => selecionarCatalogo(catalogo, pergunta, MAX_CATALOGO, [...conversaSobreSaude, { role: 'user', content: pergunta }]).itens.map((i) => i.titulo);

test('continuação sem assunto próprio: o trabalho citado vem primeiro, depois o assunto anterior', () => {
  for (const p of ['e os métodos deles?', 'Quais foram as conclusões?', 'explique melhor', 'compare os dois primeiros', 'algum desses trata de governança?']) {
    assert.deepEqual(seguir(p).slice(0, 2), ['Governança de dados na saúde', 'Cidades inteligentes e governança'], p);
  }
});

test('pergunta com assunto novo: ele vem primeiro, e o citado fica antes do que casa só em parte', () => {
  assert.deepEqual(seguir('agora quero trabalhos sobre governança de cidades').slice(0, 2), ['Cidades inteligentes e governança', 'Governança de dados na saúde']);
  assert.deepEqual(seguir('quero algo de cidades com drones').slice(0, 2), ['Governança de dados na saúde', 'Cidades inteligentes e governança']);
  assert.deepEqual(seguir('e sobre cidades inteligentes?').slice(0, 2), ['Cidades inteligentes e governança', 'Governança de dados na saúde']);
});

test('citados: por link inteiro ou título, na ordem do texto, pulando resposta que não cita nada', () => {
  const nomes = (conversa: Array<{ role: string; content: string }>) => citadosNaConversa(catalogo, conversa).map((i) => i.titulo);
  assert.deepEqual(nomes([...conversaSobreSaude, { role: 'assistant', content: 'Não tenho o texto integral.' }]), ['Governança de dados na saúde']);
  assert.deepEqual(nomes([{ role: 'assistant', content: 'Veja https://exemplo/90. E CIDADES INTELIGENTES E GOVERNANCA, e https://exemplo/9011' }]), ['Trabalho 90', 'Cidades inteligentes e governança']);
  assert.deepEqual(nomes([{ role: 'user', content: 'https://exemplo/901' }]), [], 'só as respostas contam');
});
