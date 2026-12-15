// PostgREST caps every response (1000 rows on Supabase) and says nothing when it does, so a
// plain `select=*` on a growing table quietly loses rows. Page through until a short page.
// `query` is the part after `?` without limit/offset, and must order by a unique column
// (e.g. "select=*&order=id.asc") so pages never overlap or skip rows.
// Resolves to { rows } or { error: <HTTP status> }.
export const REST_PAGE = 1000;

export async function fetchAllRest(baseUrl, headers, table, query, fetchImpl = fetch) {
  const rows = [];
  for (let offset = 0; ; offset += REST_PAGE) {
    const r = await fetchImpl(`${baseUrl}/rest/v1/${table}?${query}&limit=${REST_PAGE}&offset=${offset}`, { headers });
    if (!r.ok) return { error: r.status };
    const page = await r.json();
    rows.push(...page);
    if (page.length < REST_PAGE) return { rows };
  }
}
