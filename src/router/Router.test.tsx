import {describe, it, expect, beforeEach, afterEach} from "vitest";
import {Router, queryPairs, type RouterConfig} from "./Router";

function setUrl(url: string) {
    window.history.replaceState({}, "", url);
}

const url = () => window.location.pathname + window.location.search;

const config: RouterConfig = {
    pages: [
        {path: "/org/:org/:workspace?", render: () => "work"},
        {path: "/onboarding/:step?", render: () => "onboarding"},
    ],
    panels: [
        {key: "a", render: () => "a"},
        {key: "b", args: ["id"], render: ({id}) => "b:" + id},
        {key: "c", args: ["id", "sub?"], render: () => "c"},
        {key: "oauth", params: ["code", "state"], render: () => "oauth"},
    ],
};

let router: Router;
afterEach(() => router?.destroy());
beforeEach(() => setUrl("/"));

describe("Router pages", () => {
    it("matches the path and exposes its args", () => {
        setUrl("/org/acme/ws1");
        router = new Router(config);
        expect(router.pageArg("org")).toBe("acme");
        expect(router.pageArg("workspace")).toBe("ws1");
        expect(router.getElements()).toHaveLength(1);
    });

    it("leaves an optional trailing arg out", () => {
        setUrl("/org/acme");
        router = new Router(config);
        expect(router.pageArg("org")).toBe("acme");
        expect(router.pageArg("workspace")).toBeUndefined();
    });

    it("shows nothing for an unmatched path", () => {
        setUrl("/nope/at/all");
        router = new Router(config);
        expect(router.hasPage()).toBe(false);
        expect(router.getElements()).toHaveLength(0);
    });

    it("navigate drops the panels unless asked to keep them", () => {
        setUrl("/org/acme/ws1?a&b=1");
        router = new Router(config);
        router.navigate("/org/acme/ws2", {keepPanels: true});
        expect(url()).toBe("/org/acme/ws2?a&b=1");
        router.navigate("/org/other");
        expect(url()).toBe("/org/other");
    });

    it("navigate with replace adds no history entry", () => {
        setUrl("/");
        router = new Router(config);
        const depth = window.history.length;
        router.navigate("/org/acme", {replace: true});
        expect(window.history.length).toBe(depth);
        expect(url()).toBe("/org/acme");
    });
});

describe("Router panels", () => {
    it("reads open panels from the query in stack order", () => {
        setUrl("/org/acme?b=1&a");
        router = new Router(config);
        expect(router.getOpenKeys()).toEqual(["b", "a"]);
        expect(router.panel("b")).toEqual(["1"]);
        expect(router.panel("a")).toEqual([]);
    });

    it("writes a panel without segments as a bare key", () => {
        setUrl("/org/acme");
        router = new Router(config);
        router.open("a");
        router.open("b", "1", "tab");
        expect(url()).toBe("/org/acme?a&b=1/tab");
    });

    it("reopening a panel moves it on top with its new segments", () => {
        setUrl("/org/acme?b=1/tab&a&c=3");
        router = new Router(config);
        router.open("b", "9");
        expect(router.getOpenKeys()).toEqual(["a", "c", "b"]);
        expect(url()).toBe("/org/acme?a&c=3&b=9");
    });

    it("close removes only that panel", () => {
        setUrl("/org/acme?a&b=1&c=3");
        router = new Router(config);
        router.close("b");
        expect(url()).toBe("/org/acme?a&c=3");
    });

    it("skips a panel missing a required arg", () => {
        setUrl("/org/acme?b&a");
        router = new Router(config);
        expect(router.getOpenKeys()).toEqual(["a"]);
    });

    it("passes named args to render", () => {
        setUrl("/org/acme?b=item-1");
        router = new Router(config);
        expect(router.getElements().map(e => (e as {props: {children: unknown}}).props.children)).toEqual(["work", "b:item-1"]);
    });

    it("escapes / & and % inside a segment but keeps : @ , readable", () => {
        setUrl("/org/acme");
        router = new Router(config);
        router.open("c", "a/b&c%d", "x:y@z,w");
        expect(window.location.search).toBe("?c=a%2Fb%26c%25d/x:y@z,w");
        router.destroy();
        router = new Router(config);
        expect(router.panel("c")).toEqual(["a/b&c%d", "x:y@z,w"]);
    });

    it("keeps an empty middle segment and trims trailing ones", () => {
        setUrl("/org/acme");
        router = new Router(config);
        router.open("c", "1", "", "tab", "");
        expect(window.location.search).toBe("?c=1//tab");
        expect(router.panel("c")).toEqual(["1", "", "tab"]);
    });

    it("follows the browser's back and forward", () => {
        setUrl("/org/acme");
        router = new Router(config);
        router.open("a");
        setUrl("/org/acme?b=2");
        window.dispatchEvent(new PopStateEvent("popstate"));
        expect(router.getOpenKeys()).toEqual(["b"]);
    });
});

