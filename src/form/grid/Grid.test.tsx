import {describe, it, expect, vi, beforeEach, afterEach} from "vitest";
import {render, screen, act, waitFor, fireEvent} from "@testing-library/react";
import {Grid, sortRows, type GridOrderBy} from "./Grid";
import {Tracker} from "../../EntityTracker";

type Row = {id: string, name: string}

/** One grid over a mutable server-side table, so a tracker op can be checked against
 *  both what the grid renders and how many times it refetched. */
function setup(initial: Row[], defaultFilters?: Record<string, unknown>) {
    let table = [...initial];
    const tracker = new Tracker<string>();
    const load = vi.fn(async (input: any) => {
        if (input?.id !== undefined && input.id !== null) {
            return {rows: table.filter(r => r.id === String(input.id))};
        }
        return {rows: table};
    });
    const view = render(<Grid<Row, any>
        load={load}
        tracker={tracker}
        defaultFilters={defaultFilters}
        hideFooter
        fields={[{title: "Name", value: r => r.name}]}
    />);
    return {
        tracker, load, view,
        setTable: (rows: Row[]) => { table = rows },
        names: () => Array.from(view.container.querySelectorAll("table.grid td")).map(td => td.textContent),
    };
}

const rows: Row[] = [
    {id: "img-a", name: "Alpha"},
    {id: "img-b", name: "Beta"},
    {id: "img-c", name: "Gamma"},
];

const loaded = (g: ReturnType<typeof setup>) =>
    waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));

describe("Grid tracker ops", () => {
    it("delete removes only that row, without refetching", async () => {
        const g = setup(rows);
        await loaded(g);
        const callsBefore = g.load.mock.calls.length;

        await act(async () => { g.tracker.delete("img-b") });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Gamma"]));
        expect(g.load).toHaveBeenCalledTimes(callsBefore);
    });

    it("delete of an unknown id leaves the page alone", async () => {
        const g = setup(rows);
        await loaded(g);

        await act(async () => { g.tracker.delete("img-zz") });

        await loaded(g);
    });

    it("update refetches just that row", async () => {
        const g = setup(rows);
        await loaded(g);
        g.setTable([rows[0], {id: "img-b", name: "Beta renamed"}, rows[2]]);

        await act(async () => { g.tracker.update("img-b") });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta renamed", "Gamma"]));
        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({id: "img-b", limit: [0, 1]}));
    });

    it("two updates answered before a re-render both stay", async () => {
        const g = setup(rows);
        await loaded(g);
        g.setTable([{id: "img-a", name: "Alpha renamed"}, {id: "img-b", name: "Beta renamed"}, rows[2]]);

        await act(async () => {
            g.tracker.update("img-a");
            g.tracker.update("img-b");
        });

        await waitFor(() => expect(g.names()).toEqual(["Alpha renamed", "Beta renamed", "Gamma"]));
    });

    it("update keeps the grid's active filters", async () => {
        const g = setup(rows, {scope: "cloud-1"});
        await loaded(g);

        await act(async () => { g.tracker.update("img-b") });

        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({id: "img-b", scope: "cloud-1"}));
    });

    it("refresh reloads the whole list", async () => {
        const g = setup(rows);
        await loaded(g);
        g.setTable([rows[0], rows[2]]);

        await act(async () => { g.tracker.refresh() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Gamma"]));
    });

    it("create reloads the whole list", async () => {
        const g = setup(rows);
        await loaded(g);
        g.setTable([...rows, {id: "img-d", name: "Delta"}]);

        await act(async () => { g.tracker.create("img-d") });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma", "Delta"]));
    });

    // The row is gone server-side before the tracker fires, but a read already in flight was
    // issued before that and answers with the stale page — so the op must force a re-read
    // rather than be dropped for finding no rows to patch.
    it("re-reads when an op lands with a load in flight", async () => {
        let table = [...rows];
        let park = false;
        let release: (() => void) | undefined;
        const load = vi.fn(async (input: any) => {
            if (input?.id !== undefined && input.id !== null) {
                return {rows: table.filter(r => r.id === String(input.id))};
            }
            const snapshot = [...table];
            if (park) {
                park = false;
                await new Promise<void>(res => { release = res });
            }
            return {rows: snapshot};
        });
        const tracker = new Tracker<string>();
        const view = render(<Grid<Row, any>
            load={load} tracker={tracker} hideFooter
            fields={[{title: "Name", value: r => r.name}]}
        />);
        const names = () => Array.from(view.container.querySelectorAll("table.grid td")).map(td => td.textContent);
        await waitFor(() => expect(names()).toEqual(["Alpha", "Beta", "Gamma"]));

        park = true;
        await act(async () => { tracker.refresh() });
        await waitFor(() => expect(release).toBeDefined());

        table = table.filter(r => r.id !== "img-b");
        await act(async () => { tracker.delete("img-b") });
        await act(async () => { release!() });

        await waitFor(() => expect(names()).toEqual(["Alpha", "Gamma"]));
    });

    it("stops listening once unmounted", async () => {
        const g = setup(rows);
        await loaded(g);
        g.view.unmount();
        const callsBefore = g.load.mock.calls.length;

        await act(async () => { g.tracker.refresh() });

        expect(g.load).toHaveBeenCalledTimes(callsBefore);
        expect(screen.queryByText("Alpha")).toBeNull();
    });
});

