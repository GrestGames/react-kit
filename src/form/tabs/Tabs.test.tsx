import {afterEach, describe, expect, it, vi} from "vitest";
import {act, render, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {Router, RouterOutlet, RouterProvider} from "../../router";
import {Tabs, type Props, type Tab} from "./Tabs";

let router: Router;
afterEach(() => router?.destroy());

const SLOT = {key: "p", index: 1};
const tab = () => router.segment(SLOT);

/** The tabs live in panel `p` (one id arg), so the selection is its second segment: `?p=x/<tab>`. */
function renderTabs(tabs: Tab[], layout: Props["layout"] = "side", url = "/?p=x", defaultTab = "general") {
    window.history.replaceState({}, "", url);
    router = new Router({panels: [{key: "p", args: ["id"], render: () => <Tabs defaultTab={defaultTab} layout={layout} tabs={tabs}/>}]});
    return render(<RouterProvider router={router}><RouterOutlet/></RouterProvider>);
}

const tabs: Tab[] = [
    {urlKey: "archive", title: "Archive", danger: true, body: () => "archive body"},
    {urlKey: "general", title: "General", group: "Basics", body: () => "general body"},
    {urlKey: "repos", title: "Repositories", group: "Basics", body: () => "repos body"},
    {urlKey: "clouds", title: "Clouds", group: "Infra", body: () => "clouds body"},
];

describe("Tabs side layout", () => {
    it("heads each group once and pins danger tabs to the bottom", () => {
        const {container} = renderTabs(tabs);
        const items = [...container.querySelectorAll(".tabsList > *")].map(e => e.textContent);
        expect(items).toEqual(["Basics", "General", "Repositories", "Infra", "Clouds", "", "Archive"]);
    });

    it("titles the body with the selected tab and switches on click", async () => {
        renderTabs(tabs);
        expect(screen.getByRole("heading")).toHaveTextContent("General");
        await userEvent.click(screen.getByRole("tab", {name: "Clouds"}));
        expect(screen.getByRole("heading")).toHaveTextContent("Clouds");
        expect(screen.getByRole("tabpanel")).toHaveTextContent("clouds body");
        expect(tab()).toBe("clouds");
    });

    it("puts the selected tab's actions on its title line", async () => {
        renderTabs([...tabs, {urlKey: "builds", title: "Builds", actions: () => <button>Open builds</button>, body: () => "builds body"}]);
        expect(screen.queryByRole("button", {name: "Open builds"})).toBeNull();
        await userEvent.click(screen.getByRole("tab", {name: "Builds"}));
        expect(screen.getByRole("heading").parentElement).toContainElement(screen.getByRole("button", {name: "Open builds"}));
    });

    it("moves with the arrow keys and wraps, keeping one tab in the tab order", async () => {
        renderTabs(tabs);
        const general = screen.getByRole("tab", {name: "General"});
        expect(general).toHaveAttribute("aria-selected", "true");
        expect(screen.getAllByRole("tab").filter(t => t.tabIndex === 0)).toEqual([general]);
        general.focus();
        await userEvent.keyboard("{ArrowDown}");
        expect(screen.getByRole("tab", {name: "Repositories"})).toHaveFocus();
        expect(tab()).toBe("repos");
        await userEvent.keyboard("{End}");
        expect(screen.getByRole("tab", {name: "Archive"})).toHaveFocus();
        await userEvent.keyboard("{ArrowDown}");
        expect(screen.getByRole("tab", {name: "General"})).toHaveFocus();
    });

    it("filters by title or group once there are more than 15 tabs", async () => {
        const many = Array.from({length: 16}, (_, i): Tab => ({urlKey: "t" + i, title: "Tab " + i, group: i < 8 ? "Alpha" : "Beta", body: () => "body " + i}));
        renderTabs(many);
        await userEvent.type(screen.getByRole("searchbox"), "beta");
        expect(screen.getAllByRole("tab")).toHaveLength(8);
        await userEvent.clear(screen.getByRole("searchbox"));
        await userEvent.type(screen.getByRole("searchbox"), "tab 12{Enter}");
        expect(screen.getAllByRole("tab").map(t => t.textContent)).toEqual(["Tab 12"]);
        expect(tab()).toBe("t12");
    });

    it("has no filter with 15 tabs or fewer", () => {
        renderTabs(tabs);
        expect(screen.queryByRole("searchbox")).toBeNull();
    });
});

describe("Tabs side layout on mobile", () => {
    const desktopWidth = window.innerWidth;
    afterEach(() => { window.innerWidth = desktopWidth; });

    it("lists the sections as plain buttons until one is picked, then shows it with a back button", async () => {
        window.innerWidth = 390;
        renderTabs(tabs);
        expect(screen.queryByRole("tab")).toBeNull();
        expect(screen.queryByRole("region")).toBeNull();
        await userEvent.click(screen.getByRole("button", {name: "General"}));
        expect(tab()).toBe("general");
        expect(screen.queryByRole("button", {name: "Repositories"})).toBeNull();
        expect(screen.getByRole("region", {name: "General"})).toHaveTextContent("general body");
        await userEvent.click(screen.getByRole("button", {name: "Back"}));
        await waitFor(() => expect(tab()).toBeFalsy());
        expect(screen.getByRole("button", {name: "General"})).toHaveFocus();
    });

    it("goes back through history, so browser back after Back doesn't reopen the section", async () => {
        window.innerWidth = 390;
        renderTabs(tabs);
        await userEvent.click(screen.getByRole("button", {name: "Clouds"}));
        const opened = window.history.length;
        await userEvent.click(screen.getByRole("button", {name: "Back"}));
        await waitFor(() => expect(tab()).toBeFalsy());
        expect(window.location.search).toBe("?p=x");
        expect(window.history.length).toBe(opened);
    });

    it("returns to the list when another section was pushed after the one opened from it", async () => {
        window.innerWidth = 390;
        renderTabs(tabs);
        await userEvent.click(screen.getByRole("button", {name: "General"}));
        act(() => router.setSegment(SLOT, "clouds"));
        await userEvent.click(screen.getByRole("button", {name: "Back"}));
        expect(tab()).toBeFalsy();
        expect(screen.getByRole("button", {name: "Clouds"})).toBeInTheDocument();
    });

    it("opens a deep-linked section, whose back button returns to the list", async () => {
        window.innerWidth = 390;
        renderTabs(tabs, "side", "/?p=x/clouds");
        expect(screen.getByRole("region", {name: "Clouds"})).toHaveTextContent("clouds body");
        await userEvent.click(screen.getByRole("button", {name: "Back"}));
        expect(tab()).toBeFalsy();
        expect(screen.getByRole("button", {name: "Clouds"})).toBeInTheDocument();
    });
});

describe("Tabs top layout", () => {
    it("is a horizontal tablist driven by left/right", async () => {
        renderTabs(tabs.filter(t => !t.danger), "top");
        screen.getByRole("tab", {name: "General"}).focus();
        await userEvent.keyboard("{ArrowRight}");
        expect(screen.getByRole("tab", {name: "Repositories"})).toHaveFocus();
        await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
        expect(screen.getByRole("tab", {name: "Clouds"})).toHaveFocus();
    });
});

describe("Tabs in the URL", () => {
    const outer: Tab[] = [
        {urlKey: "general", title: "General", body: () => "general body"},
        {urlKey: "access", title: "Access", body: () => <Tabs defaultTab="attached" tabs={[
            {urlKey: "attached", title: "Attached", body: () => "attached body"},
            {urlKey: "effective", title: "Effective", body: () => "effective body"},
        ]}/>},
    ];

    it("gives a nested Tabs the next segment, writing out the outer default it sits under", async () => {
        renderTabs(outer, "top", "/?p=x", "access");
        await userEvent.click(screen.getByRole("tab", {name: "Effective"}));
        expect(window.location.search).toBe("?p=x/access/effective");
        expect(screen.getByText("effective body")).toBeInTheDocument();
    });

    it("drops the nested selection when the outer tab changes", async () => {
        renderTabs(outer, "top", "/?p=x/access/effective");
        expect(screen.getByText("effective body")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("tab", {name: "General"}));
        expect(window.location.search).toBe("?p=x/general");
        await userEvent.click(screen.getByRole("tab", {name: "Access"}));
        expect(window.location.search).toBe("?p=x/access");
        expect(screen.getByText("attached body")).toBeInTheDocument();
    });

    it("keeps its selection in local state outside a panel", async () => {
        window.history.replaceState({}, "", "/");
        router = new Router({});
        render(<RouterProvider router={router}><Tabs defaultTab="general" layout="top" tabs={tabs.filter(t => !t.danger)}/></RouterProvider>);
        await userEvent.click(screen.getByRole("tab", {name: "Clouds"}));
        expect(screen.getByRole("tabpanel")).toHaveTextContent("clouds body");
        expect(window.location.search).toBe("");
    });

    const pair = (left: Props["urlKey"], right: Props["urlKey"]): Tab[] => [{urlKey: "both", title: "Both", body: () => <>
        <Tabs urlKey={left} defaultTab="a" layout="top" tabs={[{urlKey: "a", title: "A", body: () => "a body"}, {urlKey: "b", title: "B", body: () => "b body"}]}/>
        <Tabs urlKey={right} defaultTab="c" layout="top" tabs={[{urlKey: "c", title: "C", body: () => "c body"}, {urlKey: "d", title: "D", body: () => "d body"}]}/>
    </>}];

    it("reports two Tabs side by side that would share a segment", () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        renderTabs(pair(undefined, undefined), "top", "/?p=x", "both");
        expect(error).toHaveBeenCalledWith(expect.stringContaining('"p/2"'));
        error.mockRestore();
    });

    it("keeps a keyed Tabs in its own param, beside an unkeyed one, until the panel closes", async () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        renderTabs(pair(undefined, "side"), "top", "/?p=x", "both");
        await userEvent.click(screen.getByRole("tab", {name: "B"}));
        await userEvent.click(screen.getByRole("tab", {name: "D"}));
        expect(window.location.search).toBe("?p=x/both/b&p.side=d");
        expect(screen.getByText("d body")).toBeInTheDocument();
        expect(error).not.toHaveBeenCalled();
        act(() => router.close("p"));
        expect(window.location.search).toBe("");
        error.mockRestore();
    });

    it("deep-links a keyed Tabs outside a panel", async () => {
        window.history.replaceState({}, "", "/?view=clouds");
        router = new Router({});
        render(<RouterProvider router={router}><Tabs urlKey="view" defaultTab="general" layout="top" tabs={tabs.filter(t => !t.danger)}/></RouterProvider>);
        expect(screen.getByRole("tabpanel")).toHaveTextContent("clouds body");
        await userEvent.click(screen.getByRole("tab", {name: "Repositories"}));
        expect(window.location.search).toBe("?view=repos");
    });
});
