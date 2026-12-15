// The Supabase API returns at most 1000 rows per request, and says nothing when it cuts a
// list short. Read a table page by page instead. `buildQuery` must return a fresh query each
// call, with a stable order that ends in a unique column (e.g. .order("id")), or pages can
// overlap or skip rows. Resolves to { data, error } and never throws; on any failed page it
// returns the error and no partial data.
export const PAGE_SIZE = 1000;

export async function fetchAllRows(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) return { data: [], error };
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
