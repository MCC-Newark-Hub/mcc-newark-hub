import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppDataContext } from "@/context/AppDataContext";

const api = vi.hoisted(() => ({
  fetchSummary: vi.fn(),
  getEdition: vi.fn(),
  saveEdition: vi.fn(async () => {}),
  listGuests: vi.fn(),
  createGuest: vi.fn(),
  importGuests: vi.fn(),
  updateGuest: vi.fn(),
  setStatus: vi.fn(),
  deleteGuest: vi.fn(),
  reviewGuest: vi.fn(),
  reviewPresence: vi.fn(),
  setSelfOpen: vi.fn(async () => {}),
  selfPageUrl: () => "https://hub.test/trombetas/convidar",
  listGoals: vi.fn(async () => []),
  saveGoal: vi.fn(async () => {}),
  getShareLink: vi.fn(async () => null),
  createShareLink: vi.fn(async () => ({ token: "AbCdEfGhIjKlMnOpQrStUvWx", createdAt: "t" })),
  revokeShareLink: vi.fn(async () => {}),
  shareUrl: (token) => `https://hub.test/trombetas/${token}`,
}))
vi.mock("@/lib/trumpetsApi", () => api);
vi.mock("@/lib/exportElement", () => ({ exportImage: vi.fn(async () => {}) }));
const csv = vi.hoisted(() => ({ downloadCsvFile: vi.fn() }));
vi.mock("@/lib/csv", async (orig) => ({ ...(await orig()), downloadCsvFile: csv.downloadCsvFile }));

import TrumpetsTab from "@/sections/assistance/TrumpetsTab";

const gas = [
  { id: "GA1", name: "GA Central", church: "Newark, NJ - EUA" },
  { id: "GA2", name: "GA Norte", church: "Newark, NJ - EUA" },
];
const members = [{ id: "M1", name: "Ana", church: "Newark, NJ - EUA" }];
const SUMMARY = {
  invited: 3, attended: 1, pct: 33, goal: 10,
  churches: [{
    church: "Newark, NJ - EUA", invited: 3, attended: 1, pct: 33, goal: null,
    gas: [
      { gaId: "GA1", name: "GA Central", invited: 2, attended: 1, pct: 50, members: [{ memberId: "M1", name: "Ana", invited: 2, attended: 1, pct: 50 }] },
      { gaId: "GA2", name: "GA Norte", invited: 1, attended: 0, pct: 0, members: [] },
    ],
  }],
};
const rita = { id: "g1", year: 2026, church: "Newark, NJ - EUA", gaId: "GA1", name: "Rita", phone: "9735550101", email: "", invitedByMemberId: "M1", attendedAt: null, notes: "" };

const renderAs = (user) => render(
  <MemoryRouter>
    <AppDataContext.Provider value={{ user, gas, members, notify: vi.fn() }}><TrumpetsTab lang="pt" /></AppDataContext.Provider>
  </MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchSummary.mockResolvedValue(SUMMARY);
  api.getEdition.mockResolvedValue({ reasons: "# Pela salvação\nFamílias", reasonsEn: "" });
  api.listGuests.mockResolvedValue([rita]);
  api.listGoals.mockResolvedValue([]);
});

