import {PropsWithChildren, useEffect} from "react";

export function MyPage({children}: PropsWithChildren<{}>) {
    return <div className="page">{children}</div>
}

export function useDisableMainPage() {
    return useEffect(() => {
        disableMainArea();
        return () => {
            enableMainArea();
        }
    }, [])
}

let noOfDisables = 0;
let lastScrollPos: number;

export function disableMainArea() {
    noOfDisables++;
    // Only the first lock saves the position: by the second the page is already scrolled to 0.
    if (noOfDisables > 1) return;
    lastScrollPos = window.scrollY;
    window.scroll({top: 0})
    const page = document.getElementsByClassName("main") as HTMLCollectionOf<HTMLDivElement>
    document.body.style.overflow = "hidden";
    // Tracks the viewport: a pixel snapshot goes stale when the window shrinks with a panel open, adding a page scrollbar.
    document.body.style.height = "100dvh";
    for (let i = 0; i < page.length; i++) {
        page[i].style.position = "relative";
        page[i].style.top = (-lastScrollPos) + "px";
    }
}

export function enableMainArea() {
    noOfDisables--;
    if (noOfDisables <= 0) {
        noOfDisables = 0;
        const page = document.getElementsByClassName("main") as HTMLCollectionOf<HTMLDivElement>
        document.body.style.overflow = "";
        document.body.style.height = "";
        for (let i = 0; i < page.length; i++) {
            page[i].style.position = "";
            page[i].style.top = "";
        }
        window.scroll({top: lastScrollPos})
    }
}