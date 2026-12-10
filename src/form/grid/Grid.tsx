import {CSSProperties, Fragment, ReactNode, useEffect, useRef, useState} from "react";
import "../css/grid.css"
import {Tracker, TrackerOperation} from "../../EntityTracker";
import {ApiErrors} from "../../ApiError";
import {TipBox} from "../other/TipBox";
import {AsyncState, useAsyncState} from "../../helpers/useAsyncState";
import {FormObject, useAsyncForm} from "../useAsyncForm";
import {VALIDATION_ERROR} from "@grest-ts/schema";
import {Form} from "../Form";
import {useNarrowerThan} from "../../responsive/useResponsive";
import {GridListRows, GridListSlot, GridListToolbar, isEmpty as isEmptyValue, rowHandlers} from "./GridList";
import {ButtonAppearanceContext} from "../buttons/buttonAppearance";
import {queryPairs} from "../../router/Router";
import {ToolTip} from "../../mini/ToolTip";
import {DisclosureIcon} from "../../icons/icons";

type FilterState<Q> = Q & GridQuery;

/** Below this width of its own the grid renders as a list. */
const LIST_BELOW_PX = 600;

export type Props<T extends { id: string | number }, Q> = GridProps<T, Q> & ({
    /** Grid injects `limit`/`orderBy`, and `id` when a tracker asks for one row
     *  back — honour `input.id` or `tracker.update(id)` patches the wrong row.
     *  Return `nextCursor` to page by token instead of offset: Grid sends it back as
     *  `input.cursor` on the next page and treats its absence as the end of the list. */
    load: (input: Q & GridQuery) => Promise<{ rows: T[], nextCursor?: string }>
    rows?: never
    orderBy?: never
    onOrderChange?: never
} | {
    /** Rows the caller holds, such as a live list: each new array shows as it is, with no reload, sorted by the
     *  header the user clicked. Filters are the caller's to apply. */
    rows: T[]
    load?: never
    /** The sort, when the caller keeps it (to outlive a remount, or to sort from elsewhere); each header click
     *  goes to `onOrderChange`. */
    orderBy?: GridOrderBy
    onOrderChange?: (orderBy: GridOrderBy) => void
})

interface GridProps<T extends { id: string | number }, Q> {
    fields: GridField<T>[]
    onData?: (rows: T[]) => void,

    defaultOrderBy?: GridOrderBy;
    defaultFilters?: Partial<Q>;
    filtersForm?: (F: FormObject<Q>) => ReactNode | ReactNode[]
    /** Filter inputs that stay visible in the list layout, where `filtersForm` folds behind a Filters button.
     *  The table renders them in front of `filtersForm`. */
    searchForm?: (F: FormObject<Q>) => ReactNode | ReactNode[]
    summaryForm?: () => ReactNode | ReactNode[]
    tracker?: Tracker<T["id"]>
    rowsPerCall?: number;
    filtersUrlKeyName?: string;
    hideFooter?: boolean;
    /** Compact headers: allows text wrapping and puts sort arrows on a separate line. */
    compact?: boolean;

    /** `auto` renders a list when the grid itself is narrower than 600px, a table otherwise. */
    layout?: "auto" | "table" | "list";
    /** Makes the whole row the tap target; the row's own buttons and links keep their clicks. */
    onRowClick?: (row: T) => void;
    /** More classes on a row: the table's `<tr>`, the list's row. */
    rowClassName?: (row: T) => string | undefined;
    /** Called with the row the pointer enters, then with `undefined` when it leaves it. */
    onRowHover?: (row: T | undefined) => void;
    /** Renders each list-layout row itself instead of placing fields by their `list` hint. */
    listRow?: (row: T, index: number) => ReactNode;
    /** A row's click opens this under it (one at a time), across the table or in the list row; a second click closes
     *  it. `onRowClick` still fires. */
    expand?: (row: T) => ReactNode;
    /** A row's own rows, shown under it while it is open: a row with any opens and closes on click, several at once,
     *  and each level is sorted like the top one. Ids must be unique across levels. `onRowClick` still fires. */
    subRows?: (row: T) => T[] | undefined;
    /** The open rows, when the caller keeps them; each toggle goes to `onOpenRowsChange`. */
    openRows?: ReadonlySet<T["id"]>;
    onOpenRowsChange?: (open: ReadonlySet<T["id"]>) => void;

