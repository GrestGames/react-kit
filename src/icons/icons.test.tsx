import {describe, expect, it, vi} from "vitest";
import {render} from "@testing-library/react";
import {CloseIcon, DisclosureIcon, FileTypeIcon, iconFromNode, iconMarkup, SpinnerIcon} from "./index";

const svg = (el: ReturnType<typeof render>) => el.container.querySelector("svg")!;

describe("icons", () => {
    it("are the text's size unless given one, and keep the caller's class", () => {
        expect(svg(render(<CloseIcon/>)).getAttribute("width")).toBe("1em");
        const sized = svg(render(<CloseIcon size={14} className="mine"/>));
        expect(sized.getAttribute("width")).toBe("14");
        expect(sized.classList).toContain("rkIcon");
        expect(sized.classList).toContain("mine");
        expect(svg(render(<SpinnerIcon/>)).classList).toContain("rkIconSpin");
    });

    it("turns a disclosure mark only when open", () => {
        expect(svg(render(<DisclosureIcon open={false}/>)).hasAttribute("data-open")).toBe(false);
        expect(svg(render(<DisclosureIcon open/>)).hasAttribute("data-open")).toBe(true);
    });

    it("draws an icon from lucide's shape data, which has no React keys", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const Box = iconFromNode("box", [["rect", {x: "3", y: "3", width: "18", height: "18"}], ["path", {d: "M3 12h18"}]]);
        expect(svg(render(<Box/>)).querySelector("rect")?.getAttribute("width")).toBe("18");
        expect(error).not.toHaveBeenCalled();
        error.mockRestore();
    });

    it("give their markup to a consumer that isn't React, standalone so it can be a data URL", () => {
        const markup = iconMarkup(CloseIcon);
        const parsed = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
        expect(parsed.namespaceURI).toBe("http://www.w3.org/2000/svg");
        expect(parsed.getAttribute("viewBox")).toBe("0 0 24 24");
        expect(parsed.querySelectorAll("path")).toHaveLength(2);
        expect(iconMarkup(CloseIcon, {strokeWidth: 3})).toContain('stroke-width="3"');
    });

    it("refuses to give markup from inside a render, where React won't render it, rather than give none", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        let thrown: unknown;
        function Probe() {
            try {
                iconMarkup(CloseIcon);
            } catch (e) {
                thrown = e;
            }
            return null;
        }
        render(<Probe/>);
        vi.restoreAllMocks();
        expect(thrown).toBeInstanceOf(Error);
    });

    it("colours a file by its extension, or its whole name without one", () => {
        const stroke = (name: string) => svg(render(<FileTypeIcon name={name}/>)).querySelectorAll("path")[1].getAttribute("stroke");
        expect(stroke("App.TSX")).toBe("#3178c6");
        expect(stroke("Dockerfile")).toBe("#384d54");
        expect(stroke(".env")).toBe("#ecd53f");
        expect(stroke("notes.unknown")).toBe("#9ca3af");
        expect(svg(render(<FileTypeIcon name="src" folder open/>)).querySelector("path")?.getAttribute("fill")).toBe("#dcb67a");
    });
});
