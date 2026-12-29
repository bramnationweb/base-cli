import {
  collect,
  type DreamClient,
  DreamError,
  type HealthReport,
  type Monitoring,
  type ReportTarget,
  startReport,
  waitForReport,
} from '@bramnation/dream-client';
import type { Inputs } from './inputs.ts';

/** One measurement. Anything not measured is absent, never zero. */
export interface Snapshot {
  score?: number;
  at?: string;
  categories: Record<string, number>;
}

export interface Health {
  source: 'monitoring' | 'health-report';
  current: Snapshot;
  /** What to compare with. Only looked up when a rule needs it. */
  baseline?: Snapshot;
  issues: { severity: string; title: string }[];
  reportId?: string;
  /** Things the reader should know about where the numbers came from. */
  notes: string[];
}

type Options = Pick<
  Inputs,
  'target' | 'rules' | 'source' | 'baselineHours' | 'timeoutMs'
> & { intervalMs: number; log: (text: string) => void };

/** Reads monitoring, and falls back to a legacy health report if allowed. */
export async function readHealth(
  client: DreamClient,
  options: Options,
): Promise<Health> {
  if (options.source === 'health-report') return fromReport(client, options);

  const health = await fromMonitoring(client, options);
  if (health.current.score !== undefined || options.source === 'monitoring') {
    return health;
  }

  options.log('Monitoring has no score yet, so starting a health report.');
  try {
    const report = await fromReport(client, options);
    report.notes.unshift('Monitoring had no score, so this is a health report.');
    return report;
  } catch (error) {
    if (!(error instanceof DreamError)) throw error;
    health.notes.push(
      `Monitoring had no score, and a health report failed: ${error.message}`,
    );
    return health;
  }
}

async function fromMonitoring(
  { monitoring }: DreamClient,
  { target, rules, baselineHours }: Options,
): Promise<Health> {
  const { workspaceId, connectionId } = target;
  const now = await monitoring.get(workspaceId, connectionId);
  const health: Health = {
    source: 'monitoring',
    current: monitoringSnapshot(now),
    issues: (now.findings ?? []).map((finding) => ({
      severity: finding.severity ?? 'unknown',
      title: finding.title ?? finding.key ?? 'Untitled finding',
    })),
    notes: [
      'This is the latest stored check. It does not cover changes made since then.',
    ],
  };

  if (rules.regression && health.current.score !== undefined) {
    const asOf = new Date(Date.now() - baselineHours * 3_600_000).toISOString();
    const before = monitoringSnapshot(
      await monitoring.get(workspaceId, connectionId, { asOf }),
    );
    // The same check again means there is no earlier one to compare with.
    const same = before.at !== undefined && before.at === health.current.at;
    if (before.score !== undefined && !same) health.baseline = before;
  }
  return health;
}

async function fromReport(
  client: DreamClient,
  options: Options,
): Promise<Health> {
  const { target, rules, log } = options;
  const notes: string[] = [];

  let { report, existing } = await startReport(client, target);
  if (existing) {
    // It began before this job, so it may have missed the change being tested.
    log(`Report ${report.id} was already running. Waiting to start a new one.`);
    await waitForReport(client, target, report, options);
    ({ report, existing } = await startReport(client, target));
    if (existing) {
      notes.push(
        'Another report kept running, so this one may have started before the job.',
      );
    }
  }
  log(`Waiting for report ${report.id}.`);
  const done = await waitForReport(client, target, report, options);

  const health: Health = {
    source: 'health-report',
    current: reportSnapshot(done),
    issues: (done.recommendations ?? []).map((item) => ({
      severity: item.priority ?? 'unknown',
      title: item.title ?? 'Untitled recommendation',
    })),
    reportId: done.id,
    notes: [
      ...notes,
      'Health reports are a legacy Dreambase feature and may stop working.',
    ],
  };
  if (rules.regression && health.current.score !== undefined) {
    const previous = await previousReport(client, target, done.id);
    if (previous) health.baseline = previous;
  }
  return health;
}

/** The newest completed report, other than this one, that measured something. */
async function previousReport(
  { healthReports }: DreamClient,
  { workspaceId, connectionId }: ReportTarget,
  currentId: string,
): Promise<Snapshot | undefined> {
  // The API calls this list "recent" without promising an order.
  const reports = await collect(
    healthReports.list(workspaceId, connectionId),
    100,
  );
  return reports
    .filter(({ id, status }) => id !== currentId && status === 'completed')
    .map(reportSnapshot)
    .filter(({ score }) => score !== undefined)
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))[0];
}

function monitoringSnapshot(monitoring: Monitoring): Snapshot {
  const { score, checkedAt, categoryScores } = monitoring;
  return {
    ...(typeof score === 'number' && { score }),
    ...(checkedAt && { at: checkedAt }),
    categories: measured(categoryScores),
  };
}

function reportSnapshot({ grade, createdAt, scores }: HealthReport): Snapshot {
  return {
    // Dreambase documents a report grade of 0 as "nothing was measured".
    ...(typeof grade === 'number' && grade > 0 && { score: grade }),
    ...(createdAt && { at: createdAt }),
    categories: measured(scores),
  };
}

const measured = (scores: object = {}): Record<string, number> =>
  Object.fromEntries(
    Object.entries(scores).filter(([, score]) => typeof score === 'number'),
  );
