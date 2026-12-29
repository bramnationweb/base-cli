import { describe, expect, it, vi } from 'vitest';
import {
  collect,
  createDreamClient,
  DreamApiError,
  DreamError,
  DreamNetworkError,
  DreamResponseError,
} from '../src/index.ts';

type Reply = Response | Error;
const json = (body: unknown, status = 200) => Response.json(body, { status });
const refused = () => new TypeError('fetch failed');

/** A client whose requests get these replies, in order. */
function scripted(...replies: Reply[]) {
  const send = vi.fn(async (_request: Request) => {
    const reply = replies.shift();
    if (!reply) throw new Error('Unexpected extra request');
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const client = createDreamClient({ token: 'secret-token', fetch: send });
  return { client, send };
}

describe('retries', () => {
  it.each([
    ['a network failure', refused()],
    ['a 5xx', json({ error: 'down', code: 'INTERNAL_ERROR' }, 503)],
  ])('retries a read once after %s', async (_name, failure) => {
    const { client, send } = scripted(failure, json({ id: 'ds' }));
    await expect(client.datasets.get('ws', 'ds')).resolves.toEqual({ id: 'ds' });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second failure', async () => {
    const { client, send } = scripted(refused(), refused());
    await expect(client.datasets.get('ws', 'ds')).rejects.toMatchObject({
      name: 'DreamNetworkError',
      mayHaveSucceeded: false,
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('does not retry a 4xx', async () => {
    const { client, send } = scripted(json({ error: 'no', code: 'X' }, 404));
    await expect(client.datasets.get('ws', 'ds')).rejects.toThrow('no');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('never retries a write, and says it may have worked', async () => {
    const dropped = scripted(refused());
    const request = dropped.client.datasets.refresh('ws', 'ds');
    await expect(request).rejects.toBeInstanceOf(DreamNetworkError);
    await expect(request).rejects.toMatchObject({ mayHaveSucceeded: true });
    expect(dropped.send).toHaveBeenCalledTimes(1);

    const failed = scripted(json({ error: 'down', code: 'X' }, 500));
    await expect(
      failed.client.healthReports.create('ws', 'conn'),
    ).rejects.toBeInstanceOf(DreamApiError);
    expect(failed.send).toHaveBeenCalledTimes(1);
  });
});

it('times out a request that never answers', async () => {
  const client = createDreamClient({
    token: 't',
    timeoutMs: 20,
    fetch: (request) =>
      new Promise((_resolve, reject) => {
        request.signal.addEventListener('abort', () =>
          reject(request.signal.reason),
        );
      }),
  });
  await expect(client.datasets.get('ws', 'ds')).rejects.toMatchObject({
    name: 'DreamNetworkError',
    timedOut: true,
  });
});

describe('unexpected responses', () => {
  it.each([
    ['HTML', new Response('<html>', { status: 200 })],
    ['a list without data', json({ items: [] })],
    ['a bare array', json([])],
  ])('rejects %s', async (_name, reply) => {
    const { client } = scripted(reply);
    await expect(collect(client.workspaces.list())).rejects.toBeInstanceOf(
      DreamResponseError,
    );
  });

  it('copes with an error that has no envelope', async () => {
    const { client } = scripted(new Response('Not found', { status: 404 }));
    await expect(client.datasets.get('ws', 'ds')).rejects.toMatchObject({
      status: 404,
      code: undefined,
      message: 'The API answered with HTTP 404',
    });
  });
});

describe('pagination', () => {
  it('continues past an empty page', async () => {
    const { client } = scripted(
      json({ data: [], nextCursor: 'a' }),
      json({ data: [{ id: 'ws' }] }),
    );
    expect(await collect(client.workspaces.list())).toEqual([{ id: 'ws' }]);
  });

  it('stops requesting pages once it has enough', async () => {
    const { client, send } = scripted(
      json({ data: [{ id: 'a' }, { id: 'b' }], nextCursor: 'next' }),
    );
    expect(await collect(client.workspaces.list(), 1)).toEqual([{ id: 'a' }]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('fails rather than looping on a repeated cursor', async () => {
    const { client } = scripted(
      json({ data: [], nextCursor: 'same' }),
      json({ data: [], nextCursor: 'same' }),
    );
    await expect(collect(client.workspaces.list())).rejects.toThrow('twice');
  });

  it('sends the page size and cursor', async () => {
    const { client, send } = scripted(
      json({ data: [], nextCursor: 'c 2' }),
      json({ data: [] }),
    );
    await collect(client.datasets.list('ws', { pageSize: 5 }));
    const query = new URL(send.mock.calls[1]![0].url).searchParams;
    expect(Object.fromEntries(query)).toEqual({ limit: '5', cursor: 'c 2' });
  });
});

describe('requests', () => {
  it('asks for the token each time, so it can be refreshed', async () => {
    const seen: (string | null)[] = [];
    let issued = 0;
    const client = createDreamClient({
      token: async () => `token-${++issued}`,
      fetch: async (request) => {
        seen.push(request.headers.get('authorization'));
        return json({ id: 'ds' });
      },
    });
    await client.datasets.get('ws', 'ds');
    await client.datasets.get('ws', 'ds');
    expect(seen).toEqual(['Bearer token-1', 'Bearer token-2']);
  });

  it('passes through errors from the token function', async () => {
    const client = createDreamClient({
      token: () => {
        throw new DreamError('Not logged in');
      },
    });
    await expect(client.datasets.get('ws', 'ds')).rejects.toThrow(
      'Not logged in',
    );
  });

  it('escapes ids in the path', async () => {
    const { client, send } = scripted(json({ id: 'x' }));
    await client.datasets.get('ws', '../secrets');
    expect(send.mock.calls[0]![0].url).toContain('/datasets/..%2Fsecrets');
  });

  it('keeps the token out of errors', async () => {
    const { client } = scripted(refused(), refused());
    const error = await client.datasets.get('ws', 'ds').catch((e) => e);
    expect(JSON.stringify(error) + error.stack).not.toContain('secret-token');
  });

  it.each(['http://api.example.com/v1', 'ftp://localhost', 'nonsense'])(
    'refuses to send a token to %s',
    (baseUrl) => {
      expect(() => createDreamClient({ token: 't', baseUrl })).toThrow(
        'Invalid API URL',
      );
    },
  );
});
