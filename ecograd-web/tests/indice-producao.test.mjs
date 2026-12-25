import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agruparObras, campo, chaveTitulo, comDoiAlheio, extrairDoi, extrairIssn, idDaObra, ids, juntarRepetidas, limpo, nomesDoRi, nomesDosProgramas, comCodigoPeloNome, pessoasDoSabemos, pessoasPeloNome, tipoDaDeclaracao, vinculos } from '../scripts/indice-producao.mjs';
import { lerDecisoes } from '../scripts/capes-ponte.mjs';

const decl = (o) => ({ id: '1', programa: '41001010001P1', ano: 2022, tipo: 'artigo', titulo: 'Redes e água', doi: null, issn: null, idioma: 'PORTUGUES', veiculo: '(0000-0000) REVISTA', livro: null, ...o });

test('DOI: do primeiro campo que tiver um, em minúsculas e sem pontuação final', () => {
  assert.equal(extrairDoi('', 'HTTP://DX.DOI.ORG/10.18316/SDH.V9I1.6850'), '10.18316/sdh.v9i1.6850');
  assert.equal(extrairDoi('10.1016/J.JMMM.2017.02.015.', 'https://doi.org/10.9999/outro'), '10.1016/j.jmmm.2017.02.015');
  assert.equal(extrairDoi('-', '-'), null);
  assert.equal(extrairDoi('doi 10.12/x'), null, 'prefixo curto demais não é DOI');
});

test('ISSN do nome da revista; vazio e "-" viram null', () => {
  assert.equal(extrairIssn('(2316-286x) REVISTA SAÚDE'), '2316-286X');
  assert.equal(extrairIssn('REVISTA SEM ISSN'), null);
  assert.equal(limpo(' - '), null);
  assert.equal(limpo(' PORTUGUES '), 'PORTUGUES');
});

test('tipo: livro inteiro é livro, o resto do arquivo de livros é capítulo', () => {
  assert.equal(tipoDaDeclaracao('ARTIGO EM PERIÓDICO', ''), 'artigo');
  assert.equal(tipoDaDeclaracao('TRABALHO EM ANAIS', ''), 'anais');
  assert.equal(tipoDaDeclaracao('LIVRO', 'OBRA COMPLETA'), 'livro');
  for (const c of ['CAPÍTULO', 'PREFÁCIO', 'APRESENTAÇÃO', 'VERBETE']) assert.equal(tipoDaDeclaracao('LIVRO', c), 'capitulo');
  assert.throws(() => tipoDaDeclaracao('PATENTE', ''), /fora do escopo/);
});

test('chave sem DOI: título genérico não junta revistas nem livros diferentes', () => {
  assert.notEqual(chaveTitulo(decl({ titulo: 'Apresentação', issn: '1111-1111' })), chaveTitulo(decl({ titulo: 'Apresentação', issn: '2222-2222' })));
  assert.notEqual(chaveTitulo(decl({ tipo: 'capitulo', titulo: 'Prefácio', livro: 'Livro A' })), chaveTitulo(decl({ tipo: 'capitulo', titulo: 'Prefácio', livro: 'Livro B' })));
  assert.notEqual(chaveTitulo(decl({ tipo: 'anais' })), chaveTitulo(decl({ tipo: 'artigo' })), 'anais e artigo de mesmo título são obras diferentes');
  assert.equal(chaveTitulo(decl({ titulo: 'REDES E ÁGUA' })), chaveTitulo(decl({ titulo: 'Redes e  agua' })));
});

test('obra: pelo DOI, e quem não tem DOI entra na obra do único DOI das irmãs', () => {
  const ds = [
    decl({ id: '1', doi: '10.1000/a', programa: 'P1', ano: 2021 }),
    decl({ id: '2', programa: 'P2', ano: 2023, titulo: 'REDES E ÁGUA' }),
    decl({ id: '3', programa: 'P1', ano: 2022 }),
    decl({ id: '4', titulo: 'Outra obra', doi: '10.1000/b' }),
    decl({ id: '5', titulo: 'Outra obra', doi: '10.1000/c' }),
    decl({ id: '6', titulo: 'Outra obra' }),
  ];
  const obras = new Map(agruparObras(ds).map((o) => [o.chave, o]));
  const a = obras.get('doi:10.1000/a');
  assert.match(a.id, /^[0-9a-f]{16}$/);
  assert.equal(a.id, idDaObra('doi:10.1000/a'), 'o id é estável entre execuções');
  assert.deepEqual(ds.slice(0, 3).map((d) => d.obra), [a.id, a.id, a.id]);
  assert.deepEqual([a.declaracoes, a.programas, a.ano_min, a.ano_max, a.doi, a.titulo], [3, 2, 2021, 2023, '10.1000/a', 'Redes e água']);
  assert.equal(ds[5].obra, obras.get(chaveTitulo(ds[5]))?.id, 'com dois DOIs entre as irmãs, não escolhe nenhum');
  assert.equal(obras.size, 4);
});

