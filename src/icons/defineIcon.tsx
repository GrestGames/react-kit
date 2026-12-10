import {forwardRef} from "react";
import {flushSync} from "react-dom";
import {createRoot} from "react-dom/client";
import {createLucideIcon, type IconNode, type LucideIcon, type LucideProps} from "lucide-react";
import "./icons.css";

export type {IconNode};
/** An icon component: `size` (px or any CSS length, default `1em`), `color` (default `currentColor`), `strokeWidth`. */
export type IconType = LucideIcon;
export type IconProps = LucideProps;

/** Fixed sizes, for an icon that shouldn't follow the text around it. */
export const ICON_SIZE = {
    small: 12,
    row: 14,
    button: 16,
    large: 20,
} as const;

/** `Lucide`, sized to the text around it by default, so it sits in a line where a glyph would. */
export function defineIcon(Lucide: LucideIcon, className = "rkIcon"): IconType {
    const Icon = forwardRef<SVGSVGElement, LucideProps>(({size = "1em", className: extra, ...props}, ref) =>
        <Lucide ref={ref} size={size} className={extra ? `${className} ${extra}` : className} {...props}/>,
    );
    Icon.displayName = Lucide.displayName;
    return Icon;
}

/** An icon drawn from lucide's shape data, e.g. the `lucide` package's (`import {Server} from "lucide"`). */
export function iconFromNode(name: string, node: IconNode): IconType {
    // lucide-react renders the shapes as a child array, and the vanilla package's data has no React keys.
    return defineIcon(createLucideIcon(name, node.map(([tag, attrs], i) => [tag, {key: String(i), ...attrs}])));
}

/** `Icon` as standalone SVG markup, for a consumer that isn't React: a web component, a CSS mask. Call it outside
 *  React's own work (not in a render or an effect): it renders synchronously, which React refuses there. */
export function iconMarkup(Icon: IconType, props?: IconProps): string {
    const host = document.createElement("div");
    const root = createRoot(host);
    flushSync(() => root.render(<Icon {...props}/>));
    const markup = host.innerHTML;
    root.unmount();
    if (!markup) throw new Error("iconMarkup can't render inside React's own work (a render or an effect)");
    return markup;
}
