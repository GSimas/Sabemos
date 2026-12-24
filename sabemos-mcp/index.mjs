#!/usr/bin/env node
/**
 * Servidor MCP do Sabemos: o acervo indexado da UFSC — 95 mil registros de
 * teses, dissertações e TCCs — como ferramentas de um assistente.
 *
 * Roda na máquina de quem usa, por stdio, e fala direto com o PostgREST do
 * índice. As mesmas ferramentas estão em https://sabemos.gustavosimas.com/mcp,
 * para quem prefere colar um endereço a instalar.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { criarServidor } from './ferramentas.mjs';

await criarServidor({ McpServer, z }).connect(new StdioServerTransport());
