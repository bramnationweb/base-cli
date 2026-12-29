/**
 * Commands for Supabase Health Reports, which Dreambase says it has replaced.
 *
 * Kept apart so they can be deleted in one step: remove this file, its call in
 * health.ts, and its tests. See docs/open-questions.md, question 1.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import {
  collect,
  DreamApiError,
  type HealthReport,
} from '@bramnation/dream-client';
import type { Command } from 'commander';
import type { App, ScopeOptions } from '../app.ts';
import { CliError, EXIT } from '../errors.ts';
import type { Io } from '../io.ts';
import { clean, type Output } from '../output.ts';
import {
  action,
  connectionOption,
  examples,
  limitOption,
  type ListFlags,
  seconds,
  workspaceOption,
} from './shared.ts';

const NOTICE =
  'Health reports are a legacy feature that Dreambase says it has replaced.\n' +
  'This may stop working. For current health, use: dream health status';

interface Target {
  workspaceId: string;
  connectionId: string;
}

interface RunFlags extends ScopeOptions {
  wait?: boolean;
  timeout: number;
  interval: number;
}

export function addLegacyHealthCommands(health: Command, io: Io) {
  examples(
    legacy(health, 'run', 'Start a health report')
      .option('--wait', 'wait for the report and show it')
      .option('--timeout <seconds>', 'how long --wait waits', seconds, 300)
      .option('--interval <seconds>', 'how often --wait checks', seconds, 3)
      .action(
        action<RunFlags>(io, async (app, options) => {
          app.out.note(NOTICE);
          const target = await resolve(app, options);
          const { report, existing } = await start(app, target);
          await app.remember(target.workspaceId, options);
          if (existing) {
            app.out.note(`A report was already running, so this follows ${clean(report.id)}.`);
          }
          const final = options.wait
            ? await waitFor(app, target, report, options)
            : report;
          app.out.result(final, () => showReport(app.out, final));
        }),
      ),
    [
      ['dream health run --wait', 'Start a report and show the result'],
      ['dream health run --wait --timeout 600', 'Wait up to ten minutes'],
      ['dream health run', 'Start it and return its id'],
    ],
  );

  examples(
    legacy(health, 'list', 'List recent health reports')
      .addOption(limitOption())
      .action(
        action<ListFlags>(io, async (app, options) => {
          app.out.note(NOTICE);
          const { workspaceId, connectionId } = await resolve(app, options);
          const reports = await collect(
            app.client.healthReports.list(workspaceId, connectionId),
            options.limit,
          );
          await app.remember(workspaceId, options);
          app.out.result(reports, () =>
            app.out.table(
              reports,
              [
                { header: 'ID', value: (row) => row.id },
                { header: 'STATUS', value: (row) => row.status },
                { header: 'GRADE', value: gradeOf, align: 'right' },
                { header: 'CREATED', value: (row) => row.createdAt },
              ],
              'No health reports yet.',
            ),
          );
        }),
      ),
    [
      ['dream health list', 'List recent reports'],
      ['dream health list --limit 5', 'Only the first five'],
    ],
  );

  examples(
    legacy(health, 'get', 'Show one health report')
      .argument('<report-id>', 'id from dream health list')
      .action(
        action<ScopeOptions>(io, async (app, options, [id]) => {
          app.out.note(NOTICE);
          const { workspaceId, connectionId } = await resolve(app, options);
          const report = await app.client.healthReports.get(
            workspaceId,
            connectionId,
            id!,
          );
          await app.remember(workspaceId, options);
          app.out.result(report, () => showReport(app.out, report));
        }),
      ),
    [
      ['dream health get hr_demo', 'Show a report'],
      ['dream health get hr_demo --json', 'Everything the API returned'],
    ],
  );
}

function legacy(health: Command, name: string, summary: string): Command {
  return health
    .command(name)
    .summary(`${summary} (legacy)`)
    .description(`${summary}\n\n${NOTICE}`)
    .addOption(workspaceOption())
    .addOption(connectionOption());
}

async function resolve(app: App, options: ScopeOptions): Promise<Target> {
  const workspaceId = await app.workspace(options);
  return {
    workspaceId,
    connectionId: await app.connection(workspaceId, options),
  };
}

/** Starts a report, or finds the one that is already running. */
async function start({ client }: App, { workspaceId, connectionId }: Target) {
  const { healthReports } = client;
  try {
    const report = await healthReports.create(workspaceId, connectionId);
    return { report, existing: false };
  } catch (error) {
    if (!(error instanceof DreamApiError) || error.status !== 409) throw error;
    for await (const report of healthReports.list(workspaceId, connectionId)) {
      if (report.status === 'generating') return { report, existing: true };
    }
    throw error;
  }
}

async function waitFor(
  { client, out }: App,
  { workspaceId, connectionId }: Target,
  started: HealthReport,
  { timeout, interval }: RunFlags,
): Promise<HealthReport> {
  const { id } = started;
  const begun = Date.now();
  const elapsed = () => (Date.now() - begun) / 1000;
  const waiting = () =>
    `Waiting for ${clean(id)}, usually a minute or two (${Math.round(elapsed())}s)`;

  const progress = out.progress(waiting());
  try {
    let report = started;
    while (report.status === 'generating') {
      if (elapsed() + interval > timeout) {
        throw new CliError({
          message: `Report ${id} was not ready after ${timeout}s.`,
          why: 'It is still running, so nothing is lost.',
          next: `Check on it with: dream health get ${id}`,
          exitCode: EXIT.api,
        });
      }
      await sleep(interval * 1000);
      report = await client.healthReports.get(workspaceId, connectionId, id);
      progress.update(waiting());
    }
    if (report.status !== 'completed') {
      throw new CliError({
        message: `Report ${id} ended as "${report.status}", not completed.`,
        next: 'Run dream health run --wait to try again, or use dream health status.',
        exitCode: EXIT.api,
      });
    }
    return report;
  } finally {
    progress.stop();
  }
}

/** Dreambase uses a grade of 0 for "nothing was measured". */
const gradeOf = ({ grade }: HealthReport) =>
  grade === 0 ? 'not measured' : grade;

function showReport(out: Output, report: HealthReport) {
  out.line(`${out.style('bold', 'Report')}  ${clean(report.id)}`);
  out.line(`Status  ${clean(report.status)}`);
  if (report.status !== 'completed') {
    out.note(`See the result later with: dream health get ${clean(report.id)}`);
    return;
  }
  out.line(`Grade   ${clean(gradeOf(report))}`);

  out.line();
  out.table(
    Object.entries(report.scores ?? {}),
    [
      { header: 'AREA', value: ([area]) => area },
      { header: 'SCORE', value: ([, score]) => score, align: 'right' },
    ],
    'No area was measured.',
  );
  if (report.recommendations?.length) {
    out.line();
    out.table(
      report.recommendations,
      [
        { header: 'PRIORITY', value: (row) => row.priority },
        { header: 'RECOMMENDATION', value: (row) => row.title },
      ],
      '',
    );
  }
}