describe("Router segments", () => {
    it("setSegment replaces the slot and drops the deeper ones", () => {
        setUrl("/org/acme?b=1/access/effective");
        router = new Router(config);
        router.setSegment({key: "b", index: 1}, "general");
        expect(window.location.search).toBe("?b=1/general");
    });

    it("setSegment fills the slots before it from `fill`", () => {
        setUrl("/org/acme?b=1");
        router = new Router(config);
        router.setSegment({key: "b", index: 2, fill: ["", "access"]}, "effective");
        expect(window.location.search).toBe("?b=1/access/effective");
    });

    it("setSegment to undefined clears the slot", () => {
        setUrl("/org/acme?b=1/access");
        router = new Router(config);
        router.setSegment({key: "b", index: 1}, undefined);
        expect(window.location.search).toBe("?b=1");
    });
});

describe("Router query params it doesn't own", () => {
    it("keeps them through panel changes, reading the live URL", () => {
        setUrl("/org/acme?a");
        router = new Router(config);
        setUrl("/org/acme?a&grid.name=x%20y");
        router.open("b", "1");
        expect(url()).toBe("/org/acme?a&b=1&grid.name=x%20y");
    });

    it("owns an unregistered key it opened or closed", () => {
        setUrl("/org/acme?marker");
        router = new Router(config);
        router.open("marker");
        expect(url()).toBe("/org/acme?marker");
        router.close("marker");
        expect(url()).toBe("/org/acme");
    });

    it("dropParams removes only the named params, in place, keeping bare keys and segments readable", () => {
        setUrl("/org/acme?a&c=1/x:y&code=abc&state=s1&grid.name=x%20y");
        router = new Router(config);
        const depth = window.history.length;
        router.dropParams("code", "state");
        expect(url()).toBe("/org/acme?a&c=1/x:y&grid.name=x%20y");
        expect(window.history.length).toBe(depth);
    });

    it("reads a stray % as typed instead of failing", () => {
        setUrl("/org/100%25?c=50%/x");
        router = new Router(config);
        expect(router.pageArg("org")).toBe("100%");
        expect(router.panel("c")).toEqual(["50%", "x"]);
    });

    it("drops a panel's declared params when it closes", () => {
        setUrl("/org/acme?oauth&code=abc&state=s1&keep=1");
        router = new Router(config);
        expect(router.param("code")).toBe("abc");
        router.close("oauth");
        expect(url()).toBe("/org/acme?keep=1");
    });
});

describe("queryPairs", () => {
    it("decodes keys and keeps each pair as written, so a URL rebuilt from them stays readable", () => {
        const pairs = queryPairs("?org=o1/repos&a%20b=1&flag");
        expect(pairs.map(p => p.key)).toEqual(["org", "a b", "flag"]);
        expect(pairs.filter(p => p.key !== "a b").map(p => p.raw).join("&")).toBe("org=o1/repos&flag");
    });
});
