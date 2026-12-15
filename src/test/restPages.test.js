import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchAllRest } from "../../api/_lib/restPages.js";

// Serves `rows` the way PostgREST does: at most 1000 per request, sliced by limit/offset.
function pagedFetch(tables) {
  const urls = [];
  const impl = vi.fn(async (url) => {
    urls.push(url);
    const u = new URL(url);
    const table = u.pathname.split("/").pop();
    const limit = Math.min(Number(u.searchParams.get("limit") || 1000), 1000);
    const offset = Number(u.searchParams.get("offset") || 0);
    const rows = tables[table] || [];
    return { ok: true, status: 200, json: async () => rows.slice(offset, offset + limit) };
  });
  return { impl, urls };
}

const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: "r" + i }));

describe("fetchAllRest", () => {
  it("reads every page past the 1000-row cap", async () => {
    const { impl, urls } = pagedFetch({ registrations: rows(2001) });
    const res = await fetchAllRest("https://x.test", {}, "registrations", "select=*&order=id.asc", impl);
    expect(res.rows).toHaveLength(2001);
    expect(urls).toHaveLength(3);
    expect(urls[1]).toContain("order=id.asc&limit=1000&offset=1000");
  });

  it("returns the HTTP status when a page fails", async () => {
    const impl = vi.fn(async () => ({ ok: false, status: 503 }));
    expect(await fetchAllRest("https://x.test", {}, "registrations", "select=*", impl)).toEqual({ error: 503 });
  });
});

describe("auto-cancel-overdue reads every registration", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("sees an overdue registration that sits past row 1000 (dry run)", async () => {
    vi.stubEnv("CRON_SECRET", "s");
    vi.stubEnv("SUPABASE_URL", "https://x.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "k");
    vi.stubEnv("RESEND_API_KEY", "");
    const event = { id: "e1", name: "Evento", date: "2099-01-01", payment_deadline_days: 7 };
    // 1500 rows: everything paid except the very last one, registered long ago and unpaid.
    const regs = Array.from({ length: 1500 }, (_, i) => ({
      id: "r" + String(i).padStart(4, "0"), reg_number: "N" + i, event_id: "e1", member_name: "P" + i,
      fee: 25, paid: i !== 1499, exempt: false, cancelled: false, waitlisted: false,
      registered_at: "2020-01-01", created_at: "2020-01-01T00:00:00Z", timeline: [],
    }));
    const { impl } = pagedFetch({ events: [event], registrations: regs });
    vi.stubGlobal("fetch", impl);

    const { default: handler } = await import("../../api/auto-cancel-overdue.js");
    let body;
    const res = { status: () => ({ json: (b) => { body = b; } }) };
    await handler({ headers: { authorization: "Bearer s" }, query: { dryRun: "true" } }, res);

    expect(body.dryRun).toBe(true);
    expect(body.details.map((d) => d.regNumber)).toContain("N1499");
    // Dry run: only GETs, nothing written.
    impl.mock.calls.forEach(([, opts]) => expect(opts?.method || "GET").toBe("GET"));
  });
});
