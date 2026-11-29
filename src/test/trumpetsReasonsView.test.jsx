import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({ fetchPublicReasons: vi.fn() }));
vi.mock("@/lib/trumpetsApi", () => api);
const exp = vi.hoisted(() => ({ exportImage: vi.fn(async () => {}) }));
vi.mock("@/lib/exportElement", () => exp);

import TrumpetsReasonsView from "@/views/TrumpetsReasonsView";

const renderPage = (lang = "pt") => render(<MemoryRouter><TrumpetsReasonsView lang={lang} setLang={() => {}} /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchPublicReasons.mockResolvedValue({ year: 2026, reasons: "# Pela salvação\nFamílias", reasonsEn: "# For salvation\nFamilies" });
});

describe("Trombetas motivos page", () => {
  it("shows the year's motivos and downloads them as an image", async () => {
    renderPage();
    expect(await screen.findByText("Pela salvação")).toBeTruthy();
    expect(screen.getByText("Famílias")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Trombetas e Festas 2026");
    fireEvent.click(screen.getByRole("button", { name: /Baixar motivos/ }));
    await waitFor(() => expect(exp.exportImage).toHaveBeenCalledWith(expect.anything(), "trombetas-motivos-2026", expect.stringContaining("2026")));
    expect(screen.getByRole("link", { name: /Cadastrar convidados/ }).getAttribute("href")).toBe("/trombetas/convidar");
  });

  it("uses the English motivos in English, and says so when there are none", async () => {
    const { unmount } = renderPage("en");
    expect(await screen.findByText("For salvation")).toBeTruthy();
    unmount();
    api.fetchPublicReasons.mockResolvedValue({ year: 2026, reasons: "", reasonsEn: "" });
    renderPage();
    expect(await screen.findByText(/ainda não foram publicados/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Baixar motivos/ })).toBeNull();
  });
});