    /** Alternative blocks/card view renderer. When provided and viewMode is "blocks", renders this instead of the table. */
    blocksView?: (rows: T[]) => ReactNode;
    /** Controls which view to render: "grid" (table) or "blocks" (blocksView). Defaults to "grid". */
    viewMode?: "grid" | "blocks";

    /** When this value changes, the grid resets and reloads. Useful for e.g. company/tenant switching. */
    reloadKey?: any;
}

export interface GridQuery {
    id?: any;
    orderBy?: GridOrderBy
    limit?: [number, number]
    /** Token from the previous load's `nextCursor`. Only set on a load-more call; a first
     *  page never carries one, so `limit[0]` can be ignored when paging by cursor. */
    cursor?: string
}

export interface GridOrderBy {
    field?: string,
    dir?: "asc" | "desc"
}

export interface GridField<T> {
    sortName?: keyof T;
    sortDir?: "asc" | "desc"
    sortOnlyOneWay?: boolean
    width?: number;
    rowSpan?: "sameId" | keyof T | ((row: T, no: number, data: T[]) => number)
    /** Columns this cell takes in the desktop table; the fields it covers aren't rendered for that row. */
    colSpan?: (row: T, no: number, data: T[]) => number
    title?: string | ReactNode | ReactNode[];
    value: keyof T | ((row: T, no: number, data: T[]) => string | ReactNode | ReactNode[]);
    align?: "left" | "center" | "right";
    /** `true` wraps anywhere (`word-break: break-all`); `"words"` keeps words whole and splits only a token that can't fit. */
    wrap?: boolean | "words",
    /** Max cell width in px: content stays on one line, cut with an ellipsis, full value in a tooltip. */
    truncate?: number;
    style?: CSSProperties
    /** Place in the list layout. Untagged fields are `label value` lines (just the value when untitled).
     *  A control as an `actions` or `hide` column's title (an `AddNewButton`) shows in the list toolbar. */
    list?: GridListSlot;
    /** `"hide"` keeps the field out of the table, for a line that only the list layout needs. */
    table?: "hide";
    /** With `subRows`: the cell shows the row's depth, indented under guide lines, after its open/close chevron. */
    tree?: boolean;
}

