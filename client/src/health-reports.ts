import { setTimeout as sleep } from 'node:timers/promises';
import type { DreamClient, HealthReport } from './client.ts';
import { DreamApiError, DreamError } from './errors.ts';

export interface ReportTarget {
  workspaceId: string;
  connectionId: string;
}

/**
 * Starts a health report. If one is already running, returns that one with
 * `existing: true`, because the API allows only one at a time.
 *
 * @deprecated Health reports are replaced by monitoring.
 */
export async function startReport(
  { healthReports }: DreamClient,
  { workspaceId, connectionId }: ReportTarget,
): Promise<{ report: HealthReport; existing: boolean }> {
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

/** The report was still generating when time ran out. It keeps running. */
export class DreamReportTimeoutError extends DreamError {
  override name = 'DreamReportTimeoutError';
}

/** The report ended in a status other than `completed`. */
export class DreamReportFailedError extends DreamError {
  override name = 'DreamReportFailedError';
}

export interface WaitOptions {
  timeoutMs: number;
  intervalMs: number;
  onPoll?: (elapsedMs: number) => void;
}

/** @deprecated Health reports are replaced by monitoring. */
export async function waitForReport(
  { healthReports }: DreamClient,
  { workspaceId, connectionId }: ReportTarget,
  started: HealthReport,
  { timeoutMs, intervalMs, onPoll }: WaitOptions,
): Promise<HealthReport> {
  const { id } = started;
  const begun = Date.now();
  let report = started;
  while (report.status === 'generating') {
    if (Date.now() - begun + intervalMs > timeoutMs) {
      throw new DreamReportTimeoutError(
        `Report ${id} was not ready after ${timeoutMs / 1000}s.`,
      );
    }
    await sleep(intervalMs);
    report = await healthReports.get(workspaceId, connectionId, id);
    onPoll?.(Date.now() - begun);
  }
  if (report.status !== 'completed') {
    throw new DreamReportFailedError(
      `Report ${id} ended as "${report.status}", not completed.`,
    );
  }
  return report;
}
