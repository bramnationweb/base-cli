import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { MockOAuth } from './oauth.ts';
import { sendJson } from './respond.ts';
import { Scenario } from './scenario.ts';

const HOST = '127.0.0.1';
const API_PREFIX = '/v1';
const SPEC = fileURLToPath(new URL('../openapi.yaml', import.meta.url));

export interface MockOptions {
  /** 0 (the default) picks a free port. */
  port?: number;
  /** How many times a new health report answers `generating` when polled. */
  pollsUntilComplete?: number;
}

export interface Mock {
  /** Origin, which is also the OAuth issuer. */
  url: string;
  /** Base URL for API requests, including `/v1`. */
  apiUrl: string;
  close(): Promise<void>;
}

/**
 * Starts the mock API: Prism serves the spec's examples, and a thin proxy in
 * front adds what Prism can't do because it keeps no state (health reports
 * that finish, second pages, and an OAuth server to log in to).
 */
export async function startMock(options: MockOptions = {}): Promise<Mock> {
  const { port = 0, pollsUntilComplete = 2 } = options;
  const scenario = new Scenario(pollsUntilComplete);
  const oauth = new MockOAuth();
  const prism = await startPrism();
  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (!res.headersSent) {
        sendJson(res, 502, { error: String(error), code: 'MOCK_FAILURE' });
      } else {
        res.destroy();
      }
    });
  });

  let url: string;
  try {
    url = await listen(server, port);
  } catch (error) {
    await prism.close();
    throw error;
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const target = new URL(req.url ?? '/', url);
    const body = await text(req);

    if (await oauth.handle(req.method ?? 'GET', target, body, res)) return;

    if (!target.pathname.startsWith(`${API_PREFIX}/`)) {
      sendJson(res, 404, { error: 'No such route', code: 'NOT_FOUND' });
      return;
    }

    const method = req.method ?? 'GET';
    const path = target.pathname.slice(API_PREFIX.length);
    const { authorization } = req.headers;
    const prefer =
      req.headers.prefer?.toString() ??
      scenario.prefer(method, path, target.searchParams, authorization);

    const headers = new Headers({ accept: 'application/json' });
    if (authorization) headers.set('authorization', authorization);
    if (prefer) headers.set('prefer', prefer);

    const upstream = await fetch(`${prism.url}${path}${target.search}`, {
      method,
      headers,
    });
    const payload = await upstream.text();
    scenario.observe(method, path, upstream.status);
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
    });
    res.end(payload);
  }

  return {
    url,
    apiUrl: `${url}${API_PREFIX}`,
    async close() {
      server.closeAllConnections();
      await Promise.all([
        new Promise<void>((resolve) => server.close(() => resolve())),
        prism.close(),
      ]);
    },
  };
}

async function listen(server: Server, port: number): Promise<string> {
  server.listen(port, HOST);
  await once(server, 'listening');
  return `http://${HOST}:${(server.address() as AddressInfo).port}`;
}

interface Prism {
  url: string;
  close(): Promise<void>;
}

async function startPrism(): Promise<Prism> {
  const port = await freePort();
  const manifest = createRequire(import.meta.url).resolve(
    '@stoplight/prism-cli/package.json',
  );
  const bin = join(dirname(manifest), 'dist', 'index.js');
  const child = spawn(
    prismNode(),
    [bin, 'mock', '--host', HOST, '--port', String(port), SPEC],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  // Never leave Prism behind if this process exits without calling close().
  const kill = () => child.kill();
  process.once('exit', kill);

  await prismReady(child);
  return {
    url: `http://${HOST}:${port}`,
    async close() {
      process.off('exit', kill);
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    },
  };
}

/**
 * Prism needs a newer Node than the rest of the repo. pnpm installs one for this
 * package, so use it even when a test on an older Node starts the mock.
 */
function prismNode(): string {
  const pinned = fileURLToPath(
    new URL('../node_modules/node/bin/node', import.meta.url),
  );
  return existsSync(pinned) ? pinned : process.execPath;
}

function prismReady(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes('Prism is listening')) finish();
    };
    const onExit = () => finish(new Error(`Prism failed to start:\n${output}`));
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error(`Prism did not start within 30s:\n${output}`));
    }, 30_000);

    function finish(error?: Error) {
      clearTimeout(timer);
      child.off('exit', onExit);
      child.stdout?.off('data', onData).resume();
      child.stderr?.off('data', onData).resume();
      if (error) reject(error);
      else resolve();
    }

    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', onExit);
    child.once('error', finish);
  });
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await listen(probe, 0);
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