describe("Grid URL", () => {
    it("removing its filter params on unmount leaves the router's panels as they were", async () => {
        window.history.replaceState({}, "", "/org/acme?a&c=1/x:y&grid.name=Al");
        const g = setup(rows);
        await waitFor(() => expect(g.load).toHaveBeenCalled());
        g.view.unmount();
        expect(window.location.pathname + window.location.search).toBe("/org/acme?a&c=1/x:y");
        window.history.replaceState({}, "", "/");
    });

    it("a filter change replaces only its own params, not a param that merely starts with its key", async () => {
        window.history.replaceState({}, "", "/org/acme?gridView=1&c=1/x&grid.name=Al");
        const g = setupPaged(twoThenOne());
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        await act(async () => { g.sortByName() });
        await waitFor(() => expect(window.location.search).toMatch(/grid\.orderBy=/));
        expect(window.location.search).toMatch(/^\?gridView=1&c=1\/x&/);
        g.view.unmount();
        window.history.replaceState({}, "", "/");
    });
});

/** Loader over fixed pages: a page's `nextCursor` is the index of the page it hands out next,
 *  and a call with no cursor is always the first page. */
const pagedLoad = (pages: {rows: Row[], nextCursor?: string}[]) =>
    vi.fn(async (input: any) => pages[input.cursor === undefined ? 0 : Number(input.cursor)] ?? {rows: []});

function setupPaged(load: any, props?: Record<string, unknown>) {
    const el = (extra?: Record<string, unknown>) => <Grid<Row, any>
        load={load}
        rowsPerCall={2}
        fields={[{title: "Name", sortName: "name", value: (r) => r.name}]}
        {...props}
        {...extra}
    />;
    const view = render(el());
    return {
        view, load,
        setProps: (extra: Record<string, unknown>) => view.rerender(el(extra)),
        names: () => Array.from(view.container.querySelectorAll("table.grid td:not(.lastRow):not(.noMoreRows)")).map(td => td.textContent),
        loadMore: () => fireEvent.click(view.getByText("Load more")),
        sortByName: () => fireEvent.click(view.container.querySelector("th.sort")!),
        hasLoadMore: () => !!view.container.querySelector("td.lastRow"),
        footer: () => view.container.querySelector("td.noMoreRows")?.textContent,
        lastQuery: () => load.mock.calls.at(-1)![0],
    };
}

const twoThenOne = () => pagedLoad([
    {rows: [rows[0], rows[1]], nextCursor: "1"},
    {rows: [rows[2]]},
]);

