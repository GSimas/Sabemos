import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularGenealogia } from '../src/lib/destaques';
import { ehColecaoExtra, ehNivelExtra, normalizarNivel } from '../src/lib/entities';
import type { Documento } from '../src/types';

const doc = (autor: string, orientador: string): Documento => ({
  titulo: autor, nivel_academico: 'Tese', autores: [autor], orientador, co_orientadores: [], palavras_chave: [],
  macrotema: '', resumo: '', programa_origem: 'P', url: '', ano: 2020,
});

test('formadores de orientadores listam quem cada um formou, sem autoformação nem alunos que não orientam', () => {
  const docs = [doc('Bruna', 'Ana'), doc('Carlos', 'Ana'), doc('Davi', 'Ana'), doc('Ana', 'Ana'), doc('Elisa', 'Bruna')];
  const { formadores } = calcularGenealogia(docs, { orientadores: new Set(['Ana', 'Bruna']), coorientadores: new Set(['Carlos']) });
  assert.deepEqual(formadores, [['Ana', ['Bruna', 'Carlos']]]);
});

test('iniciação científica e evento têm nível próprio e não contam como formação', () => {
  assert.deepEqual(['Iniciação Científica', 'Trabalho em Evento', 'TCC (Graduação)', 'Tese (Doutorado)', ''].map(normalizarNivel),
    ['Iniciação Científica', 'Trabalhos em Evento', 'TCC', 'Teses', 'Outros']);
  assert.deepEqual(['Iniciação Científica', 'Trabalho em Evento', 'TCC (Graduação)', ''].map(ehNivelExtra), [true, true, false, false]);
  assert.deepEqual(['Iniciação Científica: Química', 'Evento: ENSUS', 'TCC Eventos', 'Programa de Pós-Graduação em Química'].map(ehColecaoExtra), [true, true, false, false]);
  const { formadores } = calcularGenealogia([{ ...doc('Bruna', 'Ana'), nivel_academico: 'Iniciação Científica' }], { orientadores: new Set(['Ana', 'Bruna']), coorientadores: new Set() });
  assert.deepEqual(formadores, []);
});
