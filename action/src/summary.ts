import type { Verdict } from './evaluate.ts';
import type { Health } from './health.ts';

const MAX_ISSUES = 10;
const HEADINGS = {
  passed: '✅ Dreambase health: passed',
  failed: '❌ Dreambase health: failed',
  inconclusive: '⚠️ Dreambase health: not enough data',
} as const;
const SEVERITY_ORDER = ['critical', 'high', 'warning', 'medium', 'low', 'note'];

/** The Markdown shown on the workflow run's page. */
export function renderSummary(
  { result, reasons }: Verdict,
  { current, baseline, issues, notes }: Health,
): string {
  const names = new Set([
    ...Object.keys(current.categories),
    ...Object.keys(baseline?.categories ?? {}),
  ]);
  const row = (label: string, now?: number, before?: number) => [
    label,
    ...(baseline ? [show(before)] : []),
    show(now),
    ...(baseline ? [change(now, before)] : []),
  ];

  const parts = [
    `## ${HEADINGS[result]}`,
    reasons.map(escape).join(' '),
    table(baseline ? ['', 'Before', 'Now', 'Change'] : ['', 'Now'], [
      row('**Overall**', current.score, baseline?.score),
      ...[...names].map((name) =>
        row(escape(name), current.categories[name], baseline?.categories[name]),
      ),
    ]),
  ];

  if (issues.length > 0) {
    const rank = ({ severity }: { severity: string }) => {
      const index = SEVERITY_ORDER.indexOf(severity.toLowerCase());
      return index === -1 ? SEVERITY_ORDER.length : index;
    };
    const top = issues
      .toSorted((a, b) => rank(a) - rank(b))
      .slice(0, MAX_ISSUES);
    parts.push(
      '### Top issues',
      table(
        ['Severity', 'Issue'],
        top.map(({ severity, title }) => [escape(severity), escape(title)]),
      ),
    );
    if (issues.length > top.length) {
      parts.push(`And ${issues.length - top.length} more in Dreambase.`);
    }
  }

  const checked = [
    current.at && `Checked ${escape(current.at)}.`,
    baseline?.at && `Compared with ${escape(baseline.at)}.`,
  ].filter(Boolean);
  parts.push([...checked, ...notes.map(escape)].join(' '));
  return parts.filter(Boolean).join('\n\n');
}

const show = (score?: number) => (score === undefined ? 'not measured' : `${score}`);

function change(now?: number, before?: number): string {
  if (now === undefined || before === undefined) return '';
  const difference = Math.round((now - before) * 10) / 10;
  return difference > 0 ? `+${difference}` : `${difference}`;
}

function table(header: string[], rows: string[][]): string {
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map(() => '---')), ...rows.map(line)].join('\n');
}

/** API values are shown as plain text: no links, images, HTML or new cells. */
export function escape(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\`*_[\]|~#@]/g, (character) => `&#${character.charCodeAt(0)};`);
}
