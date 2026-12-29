import { startMock } from './server.ts';

const port = Number(process.env.MOCK_PORT ?? 4010);
const mock = await startMock({ port }).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(
    `Port ${port} is already in use. Stop the other process, or pick another ` +
      'port:\n  MOCK_PORT=4011 pnpm mock',
  );
  process.exit(1);
});

console.log(`Dreambase mock API listening on ${mock.apiUrl}

Try it:
  curl ${mock.apiUrl}/workspaces -H "Authorization: Bearer mock_token"

Any token works. Tokens like mock_401, mock_403 or mock_429 force that error.
Press Ctrl+C to stop.`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void mock.close());
}