describe("Grid cursor paging", () => {
    it("load more sends the previous page's cursor", async () => {
        const g = setupPaged(twoThenOne());
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        expect(g.lastQuery().cursor).toBeUndefined();

        await act(async () => { g.loadMore() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));
        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({limit: [2, 2], cursor: "1"}));
        expect(g.hasLoadMore()).toBe(false);
        expect(g.footer()).toBe("No more rows. Found 3 row(s)!");
    });

    it("a full last page without a cursor ends the list", async () => {
        const g = setupPaged(pagedLoad([
            {rows: [rows[0], rows[1]], nextCursor: "1"},
            {rows: [rows[2], {id: "img-d", name: "Delta"}]},
        ]));
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));

        await act(async () => { g.loadMore() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma", "Delta"]));
        expect(g.hasLoadMore()).toBe(false);
        expect(g.footer()).toBe("No more rows. Found 4 row(s)!");
    });

    it("a reloadKey change restarts at the first page with no cursor", async () => {
        const g = setupPaged(twoThenOne(), {reloadKey: 1});
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        await act(async () => { g.loadMore() });
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));

        await act(async () => { g.setProps({reloadKey: 2}) });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({limit: [0, 2], cursor: undefined}));
        expect(g.hasLoadMore()).toBe(true);
    });

    it("a sort change restarts at the first page with no cursor", async () => {
        const g = setupPaged(twoThenOne());
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        await act(async () => { g.loadMore() });
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));

        await act(async () => { g.sortByName() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({
            limit: [0, 2], cursor: undefined, orderBy: {field: "name", dir: "asc"},
        }));
    });

    it("tracker.refresh() restarts without a cursor and restores the loaded rows a page per call", async () => {
        const tracker = new Tracker<string>();
        const g = setupPaged(twoThenOne(), {tracker});
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        await act(async () => { g.loadMore() });
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));
        const callsBefore = g.load.mock.calls.length;

        await act(async () => { tracker.refresh() });

        await waitFor(() => expect(g.load).toHaveBeenCalledTimes(callsBefore + 2));
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));
        expect(g.load.mock.calls.slice(callsBefore).map(([q]: any[]) => [q.limit, q.cursor])).toEqual([[[0, 2], undefined], [[2, 2], "1"]]);
    });

    it("load more during a reload is ignored", async () => {
        let hold: Promise<void> | undefined;
        let release: () => void = () => {};
        const pages = twoThenOne();
        const load = vi.fn(async (input: any) => {
            if (hold) await hold;
            return pages(input);
        });
        const tracker = new Tracker<string>();
        const g = setupPaged(load, {tracker});
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        hold = new Promise<void>(r => { release = r });

        await act(async () => { tracker.refresh() });
        expect(load).toHaveBeenCalledTimes(2);
        await act(async () => { g.loadMore() });
        expect(load).toHaveBeenCalledTimes(2);

        hold = undefined;
        await act(async () => { release() });
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        expect(load).toHaveBeenCalledTimes(2);
    });

    it("a tracker op during load more re-reads the list instead of patching rows the load replaces", async () => {
        let release: () => void = () => {};
        let table = [...rows, {id: "img-d", name: "Delta"}];
        const load = vi.fn(async (input: any) => {
            if (input.cursor !== undefined && table.length === 4) await new Promise<void>(r => { release = r });
            const offset = Number(input.cursor ?? 0);
            const end = offset + input.limit[1];
            return {rows: table.slice(offset, end), nextCursor: end < table.length ? String(end) : undefined};
        });
        const tracker = new Tracker<string>();
        const g = setupPaged(load, {tracker});
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        await act(async () => { g.loadMore() });

        table = table.slice(1);
        await act(async () => { tracker.delete("img-a") });
        await act(async () => { release() });

        await waitFor(() => expect(g.names()).toEqual(["Beta", "Gamma", "Delta"]));
        expect(g.load.mock.calls.slice(2).map(([q]: any[]) => q.cursor)).toEqual([undefined, "2"]);
    });

    it("short pages never grow a call past rowsPerCall", async () => {
        const g = setupPaged(pagedLoad([
            {rows: [rows[0]], nextCursor: "1"},
            {rows: [rows[1]], nextCursor: "2"},
            {rows: [], nextCursor: "3"},
            {rows: [rows[2]]},
        ]));
        await waitFor(() => expect(g.names()).toEqual(["Alpha"]));

        for (let i = 0; i < 3; i++) await act(async () => { g.loadMore() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));
        expect(g.load.mock.calls.map(([q]: any[]) => q.limit[1])).toEqual([2, 2, 2, 2]);
        expect(g.hasLoadMore()).toBe(false);
    });

    it("a loader that returns no cursor still pages by offset", async () => {
        const load = vi.fn(async (input: any) => ({rows: rows.slice(input.limit[0], input.limit[0] + input.limit[1])}));
        const g = setupPaged(load);
        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta"]));
        expect(g.hasLoadMore()).toBe(true);

        await act(async () => { g.loadMore() });

        await waitFor(() => expect(g.names()).toEqual(["Alpha", "Beta", "Gamma"]));
        expect(g.load).toHaveBeenLastCalledWith(expect.objectContaining({limit: [2, 2]}));
        expect(g.lastQuery().cursor).toBeUndefined();
        expect(g.hasLoadMore()).toBe(false);
        expect(g.footer()).toBe("No more rows. Found 3 row(s)!");
    });
});

