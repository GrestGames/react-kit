import {afterEach, expect, it} from "vitest";
import {fireEvent, render} from "@testing-library/react";
import {TopMenu} from "./TopMenu";

const desktopWidth = window.innerWidth;
afterEach(() => { window.innerWidth = desktopWidth; });

it("opens the mobile menu at the inclusive 768px CSS breakpoint", () => {
    window.innerWidth = 768;
    const {container} = render(<TopMenu items={[{title: "Games", onClick: () => {}}]}/>);
    fireEvent.click(container.querySelector(".menuToggle") as HTMLElement);
    expect(container.querySelector(".topMenuItems")).toHaveClass("topMenuOpen");
});