describe("Trombetas e Festas tab", () => {
  it("the Secretaria opens the dashboard and downloads the report of their scope; GA leaders get neither", async () => {
    const { unmount } = renderAs({ name: "Sec", sysRoles: ["clerk"], church: "Newark" });
    await screen.findByTestId("tf-children");
    expect(screen.getByRole("link", { name: /Abrir painel/ }).getAttribute("href")).toMatch(/^\/assistance\/trombetas\/painel\/\d{4}$/);
    fireEvent.click(screen.getByRole("button", { name: /Baixar relatório/ }));
    expect(csv.downloadCsvFile).toHaveBeenCalledTimes(1);
    const [file, text] = csv.downloadCsvFile.mock.calls[0];
    expect(file).toMatch(/^trombetas_relatorio_\d{4}\.csv$/);
    expect(text.split("\n")[0]).toMatch(/^"Nível","Igreja","GA","Membro","Convidados"/);
    expect(text).toMatch(/"Membro","Newark","GA Central","Ana"/);
    expect(screen.queryByLabelText("Meta geral")).toBeNull();
    unmount();
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    expect(screen.queryByRole("button", { name: /Baixar relatório/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Abrir painel/ })).toBeNull();
  });

  it("shows the motivos to everyone", async () => {
    renderAs({ name: "Sec", sysRoles: ["clerk"], church: "Newark" });
    expect(await screen.findByText("Pela salvação")).toBeTruthy();
    expect(screen.getByText("Famílias")).toBeTruthy();
  });

  it("clerk drills church → GA → member with numbers only, never the list", async () => {
    renderAs({ name: "Sec", sysRoles: ["clerk"], church: "Newark" });
    const children = await screen.findByTestId("tf-children");
    expect(screen.getByTestId("tf-level").textContent).toMatch(/Newark/);
    fireEvent.click(within(children).getByRole("button", { name: /GA Central/ }));
    expect(screen.getByTestId("tf-level").textContent).toMatch(/GA Central/);
    fireEvent.click(within(screen.getByTestId("tf-children")).getByRole("button", { name: /Ana/ }));
    expect(screen.getByTestId("tf-level").textContent).toMatch(/Ana/);
    expect(screen.getByTestId("tf-level-numbers").textContent).toMatch(/2/);
    fireEvent.click(screen.getByRole("button", { name: "Newark" }));
    expect(within(screen.getByTestId("tf-children")).getByRole("button", { name: /GA Norte/ })).toBeTruthy();
    expect(api.listGuests).not.toHaveBeenCalled();
    expect(screen.queryByText("Rita")).toBeNull();
  });

  it("pastor starts at all churches, edits the motivos and the goal, opens the panel, and never sees the list", async () => {
    renderAs({ name: "Pr", sysRoles: ["pastor"] });
    const children = await screen.findByTestId("tf-children");
    expect(within(children).getByRole("button", { name: /Newark/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Abrir painel/ }).getAttribute("href")).toMatch(/^\/assistance\/trombetas\/painel\/\d{4}$/);
    fireEvent.click(screen.getByRole("button", { name: /Editar motivos/ }));
    fireEvent.change(screen.getByLabelText("Motivos (PT)"), { target: { value: "Orar" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar motivos" }));
    await waitFor(() => expect(api.saveEdition).toHaveBeenCalledWith(expect.any(Number), { reasons: "Orar", reasonsEn: "" }));
    fireEvent.change(screen.getByLabelText("Meta geral"), { target: { value: "80" } });
    fireEvent.blur(screen.getByLabelText("Meta geral"));
    await waitFor(() => expect(api.saveGoal).toHaveBeenCalledWith(expect.any(Number), "", 80));
    expect(api.listGuests).not.toHaveBeenCalled();
  });

  it("pastor opens and closes the members' page for this year; the link shows while it is open; others don't see the switch", async () => {
    const y = new Date().getFullYear();
    renderAs({ name: "Pr", sysRoles: ["pastor"] });
    const sw = await screen.findByRole("checkbox", { name: /Página para os membros cadastrarem convidados/ });
    expect(sw.checked).toBe(false);
    expect(screen.queryByText("https://hub.test/trombetas/convidar")).toBeNull();
    fireEvent.click(sw);
    await waitFor(() => expect(api.setSelfOpen).toHaveBeenCalledWith(y, true));
    expect(screen.getByText("https://hub.test/trombetas/convidar")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /Página para os membros/ }));
    await waitFor(() => expect(api.setSelfOpen).toHaveBeenCalledWith(y, false));
    fireEvent.change(screen.getByRole("combobox", { name: /Ano/ }), { target: { value: String(y - 1) } });
    expect(screen.queryByRole("checkbox", { name: /Página para os membros/ })).toBeNull();
  });

  it("the switch starts on when the year's page is open, and GA leaders never see it", async () => {
    api.getEdition.mockResolvedValue({ reasons: "", reasonsEn: "", selfOpen: true });
    const { unmount } = renderAs({ name: "Pr", sysRoles: ["admin"] });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /Página para os membros/ }).checked).toBe(true));
    unmount();
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    expect(screen.queryByRole("checkbox", { name: /Página para os membros/ })).toBeNull();
  });

  it("GA leader lands on their GA, sees the list and can export the image for the group", async () => {
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    expect(await screen.findByText("Rita")).toBeTruthy();
    expect(screen.getByTestId("tf-level").textContent).toMatch(/GA Central/);
    expect(screen.getByRole("button", { name: /Imagem para o grupo/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Abrir painel/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar motivos/ })).toBeNull();
  });

  it("guests sent by members wait in 'A confirmar'; the leader confirms or discards; they stay out of the list and counts until then", async () => {
    const visita = { ...rita, id: "g9", name: "Visita", phone: "", pending: true };
    api.listGuests.mockResolvedValue([rita, visita, { ...rita, id: "g8", name: "Outra", pending: true }]);
    api.reviewGuest.mockImplementation(async (id, accept) => (accept ? { ...visita, pending: false } : null));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    const box = await screen.findByRole("region", { name: "A confirmar (2)" });
    expect(within(box).getByText("Visita")).toBeTruthy();
    expect(within(box).getAllByText(/convidado por Ana/).length).toBe(2);
    const listNames = () => [...document.querySelectorAll(".tf-row .tf-name")].map((b) => b.textContent);
    expect(listNames()).toEqual(["Rita"]);
    expect(document.querySelector(".tf-split").textContent).toMatch(/^1 convidados/);
    fireEvent.click(within(box).getByRole("button", { name: "Confirmar Visita" }));
    await waitFor(() => expect(api.reviewGuest).toHaveBeenCalledWith("g9", true));
    expect(listNames()).toEqual(["Rita", "Visita"]);
    expect(screen.getByRole("region", { name: "A confirmar (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar Outra" }));
    await waitFor(() => expect(api.reviewGuest).toHaveBeenCalledWith("g8", false));
    expect(screen.queryByRole("region", { name: /A confirmar/ })).toBeNull();
    window.confirm.mockRestore();
  });

  it("GA leader list opens A–Z and can group by who invited, most → fewest, fewest → most or A–Z", async () => {
    members.push({ id: "M2", name: "Bruno", church: "Newark, NJ - EUA" });
    api.listGuests.mockResolvedValue([
      rita,
      { ...rita, id: "g2", name: "Zuleica" },
      { ...rita, id: "g3", name: "Carla", invitedByMemberId: "M2" },
      { ...rita, id: "g4", name: "Bete", invitedByMemberId: null },
    ]);
    try {
      renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
      await screen.findByText("Rita");
      const names = () => [...document.querySelectorAll(".tf-row .tf-name")].map((b) => b.textContent);
      const groups = () => screen.queryAllByRole("heading", { level: 4 }).map((h) => h.textContent);
      const order = screen.getByRole("combobox", { name: "Ordenar" });
      expect(order.value).toBe("name");
      expect(names()).toEqual(["Bete", "Carla", "Rita", "Zuleica"]);
      expect(groups()).toEqual([]);
      fireEvent.change(order, { target: { value: "most" } });
      expect(groups()).toEqual(["Ana · 2", "Bruno · 1", "Sem convidante informado · 1"]);
      expect(names()).toEqual(["Rita", "Zuleica", "Carla", "Bete"]);
      fireEvent.change(order, { target: { value: "least" } });
      expect(groups()).toEqual(["Bruno · 1", "Ana · 2", "Sem convidante informado · 1"]);
      fireEvent.change(order, { target: { value: "inviterAz" } });
      expect(groups()).toEqual(["Ana · 2", "Bruno · 1", "Sem convidante informado · 1"]);
    } finally {
      members.pop();
    }
  });

  it("a GA leader with no GA gets the empty state and no API calls for lists", async () => {
    api.fetchSummary.mockResolvedValue({ invited: 0, attended: 0, pct: 0, goal: null, churches: [] });
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: [] });
    expect(await screen.findByText(/Nenhum GA está ligado/)).toBeTruthy();
    expect(api.listGuests).not.toHaveBeenCalled();
  });

  it("GA leader picks a guest's status optimistically: Online, then how they joined; the counts follow", async () => {
    api.setStatus.mockImplementation(async (id, status) => ({ ...rita, status, attendedAt: "t" }));
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    const pick = screen.getByLabelText("Situação de Rita");
    expect(pick.value).toBe("invited");
    expect([...pick.options].map((o) => o.textContent)).toEqual(["Convidado", "Confirmado", "Presencial", "Online"]);
    expect(screen.queryByLabelText("Como Rita participou")).toBeNull();
    expect(screen.getByText(/sem resposta/, { selector: ".tf-split span" }).textContent).toBe("1 sem resposta");
    fireEvent.change(pick, { target: { value: "online" } });
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("g1", "online"));
    const via = screen.getByLabelText("Como Rita participou");
    expect([...via.options].map((o) => o.textContent)).toEqual(["Não sei", "Zoom", "YouTube"]);
    expect(via.value).toBe("online");
    fireEvent.change(via, { target: { value: "zoom" } });
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("g1", "zoom"));
    expect(screen.getByLabelText("Situação de Rita").value).toBe("online");
    expect(screen.getByText(/online/, { selector: ".tf-split span" }).textContent).toBe("1 online (Zoom 1)");
  });

  it("a presence reported by the member waits in 'Presença informada'; the leader confirms or ignores it", async () => {
    api.listGuests.mockResolvedValue([{ ...rita, status: "confirmed", reported: "online" }, { ...rita, id: "g2", name: "Bia", reported: "in_person" }]);
    api.reviewPresence.mockImplementation(async (id, accept) => ({ ...rita, status: accept ? "online" : "confirmed", attendedAt: accept ? "t" : null, reported: null }));
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    const box = await screen.findByRole("region", { name: "Presença informada (2)" });
    expect(within(box).getByText(/informou: Online/)).toBeTruthy();
    expect(within(box).getByText(/informou: Presencial/)).toBeTruthy();
    fireEvent.click(within(box).getByRole("button", { name: "Confirmar presença de Rita" }));
    await waitFor(() => expect(api.reviewPresence).toHaveBeenCalledWith("g1", true));
    await waitFor(() => expect(screen.getByLabelText("Situação de Rita").value).toBe("online"));
    fireEvent.click(screen.getByRole("button", { name: "Ignorar presença de Bia" }));
    await waitFor(() => expect(api.reviewPresence).toHaveBeenCalledWith("g2", false));
    expect(screen.queryByRole("region", { name: /Presença informada/ })).toBeNull();
  });

  it("GA leader adds a guest: phone is optional but checked when typed, the modal keeps the values on error", async () => {
    api.createGuest.mockRejectedValueOnce(new Error("forbidden")).mockResolvedValueOnce({ ...rita, id: "g3", name: "Nova", phone: "" });
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    fireEvent.click(screen.getByRole("button", { name: /Convidado/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nova" } });
    fireEvent.change(screen.getByLabelText("Telefone (opcional)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Telefone inválido.")).toBeTruthy();
    expect(api.createGuest).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Telefone (opcional)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Você não tem acesso a este GA.")).toBeTruthy();
    expect(screen.getByLabelText("Nome").value).toBe("Nova");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Nova")).toBeTruthy();
    expect(api.createGuest).toHaveBeenLastCalledWith(expect.any(Number), expect.objectContaining({ gaId: "GA1", name: "Nova", phone: "" }));
  });

  it("GA leader edit is checked before it closes: an invalid phone keeps the modal and saves nothing", async () => {
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    fireEvent.click(await screen.findByRole("button", { name: "Rita" }));
    fireEvent.change(screen.getByLabelText("Telefone (opcional)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Telefone inválido.")).toBeTruthy();
    expect(api.updateGuest).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("E-mail (opcional)"), { target: { value: "nope" } });
    fireEvent.change(screen.getByLabelText("Telefone (opcional)"), { target: { value: "9735550199" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("E-mail inválido.")).toBeTruthy();
    expect(api.updateGuest).not.toHaveBeenCalled();
  });

  it("a late motivos answer for the previous year never replaces the current year's", async () => {
    let lateResolve;
    api.getEdition.mockImplementation((y) => (y === new Date().getFullYear()
      ? new Promise((r) => { lateResolve = () => r({ reasons: "# Ano atual atrasado", reasonsEn: "" }); })
      : Promise.resolve({ reasons: "# Ano anterior", reasonsEn: "" })));
    renderAs({ name: "Pr", sysRoles: ["pastor"] });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: String(new Date().getFullYear() - 1) } });
    expect(await screen.findByText("Ano anterior")).toBeTruthy();
    lateResolve();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Ano atual atrasado")).toBeNull();
    expect(screen.getByText("Ano anterior")).toBeTruthy();
  });

  it("GA leader imports a CSV: preview with valid / invalid / duplicate rows, then only the valid ones are sent", async () => {
    api.importGuests.mockImplementation(async (_y, list) => ({ guests: list.map((g, i) => ({ ...rita, id: `imp${i}`, name: g.name, phone: g.phone })), skipped: 0 }));
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    fireEvent.click(screen.getByRole("button", { name: /Importar CSV/ }));
    expect(screen.getByRole("button", { name: /Baixar modelo/ })).toBeTruthy();
    const csv = "Nome;Telefone;Convidado por\nRita;9735550101;\nNova;(973) 555-0120;Ana\nSem fone;;\nRuim;123;\n";
    const file = new File([csv], "convidados.csv", { type: "text/csv" });
    fireEvent.change(screen.getByTestId("tfi-file"), { target: { files: [file] } });
    const confirm = await screen.findByRole("button", { name: "Importar 2 convidados" });
    // starts on the rows with errors
    expect(screen.getByText("Telefone inválido: 123")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Todas · 4/ }));
    expect(screen.getByText("Já está na lista")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Duplicadas · 1/ })).toBeTruthy();
    expect(api.importGuests).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    expect(await screen.findByText("2 convidados adicionados.")).toBeTruthy();
    expect(screen.getByText("2 linhas não entraram (erro ou duplicadas).")).toBeTruthy();
    expect(api.importGuests).toHaveBeenCalledWith(expect.any(Number), [
      { gaId: "GA1", name: "Nova", phone: "(973) 555-0120", email: "", invitedByMemberId: "M1", notes: "" },
      { gaId: "GA1", name: "Sem fone", phone: "", email: "", invitedByMemberId: "", notes: "" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.getByText("Nova")).toBeTruthy();
  });

  it("an inviter not found in the Directory is matched once, by search, for every row with that name", async () => {
    api.importGuests.mockImplementation(async (_y, list) => ({ guests: list.map((g, i) => ({ ...rita, id: `imp${i}`, name: g.name, phone: g.phone })), skipped: 0 }));
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    fireEvent.click(screen.getByRole("button", { name: /Importar CSV/ }));
    const csv = "Nome,Convidado por\nBia,Aninha Souza\nCaio,aninha souza\nDuda,\n";
    fireEvent.change(screen.getByTestId("tfi-file"), { target: { files: [new File([csv], "c.csv")] } });
    expect(await screen.findByRole("button", { name: "Importar 1 convidados" })).toBeTruthy();
    expect(screen.getAllByText("Não encontrado: busque ou deixe em branco · vale para as 2 linhas com este nome")).toHaveLength(2);
    fireEvent.change(screen.getAllByLabelText("No arquivo: Aninha Souza")[0], { target: { value: "__search" } });
    fireEvent.change(screen.getByLabelText("Buscar no Diretório…"), { target: { value: "an" } });
    fireEvent.click(screen.getByRole("button", { name: "Ana" }));
    fireEvent.click(screen.getByRole("button", { name: /Todas · 3/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Importar 3 convidados" }));
    await screen.findByText("3 convidados adicionados.");
    expect(api.importGuests.mock.calls.at(-1)[1].map((g) => g.invitedByMemberId)).toEqual(["M1", "M1", ""]);
  });

  it("the GA leader creates a link for the group, then turns it off after confirming", async () => {
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    fireEvent.click(screen.getByRole("button", { name: /Link para o grupo/ }));
    expect(await screen.findByText(/Telefones, e-mails e notas não aparecem/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Criar link" }));
    const field = await screen.findByLabelText("Link da lista");
    expect(field.value).toBe("https://hub.test/trombetas/AbCdEfGhIjKlMnOpQrStUvWx");
    expect(api.createShareLink).toHaveBeenCalledWith(expect.any(Number), "GA1");
    expect(screen.getByRole("link", { name: /Enviar no WhatsApp/ }).getAttribute("href")).toContain(encodeURIComponent("https://hub.test/trombetas/AbCdEfGhIjKlMnOpQrStUvWx"));
    fireEvent.click(screen.getByRole("button", { name: /Desativar link/ }));
    expect(screen.getByText(/vai parar de funcionar para todos/)).toBeTruthy();
    expect(api.revokeShareLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Desativar link" }));
    expect(await screen.findByRole("button", { name: "Criar link" })).toBeTruthy();
    expect(api.revokeShareLink).toHaveBeenCalledWith(expect.any(Number), "GA1");
  });

  it("an import file without the name column says which column is missing", async () => {
    renderAs({ name: "GA", sysRoles: ["ga_leader"], gaIds: ["GA1"] });
    await screen.findByText("Rita");
    fireEvent.click(screen.getByRole("button", { name: /Importar CSV/ }));
    fireEvent.change(screen.getByTestId("tfi-file"), { target: { files: [new File(["Telefone\n9735550101"], "x.csv")] } });
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Faltam colunas obrigatórias: Nome. Use o modelo.");
  });
});

