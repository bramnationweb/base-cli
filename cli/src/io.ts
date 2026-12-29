/** Everything the CLI touches outside itself, so tests can replace it. */
export interface Io {
  env: Record<string, string | undefined>;
  stdout: Stream;
  stderr: Stream;
  openBrowser(url: string): void;
}

export interface Stream {
  write(text: string): unknown;
  isTTY?: boolean;
}
