import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ReopenControl from "@/components/ReopenControl";

describe("ReopenControl", () => {
  it("shows nothing while registrations are not closed", () => {
    const { container } = render(<ReopenControl event={{ id: "E" }} onReopen={() => {}} lang="pt" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers paused, paused with waitlist and open, and passes the choice", async () => {
    const onReopen = vi.fn().mockResolvedValue();
    render(<ReopenControl event={{ id: "E", registrations_locked: true }} onReopen={onReopen} lang="pt" />);
    fireEvent.click(screen.getByRole("button", { name: /Reabrir Inscrições/ }));
    expect(screen.getByText(/voltam para a lista principal como pendentes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pausadas com lista de espera/ }));
    expect(onReopen).toHaveBeenCalledWith("waitlist");
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir Inscrições/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Abertas$/ }));
    expect(onReopen).toHaveBeenLastCalledWith("open");
    fireEvent.click(await screen.findByRole("button", { name: /Reabrir Inscrições/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Pausadas$/ }));
    expect(onReopen).toHaveBeenLastCalledWith("full");
  });
});