describe("Grid colSpan", () => {
    it("a spanning cell takes the columns after it, only on its row", async () => {
        const view = render(<Grid<Row, any>
            load={async () => ({rows})}
            hideFooter
            fields={[
                {title: "Name", value: r => r.name, colSpan: r => r.id === "img-b" ? 2 : 1},
                {title: "Id", value: r => r.id},
            ]}
        />);
        const cells = () => Array.from(view.container.querySelectorAll("table.grid tr")).slice(1)
            .map(tr => Array.from(tr.querySelectorAll("td")).map(td => [td.textContent, td.colSpan]));
        await waitFor(() => expect(cells()).toEqual([
            [["Alpha", 1], ["img-a", 1]],
            [["Beta", 2]],
            [["Gamma", 1], ["img-c", 1]],
        ]));
    });

    it("a spanning cell next to a rowSpan column keeps later rows aligned", async () => {
        const view = render(<Grid<Row, any>
            load={async () => ({rows})}
            hideFooter
            fields={[
                {title: "Group", value: () => "all", rowSpan: (_r, no) => no === 0 ? 3 : 1},
                {title: "Name", value: r => r.name, colSpan: r => r.id === "img-b" ? 2 : 1},
                {title: "Id", value: r => r.id},
            ]}
        />);
        const cells = () => Array.from(view.container.querySelectorAll("table.grid tr")).slice(1)
            .map(tr => Array.from(tr.querySelectorAll("td")).map(td => td.textContent));
        await waitFor(() => expect(cells()).toEqual([["all", "Alpha", "img-a"], ["Beta"], ["Gamma", "img-c"]]));
    });
});

