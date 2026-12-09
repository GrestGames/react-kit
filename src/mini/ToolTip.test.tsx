import {describe, it, expect} from "vitest";
import {act, fireEvent, render, screen} from "@testing-library/react";
import {ToolTip} from "./ToolTip";

function hover(el: HTMLElement, scrollWidth: number, clientWidth: number) {
    Object.defineProperty(el, "scrollWidth", {configurable: true, value: scrollWidth});
    Object.defineProperty(el, "clientWidth", {configurable: true, value: clientWidth});
    fireEvent.mouseEnter(el);
}

describe("ToolTip overflowOnly", () => {
    it("opens when the trigger's content is cut off", async () => {
        render(<ToolTip message="full value" overflowOnly openDelayMs={0}><div data-testid="cell">full va…</div></ToolTip>);
        await act(async () => hover(screen.getByTestId("cell"), 200, 100));
        expect(screen.getByRole("tooltip")).toHaveTextContent("full value");
    });

    it("stays closed when the content fits", async () => {
        render(<ToolTip message="short" overflowOnly openDelayMs={0}><div data-testid="cell">short</div></ToolTip>);
        await act(async () => hover(screen.getByTestId("cell"), 100, 100));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });
});

describe("ToolTip disabled", () => {
    it("closes an open tooltip, and stays closed while disabled", async () => {
        const tip = (disabled: boolean) => <ToolTip message="the name" openDelayMs={0} disabled={disabled}><div data-testid="btn">x</div></ToolTip>;
        const view = render(tip(false));
        await act(async () => hover(screen.getByTestId("btn"), 10, 10));
        expect(screen.getByRole("tooltip")).toHaveTextContent("the name");

        view.rerender(tip(true));
        expect(screen.queryByRole("tooltip")).toBeNull();
        await act(async () => hover(screen.getByTestId("btn"), 10, 10));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });
});
