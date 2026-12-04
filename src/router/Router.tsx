import {ReactNode, createContext, useContext} from "react";

/** Matched against the pathname, e.g. `/org/:org/:workspace?`. One page shows at a time. */
export interface PageRoute {
    path: string;
    render: (args: Record<string, string>) => ReactNode;
}

/** A panel stacked over the page as `?key=seg/seg`. `args` name its leading segments (`"id?"` is optional);
 *  the segments after them belong to the panel's Tabs, one per nesting level. `params` are query params
 *  another service writes (an OAuth callback's `code`): read raw with `param()` and dropped when the panel closes. */
export interface PanelRoute {
    key: string;
    args?: string[];
    params?: string[];
    render: (args: Record<string, string>) => ReactNode;
}

export interface RouterConfig {
    pages?: PageRoute[];
    panels?: PanelRoute[];
}

interface OpenPanel {
    key: string;
    segments: string[];
}

interface Location {
    path: string;
    /** Bottom to top. */
    panels: OpenPanel[];
}

interface PathPart {
    name: string;
    literal: boolean;
    optional: boolean;
}

/** Where a panel's Tabs keep their selection: segment `index` of panel `key`. `fill` holds what the
 *  segments before it show when absent (an outer tab's default), written out when a deeper one is set. */
export interface RouteSlot {
    key: string;
    index: number;
    fill?: readonly string[];
}

export const RouteSlotContext = createContext<RouteSlot | undefined>(undefined);
export const useRouteSlot = () => useContext(RouteSlotContext);

interface ParamPatch {
    drop: string[];
    set?: {name: string; value: string};
}

export type RouterCallback = (elements: ReactNode[], openKeys: string[]) => void;

export class Router {
    private readonly pages: {parts: PathPart[]; render: PageRoute["render"]}[];
    private readonly panels = new Map<string, PanelRoute>();

    private location: Location;
    private page?: Record<string, string>;
    private _callback?: RouterCallback;
    private elements: ReactNode[] = [];
    private openKeys: string[] = [];

    private readonly claims = new Map<string, symbol>();

    private isCtrlDown = false;

    private readonly onPopState = () => this.apply(this.parse());
    private readonly onKeyDown = (e: KeyboardEvent) => { if (e.ctrlKey) this.isCtrlDown = true; };
    private readonly onKeyUp = (e: KeyboardEvent) => { if (!e.ctrlKey) this.isCtrlDown = false; };
    private readonly clearCtrl = () => { this.isCtrlDown = false; };

    constructor({pages = [], panels = []}: RouterConfig) {
        this.pages = pages.map(p => ({parts: parsePath(p.path), render: p.render}));
        for (const panel of panels) this.panels.set(panel.key, panel);

        window.addEventListener("popstate", this.onPopState);
        document.body.addEventListener("keydown", this.onKeyDown);
        document.body.addEventListener("keyup", this.onKeyUp);
        document.body.addEventListener("blur", this.clearCtrl);
        document.body.addEventListener("mouseout", this.clearCtrl);

        this.location = this.parse();
        this.apply(this.location);
    }

    destroy() {
        window.removeEventListener("popstate", this.onPopState);
        document.body.removeEventListener("keydown", this.onKeyDown);
        document.body.removeEventListener("keyup", this.onKeyUp);
        document.body.removeEventListener("blur", this.clearCtrl);
        document.body.removeEventListener("mouseout", this.clearCtrl);
        this._callback = undefined;
    }

    getElements(): ReactNode[] { return this.elements; }
    getOpenKeys(): string[] { return this.openKeys; }
    setCallback(callback?: RouterCallback) { this._callback = callback; }

    path(): string { return this.location.path; }
    hasPage(): boolean { return this.page !== undefined; }
    /** A named arg of the matched page. */
    pageArg(name: string): string | undefined { return this.page?.[name]; }

    /** A panel's declared arg names, in segment order, without the optional mark. */
    panelArgs(key: string): string[] {
        return (this.panels.get(key)?.args ?? []).map(argName);
    }

    /** An open panel's segments; undefined when it's closed. */
    panel(key: string): readonly string[] | undefined {
        return this.location.panels.find(p => p.key === key)?.segments;
    }

