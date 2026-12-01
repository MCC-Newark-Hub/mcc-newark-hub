import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({
  fetchSelfInfo: vi.fn(),
  searchSelfMembers: vi.fn(),
  pickSelfMember: vi.fn(),
  submitSelfGuests: vi.fn(),
  listSelfGuests: vi.fn(),
  reportSelfPresence: vi.fn(),
}));
vi.mock("@/lib/trumpetsApi", () => api);

import TrumpetsSelfAddView from "@/views/TrumpetsSelfAddView";

// Node 26 + jsdom has no usable localStorage: a small in-memory one.
const store = new Map();
vi.stubGlobal("localStorage", { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() });

const INFO = { open: true, year: 2026, churches: ["Kearny, NJ - EUA", "Newark, NJ - EUA"], reasons: "Pela salvação", reasonsEn: "" };
const PICK = { member: { id: "M1", name: "Ana Souza" }, ga: { id: "GA1", name: "GA Central" }, leader: "Carlos Lima" };
const renderPage = () => render(<MemoryRouter><TrumpetsSelfAddView lang="pt" setLang={() => {}} /></MemoryRouter>);

async function pickAna() {
  renderPage();
  fireEvent.change(await screen.findByLabelText("Sua igreja"), { target: { value: "Newark, NJ - EUA" } });
  fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "ana" } });
  fireEvent.click(await screen.findByRole("button", { name: "Ana Souza" }));
  await screen.findByText("GA Central");
}

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  api.fetchSelfInfo.mockResolvedValue(INFO);
  api.searchSelfMembers.mockResolvedValue([{ id: "M1", name: "Ana Souza" }]);
  api.pickSelfMember.mockResolvedValue(PICK);
  api.submitSelfGuests.mockResolvedValue({ added: 2, skipped: 0 });
  api.listSelfGuests.mockResolvedValue([]);
  api.reportSelfPresence.mockResolvedValue();
});

describe("Trombetas members' page", () => {
  it("says so when the page is closed, and asks for nothing", async () => {
    api.fetchSelfInfo.mockResolvedValue({ ...INFO, open: false, churches: [] });
    renderPage();
    expect(await screen.findByText(/fechada no momento/)).toBeTruthy();
    expect(screen.queryByLabelText("Sua igreja")).toBeNull();
  });

  it("finds the member by name and shows their GA and its leader; the motivos are a link to their own page", async () => {
    await pickAna();
    expect(screen.queryByText("Pela salvação")).toBeNull();
    expect(screen.getByRole("link", { name: /Ver os motivos/ }).getAttribute("href")).toBe("/trombetas/motivos");
    expect(api.searchSelfMembers).toHaveBeenCalledWith("Newark, NJ - EUA", "ana");
    expect(api.pickSelfMember).toHaveBeenCalledWith("M1");
    expect(screen.getByText("Ana Souza")).toBeTruthy();
    expect(screen.getByText("Carlos Lima")).toBeTruthy();
  });

  it("sends the guests typed (empty lines left out) and confirms they went to the leader", async () => {
    await pickAna();
    fireEvent.change(screen.getByLabelText("Nome do convidado 1"), { target: { value: "Maria Lima" } });
    fireEvent.change(screen.getByLabelText("Telefone do convidado 1"), { target: { value: "(973) 555-0199" } });
    fireEvent.click(screen.getByRole("button", { name: /Mais um convidado/ }));
    fireEvent.click(screen.getByRole("button", { name: /Mais um convidado/ }));
    fireEvent.change(screen.getByLabelText("Nome do convidado 2"), { target: { value: "João" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convidados" }));
    await waitFor(() => expect(api.submitSelfGuests).toHaveBeenCalledWith("M1", [
      { name: "Maria Lima", phone: "(973) 555-0199", email: "" },
      { name: "João", phone: "", email: "" },
    ]));
    expect(await screen.findByText(/2 convidados enviados/)).toBeTruthy();
    expect(screen.getByText(/Carlos Lima confirma/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Enviar mais convidados" }));
    expect(screen.getByLabelText("Nome do convidado 1").value).toBe("");
  });

  it("shows which line the server refused, and keeps what was typed", async () => {
    api.submitSelfGuests.mockRejectedValue(Object.assign(new Error("invalid_phone"), { row: 0 }));
    await pickAna();
    fireEvent.change(screen.getByLabelText("Nome do convidado 1"), { target: { value: "Maria" } });
    fireEvent.change(screen.getByLabelText("Telefone do convidado 1"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convidados" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Convidado 1: Telefone inválido/);
    expect(screen.getByLabelText("Nome do convidado 1").value).toBe("Maria");
  });

  it("a member with no GA is told to talk to the secretaria", async () => {
    api.pickSelfMember.mockRejectedValue(new Error("no_ga"));
    renderPage();
    fireEvent.change(await screen.findByLabelText("Sua igreja"), { target: { value: "Newark, NJ - EUA" } });
    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "ana" } });
    fireEvent.click(await screen.findByRole("button", { name: "Ana Souza" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/não está ligado a um GA/);
    expect(screen.queryByLabelText("Nome do convidado 1")).toBeNull();
  });

  it("lists the member's own guests to report who came: in person or online, waiting for the leader; can undo", async () => {
    api.listSelfGuests.mockResolvedValue([
      { id: "a", name: "Rita", status: "confirmed", reported: null, pending: false },
      { id: "b", name: "Bia", status: "invited", reported: "online", pending: false },
      { id: "c", name: "Caio", status: "zoom", reported: null, pending: false },
      { id: "d", name: "Duda", status: "invited", reported: null, pending: true },
    ]);
    await pickAna();
    const box = await screen.findByRole("region", { name: "Quem participou?" });
    expect(api.listSelfGuests).toHaveBeenCalledWith("M1");
    expect(within(box).getByText("Online · Zoom")).toBeTruthy();
    expect(within(box).getByText(/Informado: Online/)).toBeTruthy();
    expect(within(box).getByText(/aguardando o líder confirmar o convite/)).toBeTruthy();
    fireEvent.click(within(box).getByRole("button", { name: "Rita: Presencial" }));
    await waitFor(() => expect(api.reportSelfPresence).toHaveBeenCalledWith("M1", "a", "in_person"));
    expect(within(box).getAllByText(/Informado: Presencial/).length).toBe(1);
    fireEvent.click(within(box).getByRole("button", { name: "Desfazer Bia" }));
    await waitFor(() => expect(api.reportSelfPresence).toHaveBeenCalledWith("M1", "b", null));
    expect(within(box).getByRole("button", { name: "Bia: Online" })).toBeTruthy();
    expect(within(box).queryByRole("button", { name: /Caio:|Duda:/ })).toBeNull();
  });

  it("after sending new guests the list of who came is loaded again", async () => {
    await pickAna();
    fireEvent.change(screen.getByLabelText("Nome do convidado 1"), { target: { value: "Nova" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convidados" }));
    await screen.findByText(/2 convidados enviados/);
    expect(api.listSelfGuests).toHaveBeenCalledTimes(2);
  });

  it("asks for at least one name before sending", async () => {
    await pickAna();
    fireEvent.click(screen.getByRole("button", { name: "Enviar convidados" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/pelo menos um convidado/);
    expect(api.submitSelfGuests).not.toHaveBeenCalled();
  });
});
