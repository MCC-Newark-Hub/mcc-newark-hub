// Visitas from the browser: everything goes through /api/visits (the table is server-only, migration 062).
// `npm run dev` has no serverless functions; there the tab shows a notice instead (dev_no_api) — no in-memory store,
// and never point a local preview at production writes.
import { authHeaders } from "@/lib/session";

async function call(body) {
  const res = await fetch("/api/visits", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
  });
  if (import.meta.env.DEV && res.status === 404) throw new Error("dev_no_api");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `http_${res.status}`);
  return data;
}

export const listVisits = async (opts = {}) => (await call({ action: "list", ...opts })).visits || [];
export const visitHistory = async (who) => (await call({ action: "history", ...who })).visits || [];
export const createVisit = (input) => call({ action: "create", ...input });
export const updateVisit = async (id, input) => (await call({ action: "update", id, ...input })).visit;
export const scheduleVisit = async (id, date) => (await call({ action: "schedule", id, date })).visit;
export const completeVisit = (id, input) => call({ action: "complete", id, ...input });
export const cancelVisit = async (id) => (await call({ action: "cancel", id })).visit;
export const staleVisits = async (months) => (await call({ action: "stale", months })).lastVisits || [];
export const visitReport = async (from, to) => (await call({ action: "report", from, to })).report;
