import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Loading } from "./Loading";

describe("Loading", () => {
  it("is a status named by its label when it has one", () => {
    render(<Loading label="Loading repositories…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading repositories…");
  });

  it("names itself when it has no label", () => {
    render(<Loading />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  });
});
