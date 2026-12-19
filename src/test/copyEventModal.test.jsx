import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// A recording Supabase stub: reads answer from `db`, inserts are kept in `inserts` and echo
// the rows back (with ids). `failRegs` makes registrations inserts fail once.
const db = {};
const inserts = [];
let failRegs = 0;
vi.mock("@/lib/supabase", () => {
  const from = (table) => {
    const q = { table, op: "select", rows: null, single: false };
    const result = () => {
      if (q.op === "insert") {
        if (table === "registrations" && failRegs > 0) { failRegs--; return { data: null, error: { message: "rede" } }; }
        inserts.push({ table, rows: q.rows });
        const data = q.rows.map((r, i) => ({ id: `${table}-${inserts.length}-${i}`, ...r }));
        return { data: q.single ? data[0] : data, error: null };
      }
      return { data: db[table] ? db[table](q) : [], error: null };
    };
    const chain = {
      select: () => chain, eq: (k, v) => { q[k] = v; return chain; }, order: () => chain, range: () => chain,
      insert: (rows) => { q.op = "insert"; q.rows = Array.isArray(rows) ? rows : [rows]; return chain; },
      single: () => { q.single = true; return chain; },
      then: (ok, bad) => Promise.resolve(result()).then(ok, bad),
    };
    return chain;
  };
  return { sb: { from } };
});

import CopyEventModal from "@/views/admin/CopyEventModal";

const fees = { "0-3": 0, Criança: 0, Intermediário: 0, Adolescente: 25, Jovem: 25, Adulto: 25 };
const source = {
  id: "EVT003", name: "Seminário Dezembro", prefix: "PA202612", date: "2026-12-12", time: "09:00",
  location: "Philadelphia, PA", capacity: 200, payment_deadline_days: 10, registration_deadline: "2026-11-29",
  registration_paused: true, fees,
};
const members = [
  { id: "M1", name: "Ana Lima", category: "Adulto", church: "Newark, NJ", role: "" },
  { id: "M2", name: "Caio Souza", category: "Adulto", church: "Newark, NJ", role: "" },
];

beforeEach(() => {
  inserts.length = 0;
  failRegs = 0;
  db.rosters = (q) => (q.event_id === "EVT003" ? [{ id: "ro1", event_id: "EVT003", team: "Cozinha", member_ids: ["M1"], leader_id: "M1", description: "Almoço" }] : []);
  db.registrations = (q) => (q.event_id === "EVT003" ? [
    { id: "r1", event_id: "EVT003", reg_number: "PA202612-1101-001-1", member_id: "M1", member_name: "Ana Lima", category: "Adulto", paid: true },
    { id: "r2", event_id: "EVT003", reg_number: "PA202612-1101-002-1", member_id: "M2", member_name: "Caio Souza", category: "Adulto", exempt: true },
    { id: "r3", event_id: "EVT003", reg_number: "PA202612-1101-003-1", member_id: "M3", member_name: "Saiu", category: "Adulto", cancelled: true },
  ] : inserts.filter((x) => x.table === "registrations").flatMap((x) => x.rows));
  db.church_groups = () => [];
  db.church_group_members = () => [];
  db.churches = () => [];
});

const open = (extra = {}) => {
  const props = {
    source, events: [source], members, families: [], user: { name: "Admin" },
    onClose: vi.fn(), onCreated: vi.fn(), onRegsSaved: vi.fn(), notify: vi.fn(), logAudit: vi.fn(), ...extra,
  };
  render(<CopyEventModal {...props} />);
  return props;
};
const fillForm = () => {
  fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: "Seminário Janeiro" } });
  fireEvent.change(screen.getByLabelText(/Prefixo/i), { target: { value: "pa-202701" } });
  fireEvent.change(screen.getByLabelText(/^Data/), { target: { value: "2027-01-23" } });
  fireEvent.change(screen.getByLabelText(/Capacidade/i), { target: { value: "400" } });
};

describe("CopyEventModal", () => {
  it("fills the settings from the source and moves the deadline with the new date", async () => {
    open();
    expect(await screen.findByText(/Cozinha/)).toBeTruthy();
    expect(screen.getByLabelText(/Prazo de pagamento/).value).toBe("10");
    fillForm();
    expect(screen.getByLabelText(/Prazo de inscrição/).value).toBe("2027-01-10");
    expect(screen.getByLabelText(/Prefixo/i).value).toBe("PA202701");
    expect(screen.getByRole("checkbox", { name: /Cozinha/ }).checked).toBe(true);
    expect(screen.getByLabelText(/Trazer todos os inscritos/).checked).toBe(false);
  });

  it("refuses a prefix another event already uses", async () => {
    open();
    await screen.findByText(/Cozinha/);
    fillForm();
    fireEvent.change(screen.getByLabelText(/Prefixo/i), { target: { value: "PA202612" } });
    expect(screen.getByRole("alert").textContent).toMatch(/já é usado por Seminário Dezembro/);
    expect(screen.getByRole("button", { name: "Criar evento" }).disabled).toBe(true);
  });

  it("creates the event open, with its teams, and no registrations by default", async () => {
    const props = open();
    await screen.findByText(/Cozinha/);
    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Criar evento" }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    const ev = inserts.find((x) => x.table === "events").rows[0];
    expect(ev).toMatchObject({ id: "EVT004", name: "Seminário Janeiro", prefix: "PA202701", capacity: 400, location: "", registration_deadline: "2027-01-10", registration_paused: false, registrations_locked: false });
    expect(inserts.find((x) => x.table === "rosters").rows).toEqual([
      { event_id: "EVT004", team: "Cozinha", member_ids: ["M1"], leader_id: "M1", description: "Almoço", assignments: {} },
    ]);
    expect(inserts.some((x) => x.table === "registrations")).toBe(false);
    expect(props.onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "EVT004" }), [expect.objectContaining({ team: "Cozinha" })]);
  });

  it("with the option on, shows the count first and copies the active registrants", async () => {
    const props = open();
    await screen.findByText(/Cozinha/);
    fillForm();
    fireEvent.click(screen.getByLabelText(/Trazer todos os inscritos/));
    expect(screen.getByText(/2 inscrições/).textContent).toMatch(/cabem todas em 400/);
    fireEvent.click(screen.getByRole("button", { name: "Criar evento" }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    const rows = inserts.find((x) => x.table === "registrations").rows;
    expect(rows.map((r) => [r.reg_number.replace(/-\d{4}-/, "-MMDD-"), r.member_name, r.paid, r.exempt, r.deadline_extended_to])).toEqual([
      ["PA202701-MMDD-001-1", "Ana Lima", false, false, "2027-01-10"],
      ["PA202701-MMDD-002-1", "Caio Souza", false, true, "2027-01-10"],
    ]);
    expect(props.onRegsSaved).toHaveBeenCalled();
    expect(props.notify).toHaveBeenCalledWith("Evento criado: 1 equipes, 2 inscrições.");
  });

  it("when the registrations fail, keeps the event and retries only what is missing", async () => {
    failRegs = 1;
    const props = open();
    await screen.findByText(/Cozinha/);
    fillForm();
    fireEvent.click(screen.getByLabelText(/Trazer todos os inscritos/));
    fireEvent.click(screen.getByRole("button", { name: "Criar evento" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/só 0 inscrições foram salvas: rede/);
    expect(inserts.filter((x) => x.table === "events")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    expect(inserts.filter((x) => x.table === "events")).toHaveLength(1);
    expect(inserts.filter((x) => x.table === "registrations").flatMap((x) => x.rows)).toHaveLength(2);
  });
});