export function Grid<T extends { id: string | number }, Q>({
                                                                           load,
                                                                           rows,
                                                                           filtersForm,
                                                                           searchForm,
                                                                           summaryForm,
                                                                           onData,
                                                                           filtersUrlKeyName,
                                                                           fields,
                                                                           defaultFilters,
                                                                           defaultOrderBy,
                                                                           rowsPerCall,
                                                                           tracker,
                                                                           hideFooter,
                                                                           compact,
                                                                           layout,
                                                                           onRowClick,
                                                                           rowClassName,
                                                                           onRowHover,
                                                                           listRow,
                                                                           expand,
                                                                           subRows,
                                                                           openRows,
                                                                           onOpenRowsChange,
                                                                           blocksView,
                                                                           viewMode,
                                                                           reloadKey,
                                                                           orderBy,
                                                                           onOrderChange,
                                                                       }: Props<T, Q>) {
    rowsPerCall = rowsPerCall || 100;
    filtersUrlKeyName = filtersUrlKeyName || "grid"
    fields = fields.filter((e) => e !== undefined);

    const [measureRef, narrow] = useNarrowerThan<HTMLDivElement>(LIST_BELOW_PX);
    const listMode = layout === "list" || (layout !== "table" && narrow === true);
    const [filtersOpen, setFiltersOpen] = useState<boolean>();
    const [expanded, setExpanded] = useState<T["id"]>();
    const [ownOpen, setOwnOpen] = useState<ReadonlySet<T["id"]>>(() => new Set());
    const open = openRows ?? ownOpen;
    const expansion = expand && ((row: T) => row.id === expanded ? expand(row) : undefined);

    const sameIdRowSpan = (field: keyof T, row: T, no: number, data: T[]) => {
        let i = 1;
        for (let s = no + 1; s < data.length; s++) {
            if (data[no][field] === data[s][field]) {
                i++;
            } else {
                break;
            }
        }
        return i;
    }

    const containerRef = useRef<any>(null);

    const [filter, setFilter] = useState<FilterState<Q> | undefined>(undefined);
    const [data, setData, dataState] = useAsyncState<T[]>(undefined, {disableErrorAutoHandling: true});

    /** `byCursor` latches once a loader has returned a token, since from then on only the
     *  token can say whether more rows exist — a cursor loader's last page can be full.
     *  `ver` discards an older in-flight load's result — useOnlyLatestResult drops its rows too.
     *  `loading` is set before the re-render that hides Load more, so an observer firing in between is ignored. */
    const pagingRef = useRef<{ byCursor: boolean, hasMore: boolean, loading: boolean, next?: string, ver: number }>({
        byCursor: false,
        hasMore: false,
        loading: false,
        ver: 0,
    });

    const lastRowsRef = useRef<T[] | undefined>(undefined);
    if (data !== undefined) {
        lastRowsRef.current = data;
    }

    /** Keeps the page size, so loaded-more rows stay loaded unless `resetPage`
     *  asks for the first page only. */
    const reload = (resetPage?: boolean) => {
        setData(undefined);
        setFilter((f) => f ? {...f, limit: resetPage ? [0, rowsPerCall] as [number, number] : f.limit} : f);
    }

    // A synchronous updater: no LOADING frame (an async one would flash the spinner row), and it
    // builds on React's queued rows, so two updates answered in one tick both stay. While a load
    // is in flight there are no rows, and the load's are fresher than the patch.
    const patchRow = (id: T["id"], next: T | undefined) => {
        setData((rows: T[] | undefined) => {
            const i = rows?.findIndex((e) => String(e.id) === String(id)) ?? -1;
            if (!rows || i === -1) {
                return rows;
            }
            const copy = [...rows];
            if (next === undefined) {
                copy.splice(i, 1);
            } else {
                copy[i] = next;
            }
            onData?.(copy);
            return copy;
        });
    }

    const [F] = useAsyncForm({
        onSubmit: async (formObj) => {
            setData(undefined);
            setFilter((filter) => {
                const cleaned = {...formObj};
                for (const key in cleaned) {
                    if ((cleaned as any)[key] === null) {
                        delete (cleaned as any)[key];
                    }
                }
                const newFilters = {...cleaned, limit: [0, rowsPerCall], orderBy: filter?.orderBy} as FilterState<Q>;
                updateUrl(filtersUrlKeyName, newFilters)
                return newFilters
            });
        },
        init: async () => {
            const startingFilter = {
                id: undefined as FilterState<Q>["id"],
                orderBy: defaultOrderBy ? {field: defaultOrderBy.field, dir: defaultOrderBy.dir || "asc"} : undefined,
                limit: [0, rowsPerCall] as [number, number],
                ...defaultFilters,
                ...parseFromUrl(filtersUrlKeyName),
            } as FilterState<Q>;
            setFilter(startingFilter);
            setFiltersOpen(hasActiveFilters(startingFilter, defaultFilters));
            return startingFilter;
        }
    }, [])
    useEffect(() => {
        if (!filter || !load) {
            return undefined;
        }
        const wanted = filter.limit![1] - filter.limit![0];
        if (wanted <= (data?.length ?? 0)) {
            return undefined;
        }
        // Builds on this render's rows: every filter change that restarts the list clears them in the same tick.
        const paging = pagingRef.current;
        const ver = ++paging.ver;
        paging.loading = true;
        setData((async () => {
            const rows = [...(data ?? [])];
            try {
                // One call per page, so no call outgrows the server's page cap. A reload restores the rows shown
                // before it page by page; a short page (a server-side filter) ends the run.
                while (true) {
                    const count = Math.min(wanted - rows.length, rowsPerCall!);
                    const res = await load({...filter, limit: [rows.length, count], cursor: rows.length > 0 ? paging.next : undefined} as FilterState<Q>);
                    rows.push(...res.rows);
                    if (ver !== paging.ver) {
                        return rows;
                    }
                    paging.next = res.nextCursor;
                    paging.byCursor = paging.byCursor || res.nextCursor !== undefined;
                    paging.hasMore = paging.byCursor ? res.nextCursor !== undefined : res.rows.length === count;
                    if (!paging.hasMore || res.rows.length < count || rows.length >= wanted) {
                        onData?.(rows);
                        return rows;
                    }
                }
            } catch (e) {
                if (ApiErrors.is(e) && e.type === VALIDATION_ERROR.TYPE) {
                    F.getForm().setValidationErrors(
                        ApiErrors.issuesToFormErrors(ApiErrors.getValidationErrors(e as typeof VALIDATION_ERROR.infer))
                    );
                }
                throw e;
            } finally {
                if (ver === paging.ver) {
                    paging.loading = false;
                }
            }
        })());
    }, [filter]);

    useEffect(() => {
        if (reloadKey === undefined) return;
        reload(true);
    }, [reloadKey]);

    const onTracked = (id: T["id"] | undefined, operation: TrackerOperation) => {
        // RELOAD and CREATE name no row this grid can patch — a reload ping says the set
        // changed, and a new row's position is the server's call. Nor can anything be patched
        // while a load is in flight: its rows replace the patched ones when it lands, and its read
        // may have been issued before the mutation landed, so re-read rather than drop the op.
        if (operation === TrackerOperation.RELOAD || operation === TrackerOperation.CREATE || data === undefined || pagingRef.current.loading) {
            reload();
            return;
        }
        if (operation === TrackerOperation.UPDATE && load) {
            load({...filter, id: id, orderBy: undefined, limit: [0, 1]} as FilterState<Q>)
                .then((res) => {
                    // @TODO Possible can update with outdated version here, if race condition happens.
                    patchRow(id!, res.rows[0]);
                })
                .catch(() => {

                });
        } else if (operation === TrackerOperation.DELETE) {
            patchRow(id!, undefined);
        }
    }

    // Registered once — it must not re-subscribe on every filter change, and its cleanup
    // owns the URL keys — so the listener calls through a ref. It is refreshed during render, not in
    // an effect: effects run after paint, and an op landing in between would see the previous
    // render's closure (rows on screen, but `data` still undefined) and reload instead of patching.
    const onTrackedRef = useRef(onTracked);
    onTrackedRef.current = onTracked;
    useEffect(() => {
        const unregister = tracker?.listen((id, operation) => onTrackedRef.current(id, operation));
        return () => {
            unregister?.();
            cleanUrl(filtersUrlKeyName);
        }
    }, [])

    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                loadMore();
            }
        }, {root: null, rootMargin: '0px', threshold: 1.0});
        if (containerRef.current) {
            observer.observe(containerRef.current);
        }
        return () => {
            if (containerRef.current) {
                observer.unobserve(containerRef.current);
            }
        };
    }, [data, filter, listMode]);

    // Grows from the rows loaded, not the window, so a short page never leaves the window ahead of them.
    const loadMore = () => {
        if (!filter || pagingRef.current.loading || !pagingRef.current.hasMore) {
            return;
        }
        pagingRef.current.loading = true;
        const loaded = data?.length ?? 0;
        setFilter((filter) => {
            if (!filter) return filter;
            const newFilters = {...filter, limit: [filter.limit![0], filter.limit![0] + loaded + rowsPerCall]} as FilterState<Q>;
            updateUrl(filtersUrlKeyName, newFilters)
            return newFilters
        });
    }

    const getValue = (f: GridField<T>, s: number, row: any, data: any[]) => {
        if (typeof f.value === "function") {
            return f.value(row, s, data)
        } else {
            return row[f.value]
        }
    }

    const applySort = (field: string, dir: "asc" | "desc") => {
        onOrderChange?.({field, dir});
        setData(undefined);
        setFilter((filter) => {
            const newFilters = {...filter, limit: [0, rowsPerCall], orderBy: {field, dir}} as FilterState<Q>;
            updateUrl(filtersUrlKeyName, newFilters)
            return newFilters;
        });
    }

    if (!filter) {
        return <div className="rkGrid" ref={measureRef}/>
    }

    /* ── Footer status rows (shared between table and card modes) ── */

    const isEmpty = rows ? rows.length === 0 : dataState.state === AsyncState.OK && data && data.length === 0;
    const loadingState = !rows && (dataState.state === AsyncState.LOADING || dataState.state === AsyncState.INIT);
    // Keep the previous rows on screen during a reload (filter/sort change) so the table
    // doesn't collapse to a loader and reflow. Only the first load (no prior rows) shows the loader.
    const reloading = loadingState && data === undefined && lastRowsRef.current !== undefined;
    const order = orderBy ?? filter.orderBy;
    const displayData = rows ? sortRows(rows, order) : data !== undefined ? data : (reloading ? lastRowsRef.current : undefined);
    const tree = subRows && displayData && flattenTree(displayData, order, subRows, open);
    const shownRows = tree ? tree.rows : displayData;
    const metaOf = (row: T) => tree?.meta.get(row.id);
    // Open rows the caller keeps without a handler stay as given, like a controlled input without onChange.
    const toggles = (row: T) => (!openRows || !!onOpenRowsChange) && metaOf(row)?.open !== undefined;
    const clickable = (row: T) => !!(onRowClick || expand || toggles(row));
    const rowClick = (row: T) => {
        if (toggles(row)) {
            const next = new Set(open);
            if (!next.delete(row.id)) next.add(row.id);
            setOwnOpen(next);
            onOpenRowsChange?.(next);
        }
        if (expand) setExpanded(id => id === row.id ? undefined : row.id);
        onRowClick?.(row);
    };
    const treeCell = (f: GridField<T>, row: T, value: ReactNode) => {
        const meta = f.tree && metaOf(row);
        if (!meta) return value;
        return <span className="gridTreeCell" style={{"--grid-tree-depth": meta.depth} as CSSProperties}>
            {Array.from({length: meta.depth}, (_, d) => <i key={d} className="gridTreeGuide" style={{"--grid-tree-level": d} as CSSProperties}/>)}
            <span className="gridTreeChevron" aria-hidden="true">{meta.open !== undefined && <DisclosureIcon open={meta.open}/>}</span>
            {value}
        </span>;
    };
    const isLoading = loadingState && !reloading;
    // Both read the last completed load's verdict, and the footer counts displayData (current
    // rows, or the previous rows during a reload), so the "Load more" row and the "No more rows"
    // footer stay put instead of vanishing and reflowing the table on every reload.
    const moreRows = pagingRef.current.hasMore;
    const hasMore = !isLoading && !dataState.error && moreRows;
    const showFooter = !hideFooter && !isLoading && !dataState.error && !!displayData && displayData.length > 0 && !moreRows;
    const isValidationError = dataState.state === AsyncState.ERROR && dataState.error && dataState.error.type === VALIDATION_ERROR.TYPE;
    const isOtherError = dataState.state === AsyncState.ERROR && dataState.error && dataState.error.type !== VALIDATION_ERROR.TYPE;

    // F also carries the grid's own limit/orderBy; the form callbacks only see the caller's filters.
    const filterF = F as unknown as FormObject<Q>;
    const filtersActive = hasActiveFilters(filter, defaultFilters);
    const showFilters = !!(listMode ? filtersForm && filtersOpen : filtersForm || searchForm);

    /* ── Render ────────────────────────────────────────────────── */

    const tableFields = fields.filter(f => f.table !== "hide");
    const rowSpanCounts: number[] = new Array(tableFields.length).fill(1);
    return <div className={"rkGrid" + (listMode ? " rkGridList" : "")} ref={measureRef}>
        {listMode && searchForm && <div className="area gridFilters gridListSearch">
            <Form prop={F}>
                <div>{searchForm(filterF)}</div>
            </Form>
        </div>}
        {listMode && <GridListToolbar fields={fields} orderBy={order} onSort={applySort}
                                      filters={filtersForm && {open: showFilters, active: filtersActive, toggle: () => setFiltersOpen(!showFilters)}}/>}
        {showFilters && <div className="area gridFilters" style={{zIndex: 1}}>
            <Form prop={F}>
                <div>
                    {!listMode && searchForm?.(filterF)}
                    {filtersForm?.(filterF)}
                </div>
            </Form>
        </div>}
        {summaryForm && <div className="area" style={{zIndex: 1}}>
            {summaryForm()}
        </div>}

        <ButtonAppearanceContext.Provider value="outline">
        {viewMode === "blocks" && blocksView ? <>
            {displayData && displayData.length > 0 && <div className={"gridReloadWrap" + (reloading ? " gridReloading" : "")}>{blocksView(displayData)}</div>}
            {hasMore && <div className="area"><button type="button" onClick={loadMore} ref={containerRef} className="gridListLoadMore">Load more</button></div>}
            {isEmpty && <div className="area"><TipBox intent="default">No entries found!</TipBox></div>}
            {isLoading && <div className="area"><div className="gridListLoading"><div className="loader"></div></div></div>}
            {isValidationError && <div className="area"><TipBox intent="warning" iconLetter="!">Check filters, some of the filters are invalid!</TipBox></div>}
            {isOtherError && <div className="area"><TipBox intent="danger" iconLetter="!">{ApiErrors.getDisplayMessage(dataState.error!)}</TipBox></div>}
        </> : listMode ? (
            <div className="area gridListArea">
                {reloading && <div className="gridReloadBar"/>}
                {shownRows && shownRows.length > 0 && <div className={reloading ? "gridReloading" : undefined}>
                    <GridListRows fields={fields} rows={shownRows} onRowClick={rowClick} clickable={clickable} rowClassName={rowClassName} onRowHover={onRowHover} listRow={listRow} expansion={expansion}
                                  cell={(f, row, i) => treeCell(f, row, getValue(f, i, row, shownRows))}/>
                </div>}
                {hasMore && <button type="button" onClick={loadMore} ref={containerRef} className="gridListLoadMore">Load more</button>}
                {isEmpty && <div className="gridListState"><TipBox intent="default">No entries found!</TipBox></div>}
                {isLoading && <div className="gridListLoading"><div className="loader"></div></div>}
                {showFooter && <div className="gridListFooter">No more rows. Found {displayData.length} row(s)!</div>}
                {isValidationError && <div className="gridListState"><TipBox intent="warning" iconLetter="!">Check filters, some of the filters are invalid!</TipBox></div>}
                {isOtherError && <div className="gridListState"><TipBox intent="danger" iconLetter="!">{ApiErrors.getDisplayMessage(dataState.error!)}</TipBox></div>}
            </div>
        ) : (
            /* ── Desktop: table view ───────────────────────────── */
            <div className="area">
                {reloading && <div className="gridReloadBar"/>}
                <table className={"list grid" + (reloading ? " gridReloading" : "")}>
                    <tbody>
                    <tr>
                        {tableFields.map((f, s) => {
                            let onClick: (() => void) | undefined = undefined;
                            const isSortable = !!f.sortName;
                            if (isSortable) {
                                onClick = () => {
                                    const newOrderBy = {field: order?.field, dir: order?.dir}
                                    if (order?.field === f.sortName) {
                                        newOrderBy.dir = f.sortOnlyOneWay ? (f.sortDir || "asc") : (newOrderBy.dir === "asc" ? "desc" : "asc")
                                    } else {
                                        newOrderBy.field = f.sortName as string;
                                        newOrderBy.dir = f.sortDir || "asc";
                                    }
                                    applySort(newOrderBy.field!, newOrderBy.dir!);
                                }
                            }
                            const props: any = {width: f.width, style: {textAlign: f.align, ...compact && {whiteSpace: "normal"}}};
                            return <th key={s} {...props} onClick={onClick} className={"normal "+(isSortable ? "sort" : "") + (isSortable && f.sortName === order?.field ? " sorted" : "")}>{f.title || ""}
                                {isSortable && <>{compact && <br/>}<span className={"gridArrow " + (f.sortName === order?.field ? "" : "gridArrowNeutral")}>
                            {f.sortName === order?.field ? (order?.dir === "asc" ? <>&#8595;</> : <>&#8593;</>) : <>&#8693;</>}
                        </span></>}
                            </th>
                        })}
                    </tr>
                    {shownRows?.map((row: any, i) => {
                        let colSpanSkip = 0;
                        const more = expansion?.(row);
                        const click = clickable(row);
                        return <Fragment key={i}><tr className={[click && "gridRowClickable", rowClassName?.(row)].filter(Boolean).join(" ") || undefined}
                                                     aria-expanded={metaOf(row)?.open}
                                                     {...click && {tabIndex: 0, ...rowHandlers(rowClick, row)}}
                                                     {...onRowHover && {onMouseEnter: () => onRowHover(row), onMouseLeave: () => onRowHover(undefined)}}>{tableFields.map((f, s) => {
                            if (rowSpanCounts[s] > 1) {
                                rowSpanCounts[s]--;
                                return undefined;
                            }
                            if (colSpanSkip > 0) {
                                colSpanSkip--;
                                return undefined;
                            }
                            let rowSpan: ((a: any, b: any, c: any) => number) | undefined = undefined;
                            if (f.rowSpan === "sameId") {
                                rowSpan = (a: any, b: any, c: any) => sameIdRowSpan("id", a, b, c);
                            } else if (typeof f.rowSpan === "string") {
                                rowSpan = (a: any, b: any, c: any) => sameIdRowSpan(f.rowSpan as any, a, b, c);
                            } else {
                                rowSpan = f.rowSpan as any;
                            }
                            const rowSpanValue = rowSpan?.(row, i, shownRows);
                            if (rowSpanValue !== undefined && rowSpanValue > 1) {
                                rowSpanCounts[s] = rowSpanValue;
                            }

                            const colSpanValue = f.colSpan?.(row, i, shownRows);
                            if (colSpanValue !== undefined && colSpanValue > 1) colSpanSkip = colSpanValue - 1;

                            const style: CSSProperties = {whiteSpace: f.wrap ? "normal" : "nowrap", ...f.style}
                            const value = getValue(f, i, row, shownRows);
                            const shown = f.truncate ? <ToolTip message={value} anchor="target" overflowOnly display="block" className="gridTruncate" style={{maxWidth: f.truncate}}>{value}</ToolTip> : value;
                            const className = [f.wrap === "words" && "gridWrapWords", f.tree && tree && "gridTreeTd"].filter(Boolean).join(" ") || undefined;
                            return <td key={s} rowSpan={rowSpanValue} colSpan={colSpanValue} align={f.align} style={style} className={className}>
                                {treeCell(f, row, shown)}
                            </td>
                        })}</tr>
                        {more !== undefined && <tr className="gridExpandedRow"><td colSpan={tableFields.length}>{more}</td></tr>}
                        </Fragment>
                    })}
                    {hasMore && <tr>
                        <td colSpan={tableFields.length + 1} onClick={loadMore} ref={containerRef} className="lastRow">Load more</td>
                    </tr>}
                    {isEmpty && <tr>
                        <td colSpan={tableFields.length + 1}><TipBox intent="default">No entries found!</TipBox></td>
                    </tr>}
                    {isLoading && <tr>
                        <td colSpan={tableFields.length + 1} className="loadingRows">
                            <div className="loader"></div>
                        </td>
                    </tr>}
                    {showFooter && <tr>
                        <td colSpan={tableFields.length + 1} className="noMoreRows">No more rows. Found {displayData.length} row(s)!</td>
                    </tr>}
                    {isValidationError && <tr>
                        <td colSpan={tableFields.length + 1}><TipBox intent="warning" iconLetter="!">Check filters, some of the filters are invalid!</TipBox></td>
                    </tr>}
                    {isOtherError && <tr>
                        <td colSpan={tableFields.length + 1}><TipBox intent="danger" iconLetter="!">{ApiErrors.getDisplayMessage(dataState.error!)}</TipBox></td>
                    </tr>}
                    </tbody>
                </table>
            </div>
        )}
        </ButtonAppearanceContext.Provider>
    </div>
}

/** The rows with each open row's sub rows under it, each level sorted, and every row's depth; `open` is set on a row
 *  that has sub rows. The top level keeps its order: it is already sorted, by the grid or by the loader. */
function flattenTree<T extends { id: string | number }>(top: T[], orderBy: GridOrderBy | undefined, subRows: (row: T) => T[] | undefined,
                                                        open: ReadonlySet<T["id"]>) {
    const rows: T[] = [];
    const meta = new Map<T["id"], { depth: number, open?: boolean }>();
    const add = (level: T[], depth: number) => {
        for (const row of level) {
            const sub = subRows(row);
            const isOpen = sub && sub.length > 0 ? open.has(row.id) : undefined;
            rows.push(row);
            meta.set(row.id, {depth, open: isOpen});
            if (sub && isOpen) add(sortRows(sub, orderBy), depth + 1);
        }
    };
    add(top, 0);
    return {rows, meta};
}

/** Numbers by value, the rest as text with digits by value; an empty value goes last either way. */
export function sortRows<T>(rows: T[], orderBy: GridOrderBy | undefined): T[] {
    const field = orderBy?.field as keyof T | undefined;
    if (field === undefined) return rows;
    const sign = orderBy?.dir === "desc" ? -1 : 1;
    const blank = (v: unknown) => v === undefined || v === null || v === "";
    return [...rows].sort((a, b) => {
        const x = a[field], y = b[field];
        if (blank(x) || blank(y)) return Number(blank(x)) - Number(blank(y));
        return sign * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, {numeric: true}));
    });
}

