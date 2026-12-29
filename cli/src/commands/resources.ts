import {
  collect,
  type Dataset,
  type DreamClient,
} from '@bramnation/dream-client';
import type { Command } from 'commander';
import type { ScopeOptions } from '../app.ts';
import type { Io } from '../io.ts';
import { clean, type Column, type Output } from '../output.ts';
import {
  action,
  examples,
  limitOption,
  type ListFlags,
  workspaceOption,
} from './shared.ts';

export function addResourceCommands(program: Command, io: Io) {
  const workspaces = program
    .command('workspaces')
    .description('See the workspaces you belong to');
  examples(workspaces, [['dream workspaces list', 'List your workspaces']]);
  examples(
    workspaces
      .command('list')
      .description('List your workspaces')
      .addOption(limitOption())
      .action(
        action<ListFlags>(io, async ({ client, out }, { limit }) => {
          const rows = await collect(client.workspaces.list(), limit);
          out.result(rows, () =>
            out.table(
              rows,
              [
                { header: 'ID', value: (row) => row.id },
                { header: 'NAME', value: (row) => row.name },
              ],
              'You are not in any workspace.',
            ),
          );
        }),
      ),
    [
      ['dream workspaces list', 'List your workspaces'],
      ["dream workspaces list --json | jq -r '.[].id'", 'Just the ids'],
    ],
  );

  const connections = program
    .command('connections')
    .description('See the sources connected to a workspace');
  examples(connections, [
    ['dream connections list', 'List connections in the current workspace'],
  ]);
  addList<{ type?: string }, { id: string; name?: string; type?: string }>(
    connections,
    io,
    {
      plural: 'connections',
      list: (client, id, { type }) =>
        client.connections.list(id, type === undefined ? {} : { type }),
      columns: [
        { header: 'ID', value: (row) => row.id },
        { header: 'NAME', value: (row) => row.name },
        { header: 'TYPE', value: (row) => row.type },
      ],
      examples: [
        ['dream connections list --workspace ws_demo', 'Choose a workspace'],
        ['dream connections list --type supabase', 'Only Supabase projects'],
      ],
    },
  ).option('--type <kind>', 'only this kind, such as supabase');

  const dashboards = program
    .command('dashboards')
    .description('See the dashboards in a workspace');
  examples(dashboards, [
    ['dream dashboards list', 'List dashboards in the current workspace'],
  ]);
  addList(dashboards, io, {
    plural: 'dashboards',
    list: (client, id) => client.dashboards.list(id),
    columns: [
      { header: 'ID', value: (row) => row.id },
      { header: 'NAME', value: (row) => row.name },
      { header: 'REFRESH', value: (row) => row.refreshState },
      { header: 'LATEST DATA', value: (row) => row.latestAggregationDate },
    ],
    examples: [
      ['dream dashboards list', 'List dashboards in the current workspace'],
      ['dream dashboards list --limit 5 --json', 'The first five, as JSON'],
    ],
  });

  const datasets = program
    .command('datasets')
    .description('See and refresh the datasets in a workspace');
  examples(datasets, [
    ['dream datasets list', 'List datasets in the current workspace'],
    ['dream datasets get ds_signups', 'Show one dataset and its columns'],
  ]);
  addList(datasets, io, {
    plural: 'datasets',
    list: (client, id) => client.datasets.list(id),
    columns: [
      { header: 'ID', value: (row) => row.id },
      { header: 'NAME', value: (row) => row.name },
      { header: 'ROWS', value: (row) => row.rowCount, align: 'right' },
      { header: 'COLUMNS', value: (row) => row.columns?.length, align: 'right' },
      { header: 'EXPIRES', value: expiry },
    ],
    examples: [
      ['dream datasets list', 'List datasets in the current workspace'],
      ['dream datasets list --limit 10', 'Only the first ten'],
    ],
  });

  examples(
    datasets
      .command('get')
      .description('Show one dataset and its columns')
      .argument('<dataset-id>', 'id from dream datasets list')
      .addOption(workspaceOption())
      .action(
        action<ScopeOptions>(io, async (app, options, [id]) => {
          const workspaceId = await app.workspace(options);
          const dataset = await app.client.datasets.get(workspaceId, id!);
          await app.remember(workspaceId, options);
          app.out.result(dataset, () => showDataset(app.out, dataset));
        }),
      ),
    [
      ['dream datasets get ds_signups', 'Show columns and row count'],
      ['dream datasets get ds_signups --json', 'Include column profiles'],
    ],
  );

  examples(
    datasets
      .command('refresh')
      .description(
        'Run a dataset again and replace its rows\n\n' +
          'This runs the real source, so it can use paid compute. Sources that\n' +
          'call an API or MCP tool can also change the system they connect to.',
      )
      .summary('Run a dataset again and replace its rows')
      .argument('<dataset-id>', 'id from dream datasets list')
      .addOption(workspaceOption())
      .action(
        action<ScopeOptions>(io, async (app, options, [id]) => {
          const { out } = app;
          const workspaceId = await app.workspace(options);
          const progress = out.progress(
            `Refreshing ${clean(id)} in ${clean(workspaceId)}...`,
          );
          let dataset: Dataset;
          try {
            dataset = await app.client.datasets.refresh(workspaceId, id!);
          } finally {
            progress.stop();
          }
          await app.remember(workspaceId, options);
          out.result(dataset, () => {
            out.line(out.style('green', 'Refreshed.'));
            showDataset(out, dataset);
          });
        }),
      ),
    [
      ['dream datasets refresh ds_signups', 'Refresh one dataset'],
      ['dream datasets refresh ds_signups -w ws_demo', 'In another workspace'],
    ],
  );
}

interface ListCommand<Flags, Row> {
  plural: string;
  list(
    client: DreamClient,
    workspaceId: string,
    flags: Flags,
  ): AsyncIterable<Row>;
  columns: Column<Row>[];
  examples: [string, string][];
}

/** Adds a `list` command for something that belongs to a workspace. */
function addList<Flags, Row>(
  parent: Command,
  io: Io,
  spec: ListCommand<Flags, Row>,
): Command {
  return examples(
    parent
      .command('list')
      .description(`List ${spec.plural} in a workspace`)
      .addOption(workspaceOption())
      .addOption(limitOption())
      .action(
        action<ListFlags & Flags>(io, async (app, options) => {
          const workspaceId = await app.workspace(options);
          const rows = await collect(
            spec.list(app.client, workspaceId, options),
            options.limit,
          );
          await app.remember(workspaceId, options);
          app.out.result(rows, () =>
            app.out.table(
              rows,
              spec.columns,
              `No ${spec.plural} found in ${clean(workspaceId)}.`,
            ),
          );
        }),
      ),
    spec.examples,
  );
}

const expiry = ({ expiresAt }: Dataset) =>
  expiresAt === null ? 'never' : expiresAt;

function showDataset(out: Output, dataset: Dataset) {
  out.line(`${out.style('bold', clean(dataset.name))} (${clean(dataset.id)})`);
  out.line(`Rows       ${clean(dataset.rowCount)}`);
  out.line(`Expires    ${clean(expiry(dataset))}`);
  if (dataset.queryable === false) {
    out.line('Queryable  no, refresh its dashboard first');
  }
  out.line();
  out.table(
    dataset.columns ?? [],
    [
      { header: 'COLUMN', value: (column) => column.name },
      { header: 'TYPE', value: (column) => column.type },
    ],
    'No columns reported.',
  );
}
