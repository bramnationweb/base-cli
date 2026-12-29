import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { usageError } from './errors.ts';
import type { Io } from './io.ts';

export function configDir({ env }: Io): string {
  if (env.DREAM_CONFIG_DIR) return env.DREAM_CONFIG_DIR;
  if (process.platform === 'win32' && env.APPDATA) {
    return join(env.APPDATA, 'dream');
  }
  return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'dream');
}

/** Reads a JSON object. A missing file is an empty one. */
export async function readJson<T>(path: string): Promise<Record<string, T>> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw usageError(
      `Could not read ${path}.`,
      'Check that you own the file and can read it.',
    );
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, T>;
    }
  } catch {
    // Reported below.
  }
  throw usageError(`${path} is not valid.`, 'Fix the file, or delete it to start fresh.');
}

/**
 * Writes a file only its owner can read. It goes to a temporary file first, so
 * an interrupted write never leaves half a file.
 */
export async function writeJson(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600,
    });
    await rename(temporary, path);
  } catch {
    await rm(temporary, { force: true });
    throw usageError(
      `Could not write ${path}.`,
      'Check the folder permissions, or set DREAM_CONFIG_DIR to another folder.',
    );
  }
}