function hasActiveFilters(filter: GridQuery, defaults: object | undefined): boolean {
    const text = (v: unknown) => isEmptyValue(v) ? "" : String(v);
    return Object.entries(filter).some(([k, v]) => !["id", "orderBy", "limit", "cursor"].includes(k)
        && text(v) !== text((defaults as Record<string, unknown> | undefined)?.[k]));
}

function parseFromUrl(urlKey: string): Partial<GridQuery> {
    const url = new URL(window.location.href);
    const filters: Partial<GridQuery> & Record<string, unknown> = {};
    url.searchParams.forEach((value, name) => {
        const namePart = name.split(".");
        if (namePart.length === 2 && namePart[0] === urlKey) {
            if (namePart[1] === "orderBy") {
                const val = value.split("-");
                if (val[0] !== "undefined") {
                    filters.orderBy = {field: val[0], dir: val[1] as GridOrderBy["dir"]};
                }
            } else if (namePart[1] === "limit") {
                const val = value.split("-");
                filters.limit = [Number(val[0]), Number(val[1])];
            } else {
                filters[namePart[1]] = value
            }
        }
    })
    return filters;
}

function updateUrl(urlKey: string, filter: GridQuery): void {
    const values: [string, string][] = [];
    for (const k in filter) {
        const val = (filter as Record<string, unknown>)[k];
        if (val) {
            const arg = urlKey + "." + k + "";
            if (k === "orderBy") {
                const ob = val as GridOrderBy;
                values.push([arg, ob.field + "-" + ob.dir])
            } else if (k === "limit") {
                const lim = val as [number, number];
                values.push([arg, lim[0] + "-" + lim[1]])
            } else {
                values.push([arg, String(val)]);
            }
        }
    }
    rewriteQuery(urlKey, values);
}

function cleanUrl(urlKey: string) {
    rewriteQuery(urlKey, []);
}

/** Replaces the grid's own `<urlKey>.<field>` params, keeping the rest as raw pairs: re-serializing it all would
 *  rewrite the router's bare panel keys and `/` segments. */
function rewriteQuery(urlKey: string, add: [string, string][]) {
    const pairs = queryPairs(window.location.search).filter(({key}) => !key.startsWith(urlKey + ".")).map(p => p.raw);
    for (const [name, value] of add) pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
    const url = window.location.pathname + (pairs.length ? "?" + pairs.join("&") : "") + window.location.hash;
    window.history.replaceState({path: url}, "", url);
}
