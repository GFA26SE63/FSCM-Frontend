export async function exportPages<T>(load: (page: number, pageSize: number) => Promise<{ items: T[]; totalCount: number; page?: number }>): Promise<T[]> {
  const rows: T[] = [];
  const size = 50;
  for (let page = 1; ; page++) {
    const result = await load(page, size);
    if ((result.page !== undefined && result.page !== page) || (!result.items.length && rows.length < result.totalCount)) {
      throw new Error('Không tải đủ dữ liệu để xuất Excel. Vui lòng thử lại.');
    }
    rows.push(...result.items);
    if (rows.length >= result.totalCount) return rows;
  }
}

export async function exportCursorPages<T>(load: (cursor: string | null) => Promise<{
  rows: T[];
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
}>): Promise<T[]> {
  const rows: T[] = [];
  const cursors = new Set<string>();
  let cursor: string | null = null;
  for (;;) {
    const page = await load(cursor);
    rows.push(...page.rows);
    if (!page.pageInfo.hasNextPage) return rows;
    const next = page.pageInfo.endCursor;
    if (!next || cursors.has(next)) throw new Error('Không tải đủ danh sách để xuất Excel.');
    cursors.add(next);
    cursor = next;
  }
}
