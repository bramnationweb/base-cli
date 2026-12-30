/** Draws a terminal session as an SVG that plays once and stays on its end. */

export interface Scene {
  command: string;
  /** May contain the ANSI colors the CLI uses. */
  output: string;
}

const COLUMNS = 90;
const FONT_SIZE = 14;
const CELL = 8.4;
const LINE = 20;
const PADDING = 20;

const TYPING = 0.04;
const BEFORE_OUTPUT = 0.4;
const AFTER_OUTPUT = 1.8;

const CLASSES: Record<string, string> = {
  1: 'bold',
  2: 'dim',
  31: 'red',
  32: 'green',
  33: 'yellow',
};

const COLORED = /\u001B\[(\d+)m([^\u001B]*)\u001B\[0m/g;

export function renderTerminal(scenes: Scene[]): string {
  const rows: string[] = [];
  let time = 0.6;
  let row = 0;

  const draw = (body: string, attributes = '') => {
    const y = PADDING + FONT_SIZE + row++ * LINE;
    rows.push(`<text x="${PADDING}" y="${y}"${attributes}>${body}</text>`);
  };

  for (const { command, output } of scenes) {
    const prompt = `<tspan class="green"${at(time)}>$ </tspan>`;
    const typed = [...command].map((character) => {
      time += TYPING;
      return `<tspan${at(time)}>${escape(character)}</tspan>`;
    });
    draw(prompt + typed.join(''));

    time += BEFORE_OUTPUT;
    for (const line of splitLines(output)) {
      draw(parseLine(line), at(time));
    }
    time += AFTER_OUTPUT;
    row++;
  }

  const width = Math.ceil(COLUMNS * CELL + PADDING * 2);
  const height = (row - 1) * LINE + PADDING * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
<style>
text { font: ${FONT_SIZE}px ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace; fill: #e6edf3; white-space: pre; }
.bold { font-weight: bold; }
.dim { fill: #9198a1; }
.red { fill: #ff7b72; }
.green { fill: #3fb950; }
.yellow { fill: #d29922; }
@media (prefers-reduced-motion: no-preference) {
  [style] { animation: show 1ms both; }
  @keyframes show { from { visibility: hidden; } }
}
</style>
<rect width="100%" height="100%" rx="8" fill="#0d1117"/>
${rows.join('\n')}
</svg>
`;
}

const at = (seconds: number) => ` style="animation-delay:${seconds.toFixed(2)}s"`;

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Turns one line's ANSI colors into tspans. */
function parseLine(line: string): string {
  const width = line.replace(/\u001B\[\d+m/g, '').length;
  if (width > COLUMNS) throw new Error(`Too wide for the recording: ${line}`);
  return escape(line).replace(
    COLORED,
    (_, code: string, text: string) =>
      `<tspan class="${CLASSES[code]}">${text}</tspan>`,
  );
}

/** Closes and reopens colors at line breaks, so each line stands alone. */
function splitLines(output: string): string[] {
  return output
    .trimEnd()
    .replace(COLORED, (colored, code: string) =>
      colored.replaceAll('\n', `\u001B[0m\n\u001B[${code}m`),
    )
    .split('\n');
}
