import { DreamResponseError, type OperationId } from './errors.ts';

export interface Page<T> {
  data: T[];
  nextCursor?: string;
}

/**
 * Yields every item, fetching pages as needed. Only a missing `nextCursor` ends
 * the list: a short or even empty page doesn't, because the API also limits
 * pages by size.
 */
export async function* paginate<T>(
  operation: OperationId,
  fetchPage: (cursor: string | undefined) => Promise<Page<T>>,
): AsyncGenerator<T, void, undefined> {
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await fetchPage(cursor);
    if (!Array.isArray(page.data)) {
      throw new DreamResponseError(operation, 'expected a list in "data"');
    }
    yield* page.data;

    cursor = page.nextCursor || undefined;
    if (cursor !== undefined) {
      if (seen.has(cursor)) {
        throw new DreamResponseError(operation, 'the same page came back twice');
      }
      seen.add(cursor);
    }
  } while (cursor !== undefined);
}

/** Collects a list into an array, stopping early once it has `max` items. */
export async function collect<T>(
  items: AsyncIterable<T>,
  max = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const result: T[] = [];
  if (max <= 0) return result;
  for await (const item of items) {
    result.push(item);
    if (result.length >= max) break;
  }
  return result;
}
