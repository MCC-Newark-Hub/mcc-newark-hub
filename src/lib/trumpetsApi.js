// Trombetas e Festas from the browser: everything goes through /api/trumpet-guests (the tables are
// server-only, migration 054). `npm run dev` has no serverless functions, so there a 404 falls back to
// an in-memory store; production builds drop that branch.
import { authHeaders } from "@/lib/session";

async function call(body) {
  const res = await fetch("/api/trumpet-guests", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(body),
  });
  if (import.meta.env.DEV && res.status === 404) {
    const { devTrumpets } = await import("@/dev/trumpetsDevStore");
    return devTrumpets(body);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || `http_${res.status}`);
    if (Number.isInteger(data.row)) e.row = data.row; // which line of a batch was refused
    throw e;
  }
  return data;
}

export const listGuests = async (year) => (await call({ action: "list", year })).guests || [];
export const createGuest = async (year, input) => (await call({ action: "create", year, ...input })).guest;
export const importGuests = async (year, guests) => {
  const r = await call({ action: "import", year, guests });
  return { guests: r.guests || [], skipped: r.skipped || 0 };
};
export const updateGuest = async (id, input) => (await call({ action: "update", id, ...input })).guest;
export const setStatus = async (id, status) => (await call({ action: "status", id, status })).guest;
export const deleteGuest = async (id) => { await call({ action: "delete", id }); };
// A guest sent from the members' page waits as pending: the GA leader confirms (→ the guest) or discards it.
export const reviewGuest = async (id, accept) => (await call({ action: "review", id, accept })).guest || null;
// A presence the member reported on the members' page: the leader confirms (→ the guest) or ignores it.
export const reviewPresence = async (id, accept) => (await call({ action: "presence", id, accept })).guest;
export const listGoals = async (year) => (await call({ action: "goals", year })).goals || [];
export const saveGoal = async (year, church, goal) => { await call({ action: "setGoal", year, church, goal }); };
// church: "" = every church in the caller's scope (the Secretaria with one church gets that one)
export const fetchStats = async (year, church = "") => (await call({ action: "stats", year, church })).stats;
export const fetchSummary = async (year) => (await call({ action: "summary", year })).summary;
export const getEdition = async (year) => (await call({ action: "edition", year })).edition || { reasons: "", reasonsEn: "", selfOpen: false };
export const saveEdition = async (year, { reasons, reasonsEn }) => { await call({ action: "setEdition", year, reasons: reasons || "", reasonsEn: reasonsEn || "" }); };

// Shareable link to a GA's list (migration 057).
export const getShareLink = async (year, gaId) => (await call({ action: "shareGet", year, gaId })).link || null;
export const createShareLink = async (year, gaId) => (await call({ action: "shareCreate", year, gaId })).link;
export const revokeShareLink = async (year, gaId) => { await call({ action: "shareRevoke", year, gaId }); };
// Public page: no sign-in. → { year, ga, church, guests: [{ name, invitedBy, attended }] }
export const fetchSharedList = async (token) => (await call({ action: "shared", token })).list;
export const shareUrl = (token) => `${window.location.origin}/trombetas/${token}`;

// Members' page (/trombetas/convidar, migration 059): no sign-in, only while pastor / admin have it open.
export const setSelfOpen = async (year, open) => { await call({ action: "setSelfOpen", year, open }); };
export const fetchSelfInfo = async () => (await call({ action: "selfInfo" })).info;
export const searchSelfMembers = async (church, q) => (await call({ action: "selfSearch", church, q })).members || [];
export const pickSelfMember = async (memberId) => (await call({ action: "selfPick", memberId })).pick;
export const submitSelfGuests = async (memberId, guests) => {
  const r = await call({ action: "selfSubmit", memberId, guests });
  return { added: r.added || 0, skipped: r.skipped || 0 };
};
export const listSelfGuests = async (memberId) => (await call({ action: "selfGuests", memberId })).guests || [];
// presence: "in_person" | "online" | null (undo). Waits for the GA leader.
export const reportSelfPresence = async (memberId, id, presence) => { await call({ action: "selfReport", memberId, id, presence }); };
// The year's motivos for their public page (/trombetas/motivos), no sign-in → { year, reasons, reasonsEn }
export const fetchPublicReasons = async () => (await call({ action: "reasons" })).reasons;
export const selfPageUrl = () => `${window.location.origin}/trombetas/convidar`;