test('repetidas: o mesmo trabalho no OpenAlex junta, se o tipo e o título concordam', () => {
  const ds = [
    decl({ id: '1', titulo: 'Redes e água: um estudo', issn: '1111-1111', ano: 2021, programa: 'P1' }),
    decl({ id: '2', titulo: 'Redes e água: um estudo', issn: '2222-2222', ano: 2021, programa: 'P1' }),
    decl({ id: '3', titulo: 'Redes e água', issn: '2222-2222', ano: 2022, programa: 'P2', doi: '10.1000/a' }),
    decl({ id: '4', titulo: 'Redes e água', tipo: 'anais' }),
    decl({ id: '5', titulo: 'Práticas parentais de pais de pré-escolares', doi: '10.1000/b' }),
    decl({ id: '6', titulo: 'Práticas parentais de mães de crianças pequenas' }),
    decl({ id: '7', titulo: 'Sem par no OpenAlex' }),
  ];
  const separadas = agruparObras(ds);
  const id = (n) => ds[n - 1].obra;
  const [a, b, c, anais, pais, maes, semPar] = [1, 2, 3, 4, 5, 6, 7].map(id);
  const obras = juntarRepetidas(separadas, ds, [[a, 'W1'], [b, 'W1'], [c, 'W1'], [anais, 'W1'], [pais, 'W2'], [maes, 'W2']]);
  assert.deepEqual(ds.map((d) => d.obra), [c, c, c, anais, pais, maes, semPar], 'fica o id de quem tem DOI; outro tipo e outro título não juntam');
  const junta = obras.find((o) => o.id === c);
  assert.deepEqual([junta.declaracoes, junta.programas, junta.ano_min, junta.ano_max, junta.doi], [3, 2, 2021, 2022, '10.1000/a']);
  assert.deepEqual(obras.map((o) => o.id).sort(), [c, anais, pais, maes, semPar].sort());
  assert.equal(juntarRepetidas(separadas, ds, []).length, separadas.length, 'sem a coleta, nada muda');
});

test('repetidas: a conferência vale mais que a semelhança do título', () => {
  const ds = [
    decl({ id: '1', titulo: 'Networks and water', doi: '10.1000/a' }),
    decl({ id: '2', titulo: 'Redes e água' }),
    decl({ id: '3', titulo: 'Yang-Mills', doi: '10.1000/b' }),
    decl({ id: '4', titulo: 'Yang-Mills e estatística' }),
    decl({ id: '5', titulo: 'Perfil de agravos', doi: '10.1000/c' }),
    decl({ id: '6', titulo: 'Perfil de agravos em professores' }),
  ];
  const separadas = agruparObras(ds);
  const [en, pt, curto, longo, perfil, perfil2] = ds.map((d) => d.obra);
  const decisoes = lerDecisoes(`id_com_doi;id_sem_doi;decisao\n${en};${pt};mesma\n${curto};${longo};outra\n${perfil};${perfil2};duvida\n`, ['id_com_doi', 'id_sem_doi']);
  const obras = juntarRepetidas(separadas, ds, [[en, 'W1'], [pt, 'W1'], [curto, 'W2'], [longo, 'W2'], [perfil, 'W3'], [perfil2, 'W3']], decisoes);
  assert.deepEqual(ds.map((d) => d.obra), [en, en, curto, longo, perfil, perfil2], 'mesma junta a tradução; outra e dúvida não juntam nem com título parecido');
  const doi = (id) => obras.find((o) => o.id === id).doi;
  assert.deepEqual([doi(en), doi(curto), doi(perfil)], ['10.1000/a', null, '10.1000/c'], 'só a outra perde o DOI, que é do outro trabalho');
  assert.equal(ds[2].doi, '10.1000/b', 'a declaração guarda o DOI dado à CAPES');
  assert.deepEqual([...comDoiAlheio(decisoes)], [curto]);
});

