import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

test('ingestion worker applies an entire verified selection and rejects a changed base version', async () => {
  const originalFetch = fetch, originalSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  const messages: Array<{ type: string; docs?: unknown[]; baseVersion?: string; message?: string; origem?: string; selecao?: unknown }> = [];
  let receive: (e: { data: { programas: string[]; cursosTcc: string[]; recorte?: Array<{ tipo: string; nome: string }> } }) => Promise<void> = async () => { throw new Error('Worker not registered'); };
  const raw = Buffer.from(JSON.stringify({ schema: 1, indices: [2], registros: [{ programa_origem: 'A', titulo: 'Título', ano: '2024', autores: ['Autora'] }] }));
  const compressed = gzipSync(raw), sha256 = createHash('sha256').update(raw).digest('hex');
  const manifest = { version: 'a'.repeat(64), collections: { schema: 1, ppg: [{ nome: 'A', path: `/data/colecao-${sha256}.json.gz`, sha256, total: 1, bytes: compressed.length }], tcc: [] } };
  try {
    Object.defineProperty(globalThis, 'self', { configurable: true, value: { addEventListener: (_: string, callback: typeof receive) => { receive = callback; }, postMessage: (m: typeof messages[number]) => messages.push(m) } });
    await import('../src/workers/data.worker');
    for (const changed of [false, true]) {
      messages.length = 0; let calls = 0;
      globalThis.fetch = async url => {
        if (String(url).endsWith('/manifest.json')) { calls++; return new Response(JSON.stringify(calls === 1 ? manifest : { version: changed ? 'b'.repeat(64) : manifest.version })); }
        assert.equal(String(url), manifest.collections.ppg[0].path);
        return new Response(new Uint8Array(compressed));
      };
      await receive({ data: { programas: ['A'], cursosTcc: [] } });
      assert.equal(calls, 2);
      if (changed) {
        assert.equal(messages.some(m => m.type === 'pronto'), false);
        assert.match(messages.at(-1)?.message ?? '', /atualizada durante/);
      } else {
        const ready = messages.at(-1)!;
        assert.equal(ready.type, 'pronto'); assert.equal(ready.baseVersion, manifest.version);
        assert.equal(ready.docs?.length, 1); assert.equal((ready.docs![0] as { ano: number }).ano, 2024);
      }
    }
    // Recorte: a coleção inteira é baixada, mas só o que corresponde ao item
    // escolhido atravessa a fronteira do worker.
    globalThis.fetch = async url => new Response(String(url).endsWith('/manifest.json')
      ? JSON.stringify(manifest) : new Uint8Array(compressed));
    messages.length = 0;
    await receive({ data: { programas: ['A'], cursosTcc: [], recorte: [{ tipo: 'Autor', nome: 'Autora' }] } });
    assert.equal(messages.at(-1)?.type, 'pronto');
    assert.equal(messages.at(-1)?.docs?.length, 1);
    messages.length = 0;
    await receive({ data: { programas: ['A'], cursosTcc: [], recorte: [{ tipo: 'Autor', nome: 'Ninguém' }] } });
    assert.equal(messages.some(m => m.type === 'pronto'), false);
    assert.match(messages.at(-1)?.message ?? '', /corresponde a autor “Ninguém”/);

    // Recorte servido pelo índice (ADR 005): com o carimbo conferindo, os
    // registros do item vêm do banco e nenhuma coleção é baixada.
    const files = { 'base_consolidada_ufsc.json.gz': 'pos', 'base_tcc_ufsc.json.gz': 'tcc' };
    const indice = { url: 'https://indice.exemplo', chave: 'anon' };
    const doBanco = { c: 'ppg', p: 7, r: { programa_origem: 'B', titulo: 'De outra coleção', ano: '2021', autores: ['Autora'] } };
    for (const carimbo of ['pos', 'velho']) {
      const baixadas: string[] = [];
      globalThis.fetch = async url => {
        const u = String(url);
        if (u.endsWith('/manifest.json')) return new Response(JSON.stringify({ ...manifest, files }));
        if (u.includes('/rpc/registros_do_recorte')) return Response.json({ sha256_pos: carimbo, sha256_tcc: 'tcc', sha256_lotes: null, total: 1, teto: 5000, registros: [doBanco] });
        baixadas.push(u);
        return new Response(new Uint8Array(compressed));
      };
      messages.length = 0;
      // Pelo índice a análise cobre A e B; se ele falhar, a reserva (só A, o orçamento) é o que se baixa.
      await receive({ data: { programas: ['A', 'B'], cursosTcc: [], recorte: [{ tipo: 'Autor', nome: 'Autora' }], indice, reserva: { programas: ['A'], cursosTcc: [] } } as never });
      const pronto = messages.at(-1)!;
      assert.equal(pronto.type, 'pronto');
      assert.equal(pronto.origem, carimbo === 'pos' ? 'indice' : 'colecoes');
      assert.deepEqual(pronto.selecao, carimbo === 'pos' ? { programas: ['A', 'B'], cursosTcc: [] } : { programas: ['A'], cursosTcc: [] });
      if (carimbo === 'pos') {
        // Do banco: o registro da coleção B, que o teto de coleções nem baixaria.
        assert.deepEqual(baixadas, []);
        assert.deepEqual((pronto.docs as Array<{ titulo: string; ano: number }>).map(d => [d.titulo, d.ano]), [['De outra coleção', 2021]]);
        assert.ok(messages.some(m => /Recorte pelo índice: 1 registros de 1 coleções/.test((m as { text?: string }).text ?? '')));
      } else {
        // Carimbo de outra base: o índice não serve, e as coleções respondem como antes.
        assert.deepEqual(baixadas, [manifest.collections.ppg[0].path]);
        assert.deepEqual((pronto.docs as Array<{ titulo: string }>).map(d => d.titulo), ['Título']);
        assert.ok(messages.some(m => /outra versão da base/.test((m as { text?: string }).text ?? '')));
        assert.match(String((pronto as { motivoIndice?: string }).motivoIndice), /outra versão da base/);
      }
    }
    // Coleção escolhida inteira continua vindo da CDN, ao lado dos itens do banco,
    // sem repetir o que o banco trouxe dela.
    {
      const baixadas: string[] = [];
      const daColecaoA = { c: 'ppg', p: 2, r: { programa_origem: 'A', titulo: 'Título', ano: '2024', autores: ['Autora'] } };
      globalThis.fetch = async url => {
        const u = String(url);
        if (u.endsWith('/manifest.json')) return new Response(JSON.stringify({ ...manifest, files }));
        if (u.includes('/rpc/registros_do_recorte')) return Response.json({ sha256_pos: 'pos', sha256_tcc: 'tcc', sha256_lotes: null, total: 2, teto: 5000, registros: [daColecaoA, doBanco] });
        baixadas.push(u);
        return new Response(new Uint8Array(compressed));
      };
      messages.length = 0;
      await receive({ data: { programas: ['A'], cursosTcc: [], recorte: [{ tipo: 'Coleção', nome: 'A' }, { tipo: 'Autor', nome: 'Autora' }], indice } as never });
      assert.equal(messages.at(-1)?.type, 'pronto');
      assert.deepEqual(baixadas, [manifest.collections.ppg[0].path]);
      assert.deepEqual((messages.at(-1)!.docs as Array<{ titulo: string }>).map(d => d.titulo), ['Título', 'De outra coleção']);
    }
    // Catálogo extra (ADR 008): o índice não o tem. Sozinho, nem pergunta ao banco; junto de uma coleção comum,
    // vem da CDN, e o banco só completa as coleções escolhidas.
    {
      const rawX = Buffer.from(JSON.stringify({ schema: 1, indices: [0], registros: [{ programa_origem: 'Evento: X', titulo: 'No evento', ano: '2020', autores: ['Autora'] }] }));
      const gzX = gzipSync(rawX), shaX = createHash('sha256').update(rawX).digest('hex');
      const extra = { nome: 'Evento: X', path: `/data/colecao-${shaX}.json.gz`, sha256: shaX, total: 1, bytes: gzX.length };
      const comExtra = { ...manifest, files, collections: { ...manifest.collections, extra: [extra] } };
      const deOutra = { c: 'ppg', p: 9, r: { programa_origem: 'C', titulo: 'Não pedida', ano: '2020', autores: ['Autora'] } };
      for (const programas of [[], ['B']]) {
        let banco = 0;
        globalThis.fetch = async url => {
          const u = String(url);
          if (u.endsWith('/manifest.json')) return new Response(JSON.stringify(comExtra));
          if (u.includes('/rpc/registros_do_recorte')) { banco++; return Response.json({ sha256_pos: 'pos', sha256_tcc: 'tcc', sha256_lotes: null, total: 2, teto: 5000, registros: [doBanco, deOutra] }); }
          assert.equal(u, extra.path);
          return new Response(new Uint8Array(gzX));
        };
        messages.length = 0;
        await receive({ data: { programas, cursosTcc: ['Evento: X'], recorte: [{ tipo: 'Autor', nome: 'Autora' }], indice } as never });
        assert.equal(messages.at(-1)?.type, 'pronto', messages.at(-1)?.message);
        assert.equal(banco, programas.length);
        assert.deepEqual((messages.at(-1)!.docs as Array<{ titulo: string }>).map(d => d.titulo), programas.length ? ['No evento', 'De outra coleção'] : ['No evento']);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSelf) Object.defineProperty(globalThis, 'self', originalSelf); else Reflect.deleteProperty(globalThis, 'self');
  }
});