    /** A query param no panel owns, as it is in the live URL. */
    param(name: string): string | undefined {
        return new URLSearchParams(this.foreignQuery()).get(name) ?? undefined;
    }

    /** Sets a query param no panel owns (undefined removes it), keeping the rest of the URL. */
    setParam(name: string, value: string | undefined) {
        this.update(this.location, [], false, {drop: [name], set: value ? {name, value} : undefined});
    }

    /** Removes query params a returning redirect left (an OAuth result), in place: no history entry, the rest of
     *  the URL as it was. */
    dropParams(...names: string[]) {
        this.update(this.location, [], true, {drop: names});
    }

    /** Marks a URL place (a slot or a param) as one Tabs'; a second holder would show and set the same selection,
     *  so it's reported, not shared. Returns the release. */
    claim(name: string): () => void {
        const owner = Symbol(name);
        if (this.claims.has(name)) console.error(`Two Tabs share the URL place "${name}": give one of them a urlKey.`);
        else this.claims.set(name, owner);
        return () => { if (this.claims.get(name) === owner) this.claims.delete(name); };
    }

    segment({key, index}: RouteSlot): string | undefined {
        return this.panel(key)?.[index];
    }

    /** Goes to `path`. `keepPanels`: the open panels stay (a workspace switch under a popup);
     *  `replace`: no history entry (a redirect). */
    navigate(path: string, {keepPanels = false, replace = false}: {keepPanels?: boolean; replace?: boolean} = {}) {
        this.update({path, panels: keepPanels ? this.location.panels : []}, keepPanels ? [] : [...this.panels.keys()], replace);
    }

    /** Opens `key` on top; an already open one moves there with the new segments. */
    open(key: string, ...segments: string[]) {
        const panels = this.location.panels.filter(p => p.key !== key);
        panels.push({key, segments: trimEnd(segments)});
        this.update({...this.location, panels}, [key]);
    }

    close(...keys: string[]) {
        this.update({...this.location, panels: this.location.panels.filter(p => !keys.includes(p.key))}, keys);
    }

    /** Sets a slot and drops the segments after it: a nested tab belongs to the tab it was picked under. */
    setSegment({key, index, fill = []}: RouteSlot, value: string | undefined) {
        const panels = this.location.panels.map(p => {
            if (p.key !== key) return p;
            const segments = p.segments.slice(0, index).map((s, i) => s || (fill[i] ?? ""));
            while (segments.length < index) segments.push(fill[segments.length] ?? "");
            if (value) segments.push(value);
            return {key, segments: trimEnd(segments)};
        });
        this.update({...this.location, panels}, []);
    }

    reload() { window.location.reload(); }

    private update(next: Location, dropParamsOf: string[], replace = false, patch?: ParamPatch) {
        const url = this.format(next, dropParamsOf, patch);
        // A replace is a redirect or a cleanup, never the click Ctrl means to open elsewhere.
        if (this.isCtrlDown && !replace) {
            const a = document.createElement("a");
            a.href = url;
            a.target = "_blank";
            a.click();
            return;
        }
        if (replace) window.history.replaceState({path: url}, "", url);
        else window.history.pushState({path: url}, "", url);
        this.apply(next);
    }

    private apply(location: Location) {
        this.location = location;
        this.elements = [];
        this.openKeys = [];

        const page = this.matchPage(location.path);
        this.page = page?.args;
        if (page) this.elements.push(<RouteSlotContext.Provider key="page" value={undefined}>{page.node}</RouteSlotContext.Provider>);

        for (const open of location.panels) {
            const route = this.panels.get(open.key);
            if (!route) continue;
            const names = route.args ?? [];
            if (names.some((n, i) => !n.endsWith("?") && !open.segments[i])) continue;
            const args: Record<string, string> = {};
            names.forEach((n, i) => { if (open.segments[i]) args[argName(n)] = open.segments[i]; });
            this.openKeys.push(open.key);
            this.elements.push(
                <RouteSlotContext.Provider key={"panel:" + open.key} value={{key: open.key, index: names.length}}>
                    {route.render(args)}
                </RouteSlotContext.Provider>,
            );
        }

        this._callback?.(this.elements, this.openKeys);
        window.dispatchEvent(new Event("urlChanged"));
    }

