import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/contactApi", () => ({ staffGetContacts: () => Promise.resolve({}) }));
import ReportsTab from "@/views/admin/ReportsTab";

const event = { id: "E", name: "Seminário", fees: { Adulto: 25 } };
const regs = [
  { id: 1, memberName: "Maria Exemplo", church: "Newark, NJ", category: "Adulto", fee: 25, paid: true },
  { id: 2, memberName: "João Exemplo", church: "New York, NY", category: "Adulto", fee: 25 },
];

describe("ReportsTab", () => {
  it("renders the summary with its tab strip", () => {
    render(<ReportsTab regs={regs} event={event} wlRegs={[]} exRegs={[]} lang="pt" members={[]} gas={[]} />);
    expect(screen.getByRole("button", { name: "Por Igreja" })).toBeTruthy();
    expect(document.querySelector(".tab-bar .tab.active")).toBeTruthy();
  });
});
