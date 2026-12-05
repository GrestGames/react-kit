import React, {CSSProperties, ReactNode, useEffect} from "react";
import "./Panel.css"
import {useDisableMainPage} from "../MyPage";

export interface Props {
    title?: string;
    /** Drawn left of the title; sized by the caller. */
    icon?: ReactNode;
    /** What the title names (e.g. "Workspace"), shown as a small label above it. */
    kind?: string;
    subTitle?: string;
    width?: string | number,
    children: ReactNode | ReactNode[],
    onClose?: () => void;
    titleId?: string;
    onClickTitle?: () => void
    zIndex?: number | string,
    style?: CSSProperties,
    className?: string
}

export function Panel({children, title, icon, kind, subTitle, width, zIndex, style, className, onClose, onClickTitle, titleId}: Props) {
    const [isDrawnOnce, setIsDrawnOnce] = React.useState(false);
    useEffect(() => {
        setTimeout(() => {
            setIsDrawnOnce(true);
        }, 10)
    }, [])

    useDisableMainPage();

    return <div className={"panel" + (isDrawnOnce ? " " : " panelInit") + (className ? " " + className : "")} style={{width: width, zIndex: zIndex || 100, ...style}}>

        <div className="panelTop">
            {title && <div
                className={"panelTitleArea" + (icon || kind ? " panelTitleRich" : "")}
                onClick={onClickTitle}
                style={{cursor: onClickTitle ? "pointer" : undefined}}
            >
                {icon && <span className="panelTitleIcon">{icon}</span>}
                <div className="panelTitleText">
                    {kind && <span id={titleId && kindLabelId(titleId)} className="panelTitleKind">{kind}</span>}
                    <span id={titleId} className="panelTitle">{title}</span>
                    {subTitle && <span className="panelSubTitle">{subTitle}</span>}
                </div>
            </div>}

            {onClose && <button type="button" className="closeButton" aria-label="Close" onClick={onClose}>X</button>}
        </div>

        <div className="panelInner" style={{width: "100%", height: "100%"}}>
            {children}
        </div>
    </div>
}
export const kindLabelId = (titleId: string) => `${titleId}-kind`;
