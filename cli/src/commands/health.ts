import type { Monitoring, MonitoringQuery } from '@bramnation/dream-client';
import { type Command, InvalidArgumentError, Option } from 'commander';
import type { ScopeOptions } from '../app.ts';
import type { Io } from '../io.ts';
import { clean, type Output, type Style } from '../output.ts';
import { addLegacyHealthCommands } from './health-legacy.ts';
import {
  action,
  connectionOption,
  examples,
  workspaceOption,
} from './shared.ts';

const CATEGORIES = [
  'security',
  'performance',
  'indexing',
  'errors',
  'capacity',
] as const;

interface StatusFlags extends ScopeOptions {
  history?: NonNullable<MonitoringQuery['range']>;
  asOf?: string;
}

export function addHealthCommands(program: Command, io: Io) {
  const health = program
    .command('health')
    .description("Check a Supabase project's health");
  examples(health, [
    ['dream health status', 'Score, categories and open findings'],
    ['dream health status --history 7D', 'How the score changed this week'],
  ]);

  examples(
    health
      .command('status')
      .description(
        "Show a project's latest health score and open findings\n\n" +
          'Reads the latest stored check and does not start a new one. Dreambase\n' +
          'updates health and performance hourly, and everything else daily.\n' +
          'Only workspace owners and admins can see this.',
      )
      .summary("Show a project's latest health score and open findings")
      .addOption(workspaceOption())
      .addOption(connectionOption())
      .addOption(
        new Option('--history <range>', 'also show earlier scores').choices([
          '7D',
          '30D',
          '90D',
        ]),
      )
      .option('--as-of <time>', 'show the project as it was at this time', time)
      .action(
        action<StatusFlags>(io, async (app, options) => {
          const workspaceId = await app.workspace(options);
          const connectionId = await app.connection(workspaceId, options);
          const { history, asOf } = options;
          const monitoring = await app.client.monitoring.get(
            workspaceId,
            connectionId,
            {
              ...(history && { view: 'detail', range: history }),
              ...(asOf && { asOf }),
            },
          );
          await app.remember(workspaceId, options);
          app.out.result(monitoring, () =>
            showStatus(app.out, connectionId, workspaceId, monitoring),
          );
        }),
      ),
    [
      ['dream health status', 'Use the last workspace and connection'],
      ['dream health status -w ws_demo -c conn_demo', 'Choose both'],
      ['dream health status --history 30D', 'Include the last 30 days'],
      ['dream health status --as-of 2026-12-01', 'Look back in time'],
      ['dream health status --json | jq .score', 'Just the score'],
    ],
  );

  addLegacyHealthCommands(health, io);
}

function time(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidArgumentError(
      'Use a date such as 2026-12-01 or 2026-12-01T09:00:00Z.',
    );
  }
  return parsed.toISOString();
}

function showStatus(
  out: Output,
  connectionId: string,
  workspaceId: string,
  { score, grade, checkedAt, categoryScores, ...rest }: Monitoring,
) {
  out.line(
    out.style('bold', `Health of ${clean(connectionId)}`) +
      ` in ${clean(workspaceId)}`,
  );
  // Missing is not zero: nothing was measured, so there is no score to show.
  if (typeof score !== 'number') {
    out.line('Score    not measured yet');
  } else {
    const label = `${score}/100${grade ? ` (${clean(grade)})` : ''}`;
    out.line(`Score    ${out.style(scoreStyle(score), label)}`);
  }
  out.line(`Checked  ${clean(checkedAt ?? 'never')}`);

  out.line();
  out.table(
    CATEGORIES.map((name) => ({ name, score: categoryScores?.[name] })),
    [
      { header: 'CATEGORY', value: (row) => row.name },
      {
        header: 'SCORE',
        value: (row) => row.score ?? 'not measured',
        align: 'right',
      },
    ],
    '',
  );

  out.line();
  out.table(
    rest.findings ?? [],
    [
      { header: 'SEVERITY', value: (finding) => finding.severity },
      { header: 'CATEGORY', value: (finding) => finding.category },
      { header: 'FINDING', value: (finding) => finding.title ?? finding.key },
    ],
    rest.findings ? 'No open findings.' : 'No findings were reported.',
  );

  if (rest.history) {
    out.line();
    out.table(
      rest.history,
      [
        { header: 'CHECKED', value: (check) => check.checkedAt },
        { header: 'SCORE', value: (check) => check.score, align: 'right' },
        { header: 'GRADE', value: (check) => check.grade },
      ],
      'No earlier checks in this range.',
    );
  }
}

function scoreStyle(score: number): Style {
  if (score >= 80) return 'green';
  return score >= 60 ? 'yellow' : 'red';
}
