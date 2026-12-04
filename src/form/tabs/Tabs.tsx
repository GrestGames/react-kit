import {Fragment, KeyboardEvent, ReactNode, useEffect, useId, useLayoutEffect, useRef, useState} from "react";
import {RouteSlotContext, useRouter, useRouteSlot, type RouteSlot} from "../../router";
import {useIsMobile} from "../../responsive/useResponsive";
import {IconButton} from "../buttons/IconButton";
import "./Tabs.css"

/** The side layout gets a filter box above this many visible tabs. */
const SEARCH_FROM = 15;

/** Inside a router panel the selection is the panel's next URL segment (`?user=id/tab/nestedTab`);
 *  elsewhere it's local state. */
export interface Props {
    tabs: Tab[]
    defaultTab?: string;
    /** Its own URL param instead: `<panel>.<urlKey>` inside a panel (dropped when it closes), `urlKey` elsewhere. For
     *  Tabs side by side in one panel, which would otherwise share a segment, or for a page's Tabs to deep-link. */
    urlKey?: string;
    /** "side": a compact left nav with `group` headings and the selected tab's title above its body.
     *  On mobile it drills down instead: the nav full-width until a tab is picked, then that tab with a back row. */
    layout?: "top" | "side";
}

export interface Tab {
    urlKey: string;
    title: string;
    /** Shown before the title; sized by the caller (16px suits the side layout). */
    icon?: ReactNode;
    isVisible?: boolean
    /** Side layout: heading over consecutive tabs with the same group. */
    group?: string;
    /** Red title; in the side layout it is pinned to the bottom of the nav. */
    danger?: boolean;
    /** Side layout: shown at the right end of the selected tab's title line. */
    actions?: () => ReactNode;
    body: () => ReactNode | ReactNode[];
}