test('vínculos dos dois lados, com vários ids num campo só', () => {
  const producoes = [{ id: '10', vinculo: '100 | 101' }, { id: '11', vinculo: '' }];
  const teses = [{ id: '100', vinculo: '10' }, { id: '102', vinculo: '11 | 99' }];
  assert.deepEqual(ids(' 1 | x | 2 '), ['1', '2']);
  assert.deepEqual(vinculos(producoes, teses).map((v) => `${v.declaracao_id}-${v.tese_capes_id}-${v.origem}`).sort(),
    ['10-100-ambas', '10-101-producao', '11-102-tese'], 'produção 99 não existe aqui e fica fora');
});

test('CSV do Postgres: NULL, booleano e aspas', () => {
  assert.deepEqual([null, '', true, false, 'a"b', 3].map(campo), ['\\N', '\\N', 't', 'f', '"a""b"', '"3"']);
});

test('o nome do programa é o do ano-base mais recente, e código sem nome fica de fora', () => {
  const nomes = nomesDosProgramas([
    { codigo: 'A', nome: 'ENGENHARIA', ano: 2018 },
    { codigo: 'A', nome: 'ENGENHARIA E GESTÃO', ano: 2023 },
    { codigo: 'A', nome: 'OUTRO', ano: 2023 },
    { codigo: 'B', nome: '-', ano: 2024 },
    { codigo: '', nome: 'SEM CÓDIGO', ano: 2024 },
  ]);
  assert.deepEqual([...nomes], [['A', 'ENGENHARIA E GESTÃO']]);
});

test('pessoas: o código da tese chega ao nome do RI; duas grafias, nome que não concorda e dúvida ficam fora', () => {
  let n = 0;
  const par = (capes, ri = {}, extra = {}) => ({
    capes: { discente: 'ANA MARIA DA SILVA', discenteId: '10', orientador: 'JOAO PEREIRA SOUZA', orientadorId: '20', ...capes },
    ri: { url: `u${(n += 1)}`, autores: ['Silva, Ana Maria da'], orientador: ' Souza, Joao Pereira ', ...ri },
    autorConfere: true, orientadorPrincipalConfere: true, ...extra,
  });
  const pontes = [
    par({}),
    // Tese em dupla: só o autor do RI que confere com o discente da CAPES leva o código dele.
    par({ discente: 'PEDRO LIMA NUNES', discenteId: '11' }, { autores: ['Nunes, Pedro Lima', 'Costa, Bruna'] }),
    // Orientador do RI é outro (era coorientador) e o autor não confere: nada se liga.
    par({ discente: 'RITA LOPES', discenteId: '12', orientadorId: '30' }, { autores: ['Lopes, Rita'] }, { autorConfere: false, orientadorPrincipalConfere: false }),
    // Duas grafias do RI que só diferem na pontuação: a mesma pessoa, vale a de mais teses.
    par({ discente: 'X Y', discenteId: '', orientadorId: '40' }, { autores: [], orientador: 'Paladini, Edson P' }),
    par({ discente: 'X Y', discenteId: '', orientadorId: '40' }, { autores: [], orientador: 'Paladini, Edson P.' }),
    // Dois nomes diferentes para o mesmo código: nada decide qual.
    par({ discente: 'X Y', discenteId: '', orientadorId: '50' }, { autores: [], orientador: 'Lima, Carlos' }),
    par({ discente: 'X Y', discenteId: '', orientadorId: '50' }, { autores: [], orientador: 'Lima, Carlos Alberto' }),
    // Par conferido com dúvida: nem o discente nem o orientador dele entram.
    par({ discente: 'MARIA CLARA DIAS', discenteId: '14' }, { autores: ['Dias, Maria Clara'] }),
    // O código da CAPES aparece na produção com o nome de outra pessoa: a trava segura.
    par({ discente: 'GABRIELA DA SILVA', discenteId: '15' }, { autores: ['Silva, Gabriela da'] }),
    // Ligada, mas sem nenhuma autoria na produção: não precisa estar na ponte.
    par({ discente: 'LUIS COSTA NETO', discenteId: '16' }, { autores: ['Costa Neto, Luis'] }),
  ];
  const autores = [
    ['1', 1, 'ANA MARIA DA SILVA', 'DISCENTE', '10', null], ['1', 2, 'JOAO PEREIRA SOUZA', 'DOCENTE', '20', 'PERMANENTE'],
    ['2', 1, 'PEDRO LIMA NUNES', 'EGRESSO', '11', null], ['3', 1, 'RITA LOPES', 'DISCENTE', '12', null],
    ['3', 2, 'FULANO DE TAL', 'DOCENTE', '30', null], ['4', 1, 'EDSON PACHECO PALADINI', 'DOCENTE', '40', null],
    ['5', 1, 'MARIA CLARA DIAS', 'DISCENTE', '14', null], ['6', 1, 'JESUALDO DA SILVA', 'DISCENTE', '15', null],
    ['8', 1, 'CARLOS ALBERTO LIMA', 'DOCENTE', '50', null],
    ['7', 1, 'CONVIDADO EXTERNO', 'PARTICIPANTE EXTERNO', null, null],
  ];
  const r = pessoasDoSabemos(pontes, autores, (p) => (p.capes.discenteId === '14' ? 'duvida' : null));
  // O orientador 20 está em cinco das teses, mas a conferida com dúvida não conta.
  assert.deepEqual(r.linhas, [['10', 'Silva, Ana Maria da', 1], ['11', 'Nunes, Pedro Lima', 1], ['20', 'Souza, Joao Pereira', 4], ['40', 'Paladini, Edson P', 2]]);
  assert.deepEqual([r.duasGrafias, r.travadas], [1, 1]);
});

