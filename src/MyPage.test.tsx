import {afterEach, describe, expect, it, vi} from "vitest";
import {render} from "@testing-library/react";
import {Panel} from "./mini/Panel";

function fakeScroll(start: number) {
    Object.defineProperty(window, "scrollY", {value: start, writable: true, configurable: true});
    return vi.spyOn(window, "scroll").mockImplementation(((opts: ScrollToOptions) => {
        Object.defineProperty(window, "scrollY", {value: opts.top, writable: true, configurable: true});
    }) as typeof window.scroll);
}

afterEach(() => vi.restoreAllMocks());

describe("Panel scroll lock", () => {
    it("restores the page position after re-renders and a stacked panel", () => {
        const scroll = fakeScroll(500);
        const first = render(<Panel title="A">a</Panel>);
        first.rerender(<Panel title="A">a again</Panel>);
        const second = render(<Panel title="B">b</Panel>);
        expect(document.body.style.overflow).toBe("hidden");

        second.unmount();
        expect(document.body.style.overflow).toBe("hidden");
        first.unmount();

        expect(document.body.style.overflow).toBe("");
        expect(window.scrollY).toBe(500);
        expect(scroll).toHaveBeenCalledTimes(2);
    });
});