export function Tabs({tabs, defaultTab = "", layout = "top", urlKey}: Props) {
    const {router} = useRouter();
    const slot = useRouteSlot();
    const [localTab, setLocalTab] = useState<string>();
    const [ready, setReady] = useState(false);
    const [filter, setFilter] = useState("");
    const baseId = useId();
    const isMobile = useIsMobile();
    const areaRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    // The section opened from the mobile list and the history depth it was pushed at:
    // Back pops that entry (if still on top) and refocuses the section's row.
    const openedFrom = useRef<{key: string, depth: number} | undefined>(undefined);

    const tabsMap = new Map<string, Tab>();
    tabs.forEach((tab) => {
        if (tab) {
            if (tab.isVisible === undefined) {
                tab.isVisible = true;
            }
            tabsMap.set(tab.urlKey, tab);
        }
    })

    const param = urlKey === undefined ? undefined : slot ? `${slot.key}.${urlKey}` : urlKey;
    const place = param ?? (slot && `${slot.key}/${slot.index}`);
    useEffect(() => place === undefined ? undefined : router.claim(place), [router, place]);
    const urlTab = param !== undefined ? router.param(param) : slot ? router.segment(slot) : localTab;
    const setTab = (key: string | undefined) => {
        const value = key || undefined;
        if (param !== undefined) router.setParam(param, value);
        else if (slot) router.setSegment(slot, value);
        else setLocalTab(value);
    };
    const selectedTab = urlTab || defaultTab;
    const side = layout === "side"
    const drill = side && isMobile
    // The url param, not `selectedTab`: on mobile the default tab must not hide the section list.
    const drilled = drill && !!urlTab && tabsMap.has(urlTab)

    useEffect(() => {
        setReady(true)
    }, [selectedTab]);

    useEffect(() => {
        if (!openedFrom.current) return;
        if (drilled) {
            areaRef.current?.scrollIntoView({block: "start"});
        } else {
            if (drill) document.getElementById(tabId(openedFrom.current.key))?.focus();
            openedFrom.current = undefined;
        }
    }, [drilled]);

    const selectTab = (key: string) => {
        if (selectedTab === key) {
            return;
        }
        setReady(false);
        setTab(key);
    }
    const openSection = (key: string) => {
        setTab(key);
        openedFrom.current = {key, depth: window.history.length};
    }
    const back = () => {
        const opened = openedFrom.current
        if (opened && opened.key === urlTab && opened.depth === window.history.length) window.history.back();
        else setTab(undefined);
    }
    const pick = drill ? openSection : selectTab

    function getTabBody() {
        try {
            let tab = tabsMap.get(defaultTab);
            if (tabsMap.has(selectedTab)) {
                tab = tabsMap.get(selectedTab);
            }
            return tab?.body()
        } catch (e) {
            console.error(e);
            return <></>
        }
    }

    const current = tabsMap.has(selectedTab) ? selectedTab : defaultTab
    useLayoutEffect(() => {
        if (side && !drill && contentRef.current) contentRef.current.scrollTop = 0;
    }, [current, side, drill]);

    const visible = tabs.filter(t => t && t.isVisible)
    const needle = side && visible.length > SEARCH_FROM ? filter.trim().toLowerCase() : ""
    const shown = needle ? visible.filter(t => t.title.toLowerCase().includes(needle) || t.group?.toLowerCase().includes(needle)) : visible
    const main = side ? shown.filter(t => !t.danger) : shown
    const danger = side ? shown.filter(t => t.danger) : []
    const order = [...main, ...danger]
    const tabId = (key: string) => `${baseId}-tab-${key}`
    const focusKey = order.some(t => t.urlKey === current) ? current : order[0]?.urlKey

    const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
        const i = order.findIndex(t => t.urlKey === current)
        const prev = side ? "ArrowUp" : "ArrowLeft", next = side ? "ArrowDown" : "ArrowRight"
        const to = e.key === prev ? order[(i - 1 + order.length) % order.length]
            : e.key === next ? order[(i + 1) % order.length]
            : e.key === "Home" ? order[0]
            : e.key === "End" ? order[order.length - 1]
            : undefined
        if (!to || !(e.target as HTMLElement).matches("[role=tab]")) return
        e.preventDefault()
        selectTab(to.urlKey)
        document.getElementById(tabId(to.urlKey))?.focus()
    }

    const tabItem = (val: Tab) => {
        const selected = val.urlKey === current && !drill
        const tabProps = drill ? {} : {role: "tab", "aria-selected": selected, "aria-controls": `${baseId}-panel`, tabIndex: val.urlKey === focusKey ? 0 : -1}
        return <button key={"tab-" + val.urlKey} type="button" id={tabId(val.urlKey)} {...tabProps}
                       className={"tab" + (selected ? " tabSelected" : "") + (val.danger ? " tabDanger" : "")}
                       onClick={() => pick(val.urlKey)}>
            {val.icon && <span className="tabIcon" aria-hidden>{val.icon}</span>}
            <span className="tabLabel">{val.title}</span>
        </button>
    }
    const currentTab = tabsMap.get(current)
    // Keyed Tabs take no segment, so Tabs nested in them use the one this would have.
    const nestedSlot: RouteSlot | undefined = slot && (param !== undefined ? slot
        : {key: slot.key, index: slot.index + 1, fill: withAt(slot.fill, slot.index, current)})
    const listProps = drill ? {} : {role: "tablist", "aria-orientation": "vertical" as const, onKeyDown}
    const body = <div ref={contentRef} id={`${baseId}-panel`} role={drilled ? "region" : "tabpanel"} aria-labelledby={drilled ? `${baseId}-title` : tabId(current)}
                      className={(ready ? "tabsContentLoaded" : "tabsContentInit") + " tabsContent"}>
        {side && <div className="tabsTitleRow">
            {drilled && <IconButton icon="‹" title="Back" size={22} className="tabsBack" onClick={back}/>}
            <h2 id={`${baseId}-title`} className="tabsTitle">{currentTab?.title}</h2>
            <div className="tabsTitleActions">{currentTab?.actions?.()}</div>
        </div>}
        <RouteSlotContext.Provider value={nestedSlot}>{getTabBody()}</RouteSlotContext.Provider>
    </div>

    if (side) {
        if (drilled) {
            return <div ref={areaRef} className="tabsArea tabsSide tabsDrill">{body}</div>
        }
        return <div className={"tabsArea tabsSide" + (drill ? " tabsDrill" : "")}>
            <nav className="tabsMenu">
                {visible.length > SEARCH_FROM && <input className="tabsFilter" type="search" placeholder="Filter" aria-label="Filter sections"
                                                        value={filter} onChange={e => setFilter(e.target.value)}
                                                        onKeyDown={e => { if (e.key === "Enter" && order[0]) { e.preventDefault(); pick(order[0].urlKey) } }}/>}
                <div className="tabsList" {...listProps}>
                    {main.map((t, i) => <Fragment key={"tab-" + t.urlKey}>
                        {t.group && t.group !== main[i - 1]?.group && <div className="tabsGroup" role="presentation">{t.group}</div>}
                        {tabItem(t)}
                    </Fragment>)}
                    {danger.length > 0 && <div className="tabsSpacer" role="presentation"/>}
                    {danger.map(tabItem)}
                </div>
            </nav>
            {!drill && body}
        </div>
    }

    return <div className="tabsArea">
        <div className="tabsMenu" role="tablist" onKeyDown={onKeyDown}>
            {visible.map(tabItem)}
        </div>
        {body}
    </div>

}

function withAt(fill: readonly string[] = [], index: number, value: string): string[] {
    const out = [...fill];
    while (out.length < index) out.push("");
    out[index] = value;
    return out;
}