    private matchPage(path: string): {args: Record<string, string>; node: ReactNode} | undefined {
        const segs = path.split("/").filter(Boolean).map(decodeSegment);
        for (const page of this.pages) {
            const args = matchParts(page.parts, segs);
            if (args) return {args, node: page.render(args)};
        }
        return undefined;
    }

    private parse(): Location {
        const panels: OpenPanel[] = [];
        for (const {key, value} of queryPairs(window.location.search)) {
            if (!this.panels.has(key)) continue;
            panels.push({key, segments: value ? value.split("/").map(decodeSegment) : []});
        }
        return {path: window.location.pathname, panels};
    }

    /** Read from the live URL each time: the grid writes its filters there without the router. A key opened or
     *  closed through the router is its own even when unregistered (a history marker like a media viewer's). A closing
     *  panel takes its declared params and its keyed Tabs' (`<key>.<urlKey>`) with it. */
    private foreignQuery(dropParamsOf: string[] = [], openKeys: string[] = [], patch?: ParamPatch): string {
        const dropped = new Set([...dropParamsOf, ...openKeys, ...dropParamsOf.flatMap(k => this.panels.get(k)?.params ?? [])]);
        for (const name of patch?.drop ?? []) dropped.add(name);
        const pairs = queryPairs(window.location.search)
            .filter(({key}) => !this.panels.has(key) && !dropped.has(key) && !dropParamsOf.some(k => key.startsWith(k + ".")))
            .map(p => p.raw);
        if (patch?.set) pairs.push(`${encodeSegment(patch.set.name)}=${encodeSegment(patch.set.value)}`);
        return pairs.join("&");
    }

    private format(location: Location, dropParamsOf: string[], patch?: ParamPatch): string {
        const parts = location.panels.map(p =>
            p.segments.length ? `${encodeSegment(p.key)}=${p.segments.map(encodeSegment).join("/")}` : encodeSegment(p.key));
        const foreign = this.foreignQuery(dropParamsOf, location.panels.map(p => p.key), patch);
        if (foreign) parts.push(foreign);
        return location.path + (parts.length ? "?" + parts.join("&") : "");
    }
}

function parsePath(path: string): PathPart[] {
    return path.split("/").filter(Boolean).map(part => {
        const optional = part.endsWith("?");
        const name = optional ? part.slice(0, -1) : part;
        return name.startsWith(":") ? {name: name.slice(1), literal: false, optional} : {name, literal: true, optional};
    });
}

function matchParts(parts: PathPart[], segs: string[]): Record<string, string> | undefined {
    if (segs.length > parts.length) return undefined;
    const args: Record<string, string> = {};
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const seg = segs[i];
        if (seg === undefined) {
            if (!part.optional) return undefined;
            continue;
        }
        if (part.literal) {
            if (seg !== part.name) return undefined;
        } else {
            args[part.name] = seg;
        }
    }
    return args;
}

/** `value` stays encoded: a panel's is split on `/` before decoding. */
export function queryPairs(search: string): {key: string; value: string; raw: string}[] {
    return search.replace(/^\?/, "").split("&").filter(Boolean).map(raw => {
        const eq = raw.indexOf("=");
        return eq < 0 ? {key: decodeSegment(raw), value: "", raw} : {key: decodeSegment(raw.slice(0, eq)), value: raw.slice(eq + 1), raw};
    });
}

/** A hand-edited `%` that isn't an escape stays as typed instead of failing the whole page. */
export function decodeSegment(s: string): string {
    try {
        return decodeURIComponent(s);
    } catch (e) {
        if (e instanceof URIError) return s;
        throw e;
    }
}

function argName(declared: string): string {
    return declared.replace(/\?$/, "");
}

// `:`, `@` and `,` are legal in a query and common in ids, so they stay readable.
function encodeSegment(s: string): string {
    return encodeURIComponent(s).replace(/%3A/g, ":").replace(/%40/g, "@").replace(/%2C/g, ",");
}

function trimEnd(segments: string[]): string[] {
    const out = [...segments];
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
}