describe("Grid list layout", () => {
    let width = 390;
    let resize: (() => void) | undefined;
    beforeEach(() => {
        width = 390;
        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
            return {width: this.classList.contains("rkGrid") ? width : 0} as DOMRect;
        });
        globalThis.ResizeObserver = class {
            constructor(cb: () => void) { resize = cb }
            observe() {}
            disconnect() {}
        } as unknown as typeof ResizeObserver;
    });
    afterEach(() => {
        vi.restoreAllMocks();
        delete (globalThis as any).ResizeObserver;
        window.history.replaceState(null, "", "/");
    });

    type U = {id: string, name: string, email: string, role: string, note?: string}
    const users: U[] = [
        {id: "u1", name: "Ann", email: "ann@x", role: "admin", note: "vip"},
        {id: "u2", name: "Bob", email: "bob@x", role: ""},
    ];
    const isList = (c: HTMLElement) => !!c.querySelector("ul.gridList") && !c.querySelector("table.grid");
    const rowTexts = (c: HTMLElement) => Array.from(c.querySelectorAll(".gridListRow")).map(li =>
        Array.from(li.querySelectorAll(".gridListTitle, .gridListSubtitle, .gridListTrailing, .gridListLabel, .gridListValue, .gridListActions"))
            .map(e => e.classList[0].replace("gridList", "") + ":" + e.textContent));

    it("switches with the grid's own width, with hysteresis on the way back", async () => {
        const view = render(<Grid<U, any> load={async () => ({rows: users})} hideFooter fields={[{title: "Name", value: "name"}]}/>);
        await screen.findByText("Ann");
        expect(isList(view.container)).toBe(true);
        width = 620;
        act(() => resize!());
        expect(isList(view.container)).toBe(true);
        width = 650;
        act(() => resize!());
        expect(isList(view.container)).toBe(false);
        width = 590;
        act(() => resize!());
        expect(isList(view.container)).toBe(true);
    });

    it("rowClassName marks a row and onRowHover follows the pointer, in the table and the list", async () => {
        for (const layout of ["table", "list"] as const) {
            const hover = vi.fn();
            const view = render(<Grid<U, any> layout={layout} rows={users} hideFooter fields={[{title: "Name", value: "name"}]}
                                              rowClassName={r => r.id === "u2" ? "hot" : undefined} onRowHover={hover}/>);
            const row = (name: string) => {
                const el = screen.getByText(name).closest(layout === "table" ? "tr" : "li");
                if (!el) throw new Error(`no row holds ${name}`);
                return el;
            };
            expect(row("Bob").classList.contains("hot")).toBe(true);
            expect(row("Ann").classList.contains("hot")).toBe(false);
            fireEvent.mouseEnter(row("Ann"));
            expect(hover).toHaveBeenLastCalledWith(users[0]);
            fireEvent.mouseLeave(row("Ann"));
            expect(hover).toHaveBeenLastCalledWith(undefined);
            view.unmount();
        }
    });

    it("layout forces table or list regardless of width", async () => {
        const table = render(<Grid<U, any> layout="table" load={async () => ({rows: users})} hideFooter fields={[{title: "Name", value: "name"}]}/>);
        await waitFor(() => expect(table.container.querySelector("table.grid td")).not.toBeNull());
        expect(isList(table.container)).toBe(false);
        table.unmount();
        width = 1200;
        const list = render(<Grid<U, any> layout="list" load={async () => ({rows: users})} hideFooter fields={[{title: "Name", value: "name"}]}/>);
        await screen.findByText("Ann");
        expect(isList(list.container)).toBe(true);
    });

    it("table: hide keeps a field in the list but out of the table", async () => {
        const fields = [{title: "Name", list: "title" as const, value: "name" as const},
            {title: "Summary", list: "subtitle" as const, table: "hide" as const, value: (r: U) => `${r.email} (${r.role})`}];
        const table = render(<Grid<U, any> layout="table" load={async () => ({rows: users})} hideFooter fields={fields}/>);
        await waitFor(() => expect(table.container.querySelector("table.grid td")).not.toBeNull());
        expect(table.container.textContent).not.toContain("Summary");
        expect(table.container.textContent).not.toContain("ann@x (admin)");
        table.unmount();
        render(<Grid<U, any> layout="list" load={async () => ({rows: users})} hideFooter fields={fields}/>);
        expect(await screen.findByText("ann@x (admin)")).toBeTruthy();
    });

    it("places fields by hint, joins subtitles, skips empty values", async () => {
        const view = render(<Grid<U, any> load={async () => ({rows: users})} hideFooter fields={[
            {title: "No", list: "hide", value: (r, no) => no + 1},
            {title: "Name", list: "title", value: "name"},
            {title: "Email", list: "subtitle", value: "email"},
            {title: "Role", list: "subtitle", value: "role"},
            {title: "Note", list: "trailing", value: r => r.note},
            {title: "Id", value: "id"},
            {value: r => r.name.toLowerCase()},
            {list: "actions", value: r => <button>Edit {r.name}</button>},
        ]}/>);
        await screen.findByText("Ann");
        expect(rowTexts(view.container)).toEqual([
            ["Title:Ann", "Subtitle:ann@x · admin", "Trailing:vip", "Label:Id", "Value:u1", "Value:ann", "Actions:Edit Ann"],
            ["Title:Bob", "Subtitle:bob@x", "Label:Id", "Value:u2", "Value:bob", "Actions:Edit Bob"],
        ]);
    });

    it("without hints renders every titled field as a label/value line", async () => {
        const view = render(<Grid<U, any> load={async () => ({rows: users.slice(0, 1)})} hideFooter fields={[
            {title: "Name", value: "name"},
            {title: "Email", value: "email"},
        ]}/>);
        await screen.findByText("Ann");
        expect(rowTexts(view.container)).toEqual([["Label:Name", "Value:Ann", "Label:Email", "Value:ann@x"]]);
    });

    it("moves a control used as an actions/hide column title to the toolbar", async () => {
        const view = render(<Grid<U, any> load={async () => ({rows: users})} hideFooter fields={[
            {title: "Name", list: "title", value: "name"},
            {title: <button onClick={() => {}}>Invite</button>, list: "hide", value: () => <button>View</button>},
        ]}/>);
        await screen.findByText("Ann");
        expect(screen.getByRole("button", {name: "Invite"}).closest(".gridListToolbarActions")).not.toBeNull();
        expect(screen.queryByRole("button", {name: "View"})).toBeNull();
    });

    it("onRowClick fires once from the row, the row button and Enter on it, never from an inner control", async () => {
        const onRowClick = vi.fn();
        const inner = vi.fn();
        render(<Grid<U, any> load={async () => ({rows: users})} hideFooter onRowClick={onRowClick} fields={[
            {title: "Name", list: "title", value: "name"},
            {title: "Email", list: "subtitle", value: "email"},
            {list: "actions", value: r => <button onClick={inner}>Edit {r.name}</button>},
        ]}/>);
        fireEvent.click(await screen.findByText("ann@x"));
        expect(onRowClick.mock.calls).toEqual([[users[0]]]);
        fireEvent.click(screen.getByRole("button", {name: "Edit Bob"}));
        expect(inner).toHaveBeenCalledTimes(1);
        expect(onRowClick).toHaveBeenCalledTimes(1);
        const target = screen.getByRole("button", {name: "Bob bob@x"});
        target.focus();
        fireEvent.click(target);
        expect(onRowClick.mock.calls).toEqual([[users[0]], [users[1]]]);
    });

    it("listRow replaces the slots and keeps the row click, named by its content", async () => {
        const onRowClick = vi.fn();
        render(<Grid<U, any> load={async () => ({rows: users})} hideFooter onRowClick={onRowClick}
                             listRow={r => <b>{r.name} custom</b>}
                             fields={[{title: "Name", list: "title", value: "name"}]}/>);
        fireEvent.click(await screen.findByText("Ann custom"));
        expect(onRowClick.mock.calls).toEqual([[users[0]]]);
        expect(document.querySelector(".gridListTitle")).toBeNull();
        fireEvent.click(screen.getByRole("button", {name: "Bob custom"}));
        expect(onRowClick.mock.calls).toEqual([[users[0]], [users[1]]]);
    });

    it("onRowClick on the table: row click and Enter fire, inner buttons don't", async () => {
        width = 1200;
        const onRowClick = vi.fn();
        const inner = vi.fn();
        const view = render(<Grid<U, any> load={async () => ({rows: users})} hideFooter onRowClick={onRowClick} fields={[
            {title: "Name", value: "name"},
            {value: r => <button onClick={inner}>Edit {r.name}</button>},
        ]}/>);
        fireEvent.click(await screen.findByText("Ann"));
        fireEvent.click(screen.getByRole("button", {name: "Edit Bob"}));
        const row = view.container.querySelectorAll("tr.gridRowClickable")[1];
        fireEvent.keyDown(row, {key: "Enter"});
        expect(onRowClick.mock.calls).toEqual([[users[0]], [users[1]]]);
        expect(inner).toHaveBeenCalledTimes(1);
    });

    it("folds filtersForm behind Filters, keeps searchForm visible, and opens with a badge when the URL carries a filter", async () => {
        const fields = [{title: "Name", value: "name" as const}];
        const view = render(<Grid<U, any> load={async () => ({rows: users})} hideFooter defaultFilters={{show: "all"}} fields={fields}
            searchForm={() => <input placeholder="Search"/>} filtersForm={() => <input placeholder="Show"/>}/>);
        await screen.findByText("Ann");
        expect(screen.getByPlaceholderText("Search")).toBeTruthy();
        expect(screen.queryByPlaceholderText("Show")).toBeNull();
        fireEvent.click(screen.getByRole("button", {name: "Filters"}));
        expect(screen.getByPlaceholderText("Show")).toBeTruthy();
        view.unmount();

        window.history.replaceState(null, "", "/?grid.show=mine");
        render(<Grid<U, any> load={async () => ({rows: users})} hideFooter defaultFilters={{show: "all"}} fields={fields}
            filtersForm={() => <input placeholder="Show"/>}/>);
        await screen.findByText("Ann");
        expect(screen.getByPlaceholderText("Show")).toBeTruthy();
        expect(screen.getByRole("button", {name: /^Filters\s*\(active\)$/})).toBeTruthy();
    });

    it("sorts from the toolbar select", async () => {
        const load = vi.fn(async () => ({rows: users}));
        render(<Grid<U, any> load={load} hideFooter fields={[{title: "Name", value: "name", sortName: "name"}]}/>);
        await screen.findByText("Ann");
        fireEvent.change(screen.getByLabelText("Sort by"), {target: {value: "1"}});
        await waitFor(() => expect(load).toHaveBeenLastCalledWith(expect.objectContaining({orderBy: {field: "name", dir: "desc"}})));
    });
});

