import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "./Cards";

describe("Card", () => {
  it("is a link opening a new tab when it has an href", () => {
    render(<Card href="https://example.com/settings">Settings</Card>);
    const link = screen.getByRole("link", { name: "Settings" });
    expect(link).toHaveAttribute("href", "https://example.com/settings");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveClass("rkCard-clickable");
  });

  it("is a plain card, not a link, when disabled", () => {
    render(<Card href="https://example.com/settings" disabled>Settings</Card>);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
