import type {ReactNode} from "react";
import "../form/css/loader.css";
import "./Loading.css";

/** The loader bar, centred, with an optional label under it: for an area whose content is still loading. */
export function Loading({label}: {label?: ReactNode}) {
    return <div className="rkLoading" role="status" aria-label={label ? undefined : "Loading"}>
        <div className="loader"/>
        {label}
    </div>;
}
