import {
    Archive, ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpDown, Ban, Check, ChevronDown,
    ChevronLeft, ChevronRight, ChevronUp, Circle, CircleHelp, Clock, Code, Columns2, Copy, Dot, Download, Ellipsis,
    ExternalLink, Eye, FileText, Hourglass, Inbox, Info, LoaderCircle, Lock, LockOpen, LogIn, Mail, Maximize2, Mic,
    Minus, OctagonX, Paperclip, Pencil, Play, Plus, Power, RefreshCw, RotateCw, Rows2, ScrollText, Search, Settings2,
    Square, Table2, Trash2, TriangleAlert, WrapText, X,
} from "lucide-react";
import {defineIcon, type IconProps} from "./defineIcon";

// What each is for, not what it looks like: a new use picks by meaning, and a shape changes in one place.
export const AddIcon = /*#__PURE__*/ defineIcon(Plus);
/** Attach a file, e.g. to a message. */
export const AttachIcon = /*#__PURE__*/ defineIcon(Paperclip);
export const ArchiveIcon = /*#__PURE__*/ defineIcon(Archive);
export const CheckIcon = /*#__PURE__*/ defineIcon(Check);
export const ClockIcon = /*#__PURE__*/ defineIcon(Clock);
export const CloseIcon = /*#__PURE__*/ defineIcon(X);
/** Side by side: split into columns, a two-column view. */
export const ColumnsIcon = /*#__PURE__*/ defineIcon(Columns2);
export const CopyIcon = /*#__PURE__*/ defineIcon(Copy);
export const DeleteIcon = /*#__PURE__*/ defineIcon(Trash2);
export const DocumentIcon = /*#__PURE__*/ defineIcon(FileText);
export const DownloadIcon = /*#__PURE__*/ defineIcon(Download);
/** A small filled mark, for a row that has no icon of its own. */
export const DotIcon = /*#__PURE__*/ defineIcon(Dot);
export const EditIcon = /*#__PURE__*/ defineIcon(Pencil);
export const ErrorIcon = /*#__PURE__*/ defineIcon(OctagonX);
export const ExternalLinkIcon = /*#__PURE__*/ defineIcon(ExternalLink);
export const HelpIcon = /*#__PURE__*/ defineIcon(CircleHelp);
export const InboxIcon = /*#__PURE__*/ defineIcon(Inbox);
export const InfoIcon = /*#__PURE__*/ defineIcon(Info);
export const LockIcon = /*#__PURE__*/ defineIcon(Lock);
export const LogsIcon = /*#__PURE__*/ defineIcon(ScrollText);
export const MailIcon = /*#__PURE__*/ defineIcon(Mail);
export const MaximizeIcon = /*#__PURE__*/ defineIcon(Maximize2);
export const MicIcon = /*#__PURE__*/ defineIcon(Mic);
export const MinusIcon = /*#__PURE__*/ defineIcon(Minus);
export const MoreIcon = /*#__PURE__*/ defineIcon(Ellipsis);
export const PendingIcon = /*#__PURE__*/ defineIcon(Circle);
export const PlayIcon = /*#__PURE__*/ defineIcon(Play);
export const PowerIcon = /*#__PURE__*/ defineIcon(Power);
/** Show rendered, e.g. a markdown or HTML file. */
export const PreviewIcon = /*#__PURE__*/ defineIcon(Eye);
export const RefreshIcon = /*#__PURE__*/ defineIcon(RefreshCw);
export const RestartIcon = /*#__PURE__*/ defineIcon(RotateCw);
/** Stacked: split into rows, an inline view. */
export const RowsIcon = /*#__PURE__*/ defineIcon(Rows2);
export const SearchIcon = /*#__PURE__*/ defineIcon(Search);
export const SettingsIcon = /*#__PURE__*/ defineIcon(Settings2);
export const SignInIcon = /*#__PURE__*/ defineIcon(LogIn);
export const SkipIcon = /*#__PURE__*/ defineIcon(Ban);
export const SortIcon = /*#__PURE__*/ defineIcon(ArrowUpDown);
/** Show the raw source. */
export const SourceIcon = /*#__PURE__*/ defineIcon(Code);
export const StopIcon = /*#__PURE__*/ defineIcon(Square);
export const SwitchIcon = /*#__PURE__*/ defineIcon(ArrowLeftRight);
export const TableIcon = /*#__PURE__*/ defineIcon(Table2);
export const UnlockIcon = /*#__PURE__*/ defineIcon(LockOpen);
export const WaitingIcon = /*#__PURE__*/ defineIcon(Hourglass);
export const WarningIcon = /*#__PURE__*/ defineIcon(TriangleAlert);
export const WrapIcon = /*#__PURE__*/ defineIcon(WrapText);

// Directions: the shape is the meaning.
export const ArrowDownIcon = /*#__PURE__*/ defineIcon(ArrowDown);
export const ArrowLeftIcon = /*#__PURE__*/ defineIcon(ArrowLeft);
export const ArrowRightIcon = /*#__PURE__*/ defineIcon(ArrowRight);
export const ArrowUpIcon = /*#__PURE__*/ defineIcon(ArrowUp);
export const ChevronDownIcon = /*#__PURE__*/ defineIcon(ChevronDown);
export const ChevronLeftIcon = /*#__PURE__*/ defineIcon(ChevronLeft);
export const ChevronRightIcon = /*#__PURE__*/ defineIcon(ChevronRight);
export const ChevronUpIcon = /*#__PURE__*/ defineIcon(ChevronUp);

/** Turns while it shows. */
export const SpinnerIcon = /*#__PURE__*/ defineIcon(LoaderCircle, "rkIcon rkIconSpin");

const Disclosure = /*#__PURE__*/ defineIcon(ChevronRight, "rkIcon rkIconDisclosure");

/** A tree row's or section's open/closed mark: points right, turns down when `open`. */
export function DisclosureIcon({open, ...props}: IconProps & {open: boolean}) {
    return <Disclosure data-open={open || undefined} {...props}/>;
}