describe("Grid expand", () => {
    const open = (layout: "table" | "list") => render(<Grid<Row, any>
        layout={layout}
        load={async () => ({rows})}
        hideFooter
        fields={[{title: "Name", value: r => r.name}]}
        expand={r => <span>more about {r.name}</span>}
    />);

    it("a row's click opens it under the row, another row's moves it, a second click closes it", async () => {
        const view = open("table");
        await waitFor(() => expect(view.getByText("Alpha")).toBeTruthy());

        fireEvent.click(view.getByText("Alpha"));
        expect(view.getByText("more about Alpha").closest("tr")?.previousElementSibling?.textContent).toBe("Alpha");

        fireEvent.click(view.getByText("Beta"));
        expect(view.queryByText("more about Alpha")).toBeNull();
        expect(view.getByText("more about Beta")).toBeTruthy();

        fireEvent.click(view.getByText("Beta"));
        expect(view.queryByText("more about Beta")).toBeNull();
    });

    it("a double-click opens and closes though it selects a word; a drag that selected text doesn't toggle", async () => {
        const view = open("table");
        const alpha = await view.findByText("Alpha");
        const selectAlpha = () => window.getSelection()?.selectAllChildren(alpha);

        fireEvent.click(alpha, {detail: 1});
        selectAlpha();
        fireEvent.click(alpha, {detail: 2});
        expect(view.queryByText("more about Alpha")).toBeNull();

        selectAlpha();
        fireEvent.click(alpha, {detail: 1});
        expect(view.queryByText("more about Alpha")).toBeNull();
        window.getSelection()?.removeAllRanges();
    });

    it("in the list it opens inside the row, and its own clicks keep it open", async () => {
        const view = open("list");
        await waitFor(() => expect(view.getByText("Gamma")).toBeTruthy());

        fireEvent.click(view.getByText("Gamma"));
        const more = view.getByText("more about Gamma");
        expect(more.closest("li")?.textContent).toContain("Gamma");

        fireEvent.click(more);
        expect(view.getByText("more about Gamma")).toBeTruthy();
    });
});