test('sem tese na ponte, a pessoa entra pelo nome completo, se ele for de uma só dos dois lados', () => {
  const autores = [
    ['1', 1, 'BRUNO CATARINO BISPO', 'DOCENTE', '60', 'PERMANENTE'], ['2', 1, 'Bruno Catarino Bispo', '-', null, null],
    // Homônimos na CAPES: dois códigos com o mesmo nome.
    ['3', 1, 'JOSE CARLOS DIAS', 'DISCENTE', '61', null], ['4', 1, 'JOSE CARLOS DIAS', 'DOCENTE', '62', null],
    // O nome já é de outro código pela ponte das teses.
    ['5', 1, 'ANA MARIA DA SILVA', 'EGRESSO', '63', null],
    // Mesmas partes em outra ordem é outro nome; parecido também não basta.
    ['6', 1, 'JOAO SILVA SOUZA', 'DOCENTE', '64', null], ['6', 2, 'RITA LOPES PRADO', 'DOCENTE', '65', null],
    // Duas partes: só docente que orienta no RI.
    ['7', 1, 'TAN YIGITCANLAR', 'DOCENTE', '66', null], ['7', 2, 'MARIA SANTOS', 'PARTICIPANTE EXTERNO', '67', null], ['7', 3, 'PAULO NUNES', 'DOCENTE', '68', null],
    // Código declarado também com o nome de outra pessoa.
    ['8', 1, 'LUCAS PEREIRA ROCHA', 'DISCENTE', '69', null], ['9', 1, 'CARLA MENDES', 'DISCENTE', '69', null],
    ['9', 2, 'JOSE CARLOS DIAS', '-', null, null],
  ];
  const nomes = nomesDoRi([
    { autores: ['Silva, Ana Maria da', 'Dias, Jose Carlos', 'Souza Silva, Joao', 'Prado, Rita Lopes do Carmo'], orientador: 'Bispo, Bruno Catarino.', co_orientadores: [] },
    { autores: ['Santos, Maria', 'Nunes, Paulo', 'Rocha, Lucas Pereira'], orientador: 'Bispo, Bruno Catarino', co_orientadores: ['Yigitcanlar, Tan'] },
    { autores: [], orientador: 'Bispo, Bruno Catarino' },
  ]);
  const linhas = pessoasPeloNome({ linhas: [['10', 'Silva, Ana Maria da', 1]], codigosTrocados: new Set() }, autores, nomes);
  assert.deepEqual(linhas, [['60', 'Bispo, Bruno Catarino', 0], ['66', 'Yigitcanlar, Tan', 0]]);
  // Autoria sem código: ganha o de quem está ligado; a do homônimo fica como veio.
  const comCodigo = comCodigoPeloNome(autores, linhas);
  assert.equal(comCodigo[1][4], '60');
  assert.equal(comCodigo.at(-1)[4], null);
});
