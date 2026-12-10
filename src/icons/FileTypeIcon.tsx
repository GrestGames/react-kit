/** Each file type's colour, by extension, or by the whole lower-cased name for files without one (`dockerfile`). */
const FILE_TYPE_COLORS: Readonly<Record<string, string>> = {
    ts: "#3178c6", tsx: "#3178c6",
    js: "#f0db4f", jsx: "#f0db4f", mjs: "#f0db4f", cjs: "#f0db4f",
    json: "#5d9b3a",
    css: "#563d7c", scss: "#cd6799", less: "#1d365d", sass: "#cd6799",
    html: "#e34c26", htm: "#e34c26",
    py: "#3572a5",
    md: "#083fa1", mdx: "#083fa1",
    rs: "#dea584",
    go: "#00add8",
    java: "#b07219",
    sh: "#89e051", bash: "#89e051", zsh: "#89e051",
    yml: "#cb171e", yaml: "#cb171e",
    toml: "#9c4221",
    sql: "#e38c00",
    xml: "#0060ac", svg: "#ffb13b",
    dockerfile: "#384d54",
    png: "#a074c4", jpg: "#a074c4", jpeg: "#a074c4", gif: "#a074c4", webp: "#a074c4", ico: "#a074c4",
    txt: "#9ca3af",
    lock: "#9ca3af",
    env: "#ecd53f",
};

const OTHER = "#9ca3af";

interface FileTypeIconProps {
    /** The file's or folder's name; a file's extension picks its colour. */
    name: string;
    folder?: boolean;
    /** A folder's: drawn open. */
    open?: boolean;
    /** Default `1em`: the text's size. */
    size?: number | string;
}

/** A file in its type's colour, or a folder: for file trees and lists. */
export function FileTypeIcon({name, folder, open, size = "1em"}: FileTypeIconProps) {
    if (folder) {
        const fill = open ? "#dcb67a" : "#e8c874";
        return <svg className="rkIcon" width={size} height={size} viewBox="0 0 16 16" aria-hidden>
            {open
                ? <path d="M1.5 14h12L15 6H3.5L1.5 4V14z" fill={fill} stroke="#b8963e" strokeWidth="0.8"/>
                : <path d="M1 3.5h5l1.5 1.5H14v9H1V3.5z" fill={fill} stroke="#b8963e" strokeWidth="0.8"/>}
        </svg>;
    }
    const color = fileTypeColor(name);
    return <svg className="rkIcon" width={size} height={size} viewBox="0 0 16 16" aria-hidden>
        <path d="M3 1.5h6.5L13 5v9.5H3z" fill={color} opacity="0.12"/>
        <path d="M3 1.5h6.5L13 5v9.5H3z" stroke={color} strokeWidth="0.8" fill="none"/>
        <path d="M9.5 1.5V5H13" stroke={color} strokeWidth="0.8" fill="none"/>
    </svg>;
}

function fileTypeColor(name: string): string {
    const lower = name.toLowerCase();
    const dot = lower.lastIndexOf(".");
    return FILE_TYPE_COLORS[dot >= 0 ? lower.slice(dot + 1) : lower] ?? OTHER;
}