describe("Grid rows", () => {
    type P = {id: number, name: string, cpu: number | undefined}
    const procs: P[] = [
        {id: 1, name: "node", cpu: 5},
        {id: 2, name: "chrome", cpu: undefined},
        {id: 3, name: "vite", cpu: 40},
    ];
    const fields = [
        {title: "Name", value: "name" as const, sortName: "name" as const},
        {title: "CPU", value: (p: P) => p.cpu === undefined ? "" : `${p.cpu}%`, sortName: "cpu" as const, sortDir: "desc" as const},
    ];
    const names = (container: HTMLElement) =>
        Array.from(container.querySelectorAll("table.grid tr")).slice(1).map(tr => tr.querySelector("td")?.textContent);

    it("sorts the caller's rows by the clicked header, empty values last, and shows a new array without a reload", async () => {
        const view = render(<Grid<P, any> rows={procs} hideFooter filtersUrlKeyName="procs" fields={fields}/>);
        await waitFor(() => expect(names(view.container)).toEqual(["node", "chrome", "vite"]));

        fireEvent.click(screen.getByText("CPU"));
        expect(names(view.container)).toEqual(["vite", "node", "chrome"]);
        fireEvent.click(screen.getByText("Name"));
        expect(names(view.container)).toEqual(["chrome", "node", "vite"]);

        view.rerender(<Grid<P, any> rows={[...procs, {id: 4, name: "bash", cpu: 1}]} hideFooter filtersUrlKeyName="procs" fields={fields}/>);
        expect(names(view.container)).toEqual(["bash", "chrome", "node", "vite"]);
        expect(view.container.querySelector(".gridReloading, .gridReloadBar, .loader")).toBeNull();
    });
    it("sorts by the caller's orderBy, and a remount keeps the one the caller kept", async () => {
        let kept: GridOrderBy = {field: "cpu", dir: "desc"};
        const grid = () => <Grid<P, any> rows={procs} hideFooter filtersUrlKeyName="procs" fields={fields} orderBy={kept}
                                          onOrderChange={o => kept = o}/>;
        const view = render(grid());
        await waitFor(() => expect(names(view.container)).toEqual(["vite", "node", "chrome"]));

        fireEvent.click(screen.getByText("Name"));
        expect(kept).toEqual({field: "name", dir: "asc"});
        view.rerender(grid());
        expect(names(view.container)).toEqual(["chrome", "node", "vite"]);

        view.unmount();
        const again = render(grid());
        await waitFor(() => expect(names(again.container)).toEqual(["chrome", "node", "vite"]));
    });
});

