type TaskRecord = { id: string; version: number; updatedAt: string };

export async function requestPrivateTaskData<T>(request: () => Promise<T>, onAccessDenied: () => void | Promise<void>): Promise<T> {
  try { return await request(); }
  catch (error) {
    const status = (error as { status?: number } | null)?.status;
    if (status === 401 || status === 403 || status === 404) await onAccessDenied();
    throw error;
  }
}

export function mergeWorkflowTaskPages<T extends TaskRecord>(pages: ReadonlyArray<{ items: T[] }> | undefined): T[] {
  const records = new Map<string, T>();
  for (const page of pages ?? []) {
    for (const item of page.items) {
      const previous = records.get(item.id);
      if (!previous || item.version > previous.version ||
        (item.version === previous.version && Date.parse(item.updatedAt) >= Date.parse(previous.updatedAt))) {
        records.set(item.id, item);
      }
    }
  }
  return [...records.values()];
}
