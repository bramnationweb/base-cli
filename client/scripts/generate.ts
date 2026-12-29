/**
 * Generates src/generated from the spec. With --check, writes nothing and fails
 * if the committed files are out of date.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { parse } from 'yaml';

interface Operation {
  operationId: string;
  security: { oauth: string[] }[];
}

const spec = new URL(import.meta.resolve('@bramnation/dream-spec/openapi.yaml'));
const outDir = new URL('../src/generated/', import.meta.url);
const banner = '// Generated from spec/openapi.yaml by `pnpm generate`. Do not edit.\n';

const files = {
  'schema.ts': banner + astToString(await openapiTS(spec)),
  'scopes.ts': banner + scopes(await readFile(spec, 'utf8')),
};

const check = process.argv.includes('--check');
const stale: string[] = [];
for (const [name, content] of Object.entries(files)) {
  const file = new URL(name, outDir);
  if (!check) {
    await writeFile(file, content);
  } else if ((await readFile(file, 'utf8').catch(() => '')) !== content) {
    stale.push(fileURLToPath(file));
  }
}

if (stale.length > 0) {
  console.error(
    `Out of date with the spec:\n  ${stale.join('\n  ')}\nRun: pnpm generate`,
  );
  process.exitCode = 1;
}

/** The OAuth scopes each operation needs, for explaining a 403. */
function scopes(yaml: string): string {
  const { paths } = parse(yaml) as {
    paths: Record<string, Record<string, Operation>>;
  };
  const lines = Object.values(paths).flatMap((item) =>
    ['get', 'post']
      .map((method) => item[method])
      .filter((operation) => operation !== undefined)
      .map(({ operationId, security }) => {
        const required = security.flatMap(({ oauth }) => oauth);
        return `  ${operationId}: ${JSON.stringify(required)},\n`;
      }),
  );
  return `export const operationScopes = {\n${lines.join('')}} as const;\n`;
}