describe("Grid tree rows", () => {
    type N = {id: string, name: string, mem: number, kids?: N[]}
    const tree: N[] = [
        {id: "web", name: "web", mem: 30, kids: [
            {id: "nginx", name: "nginx", mem: 10},
            {id: "app", name: "app", mem: 20, kids: [{id: "a1", name: "worker 1", mem: 5}, {id: "a2", name: "worker 2", mem: 15}]},
        ]},
        {id: "db", name: "db", mem: 50, kids: [{id: "pg", name: "postgres", mem: 50}]},
        {id: "cron", name: "cron", mem: 1},
    ];
    const fields = [
        {title: "Name", value: "name" as const, sortName: "name" as const, tree: true},
        {title: "RAM", value: "mem" as const, sortName: "mem" as const, sortDir: "desc" as const},
    ];
    const shown = (container: HTMLElement) =>
        Array.from(container.querySelectorAll("table.grid tr")).slice(1).map(tr => tr.querySelector("td")?.textContent?.replace(/[▸▾]/, ""));
    type Extra = {onRowClick?: (n: N) => void, openRows?: ReadonlySet<string>, onOpenRowsChange?: (o: ReadonlySet<string>) => void, layout?: "list"}
    const grid = (props: Extra = {}) =>
        <Grid<N, any> rows={tree} subRows={n => n.kids} hideFooter filtersUrlKeyName="tree" fields={fields} defaultOrderBy={{field: "mem", dir: "desc"}} {...props}/>;

    it("opens several rows at once, sorts every level by the same column, and closes a row with all under it", async () => {
        const onRowClick = vi.fn();
        const view = render(grid({onRowClick}));
        await waitFor(() => expect(shown(view.container)).toEqual(["db", "web", "cron"]));

        fireEvent.click(view.getByText("web"));
        fireEvent.click(view.getByText("app"));
        fireEvent.click(view.getByText("db"));
        expect(shown(view.container)).toEqual(["db", "postgres", "web", "app", "worker 2", "worker 1", "nginx", "cron"]);
        expect(onRowClick).toHaveBeenCalledTimes(3);

        fireEvent.click(screen.getByText("Name"));
        expect(shown(view.container)).toEqual(["cron", "db", "postgres", "web", "app", "worker 1", "worker 2", "nginx"]);

        fireEvent.click(view.getByText("web"));
        expect(shown(view.container)).toEqual(["cron", "db", "postgres", "web"]);
    });

    it("indents by depth under one guide per level, marks only rows with sub rows as open or closed, and keeps open rows given without a handler", async () => {
        const view = render(grid({openRows: new Set(["web", "app"])}));
        await waitFor(() => expect(view.getByText("worker 1")).toBeTruthy());

        const row = (name: string) => view.getByText(name).closest("tr") as HTMLElement;
        expect(row("worker 1").querySelectorAll(".gridTreeGuide")).toHaveLength(2);
        expect(row("app").querySelectorAll(".gridTreeGuide")).toHaveLength(1);
        expect(row("app").getAttribute("aria-expanded")).toBe("true");
        expect(row("db").getAttribute("aria-expanded")).toBe("false");
        expect(row("cron").hasAttribute("aria-expanded")).toBe(false);
        expect(row("cron").classList.contains("gridRowClickable")).toBe(false);
        expect(row("db").classList.contains("gridRowClickable")).toBe(false);
    });

    it("hands a toggle to the caller who keeps the open rows, and shows what the caller passes", async () => {
        let kept: ReadonlySet<string> = new Set();
        const view = render(grid({openRows: kept, onOpenRowsChange: o => kept = o}));
        await waitFor(() => expect(view.getByText("db")).toBeTruthy());

        fireEvent.click(view.getByText("db"));
        expect([...kept]).toEqual(["db"]);
        expect(view.queryByText("postgres")).toBeNull();

        view.rerender(grid({openRows: kept}));
        expect(view.getByText("postgres")).toBeTruthy();
    });

    it("in the list, a row with sub rows opens on a tap and the others aren't tap targets", async () => {
        const view = render(grid({layout: "list"}));
        await waitFor(() => expect(view.getByText("web")).toBeTruthy());

        expect(view.getByText("cron").closest("li")?.classList.contains("gridListClickable")).toBe(false);
        fireEvent.click(view.getByText("web"));
        expect(view.getByText("app").closest("li")?.querySelectorAll(".gridTreeGuide")).toHaveLength(1);
    });
});

describe("sortRows", () => {
    type R = {name?: string, n?: number}
    const names = (rows: R[]) => rows.map(r => r.name ?? "-")

    it("sorts numbers by value, text with its digits by value, and puts blanks last both ways", () => {
        const rows: R[] = [{name: "b10", n: 2}, {n: 30}, {name: "b9", n: 100}, {name: "a", n: undefined}]
        expect(names(sortRows(rows, {field: "name", dir: "asc"}))).toEqual(["a", "b9", "b10", "-"])
        expect(names(sortRows(rows, {field: "name", dir: "desc"}))).toEqual(["b10", "b9", "a", "-"])
        expect(sortRows(rows, {field: "n", dir: "desc"}).map(r => r.n)).toEqual([100, 30, 2, undefined])
    })

    it("leaves the rows as given without a sort field, and never changes the input", () => {
        const rows: R[] = [{name: "b"}, {name: "a"}]
        expect(sortRows(rows, undefined)).toBe(rows)
        sortRows(rows, {field: "name", dir: "asc"})
        expect(names(rows)).toEqual(["b", "a"])
    })
})
