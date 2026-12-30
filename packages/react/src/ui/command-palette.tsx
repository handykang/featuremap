/* Source: https://beui.dev/r/command-palette (MIT) */
"use client";
import { observeElementRect, useVirtualizer } from "@tanstack/react-virtual";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useReducedMotion } from "../lib/hooks/use-reduced-motion";
import { Search, type LucideIcon } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState, } from "react";
import { createPortal } from "react-dom";
import { EASE_OUT } from "../lib/ease";
import { useFocusTrap } from "../lib/hooks/use-focus-trap";
import { useOnOpen } from "../lib/hooks/use-on-open";
import { useRowCursor } from "../lib/hooks/use-row-cursor";
import { useMessages } from "../lib/i18n";
import { useTouchCapable } from "../lib/hooks/use-touch-capable";
import { PresenceGate } from "../lib/presence-gate";
import { useScrollLock } from "../lib/scroll-lock";
import { cn } from "../lib/utils";
import { searchCommands } from "../lib/command-search";
export type CommandItem = {
    id: string;
    label: string;
    lang?: string;
    group?: string;
    groupLang?: string;
    hint?: string;
    keywords?: string[];
    icon?: LucideIcon;
    badge?: ReactNode;
    onSelect: () => void;
};
export const commandPaletteMessages = {
    placeholder: "Type a command or search…",
    empty: "No results found.",
    close: "Close command palette",
    dialog: "Command palette",
    list: "Commands",
    results: "Results",
    navigate: "Navigate",
    select: "Select",
    dismiss: "Close",
    recent: "Recent",
    clearRecent: "Clear recent",
};
export type CommandPaletteMessages = typeof commandPaletteMessages;
export interface CommandPaletteProps {
    items: CommandItem[];
    shortcut?: string;
    placeholder?: string;
    emptyMessage?: string;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    labels?: Partial<CommandPaletteMessages>;
    recent?: boolean | string;
    recentLimit?: number;
    className?: string;
}
const RECENT_KEY = "beui-command-palette-recent";
function readRecent(key: string): string[] {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
    }
    catch {
        return [];
    }
}
function writeRecent(key: string, ids: string[]) {
    try {
        if (ids.length)
            localStorage.setItem(key, JSON.stringify(ids));
        else
            localStorage.removeItem(key);
    }
    catch {
    }
}
const PANEL_IN = { duration: 0.18, ease: EASE_OUT } as const;
const PANEL_OUT = { duration: 0.14, ease: EASE_OUT } as const;
const DROP_PX = 8;
const HIGHLIGHT = { duration: 0.15, ease: EASE_OUT } as const;
const LIST_PAD = 16;
const GROUP_LABEL = 26;
const GROUP_GAP = 8;
const ROW = 36;
const LIST_MIN = 160;
const LIST_MAX = 352;
type Entry = {
    kind: "label";
    key: string;
    group: string;
    lang: string | undefined;
    size: number;
} | {
    kind: "row";
    key: string;
    item: CommandItem;
    index: number;
    size: number;
};
const KEY = "inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border px-1 font-sans text-[11px] text-muted-foreground";
export function CommandPalette({ items, shortcut = "k", placeholder: placeholderProp, emptyMessage: emptyMessageProp, open: controlledOpen, onOpenChange, labels, recent = false, recentLimit = 5, className, }: CommandPaletteProps) {
    const t = useMessages("commandPalette", commandPaletteMessages, labels);
    const placeholder = placeholderProp ?? t("placeholder");
    const emptyMessage = emptyMessageProp ?? t("empty");
    const [internalOpen, setInternalOpen] = useState(false);
    const controlled = controlledOpen !== undefined;
    const open = controlled ? controlledOpen : internalOpen;
    const setOpen = useCallback((v: boolean) => {
        if (!controlled)
            setInternalOpen(v);
        onOpenChange?.(v);
    }, [controlled, onOpenChange]);
    const [query, setQuery] = useState("");
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    const uid = useId();
    const reduce = useReducedMotion();
    const canTouch = useTouchCapable();
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) &&
                e.key.toLowerCase() === shortcut.toLowerCase()) {
                e.preventDefault();
                setOpen(!open);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, shortcut, setOpen]);
    const close = useCallback(() => setOpen(false), [setOpen]);
    useFocusTrap(open && mounted, panelRef, { onEscape: close });
    useScrollLock(open);
    const filtered = useMemo(() => searchCommands(items, query), [items, query]);
    const recentKey = recent ? (typeof recent === "string" ? recent : RECENT_KEY) : null;
    const [recentIds, setRecentIds] = useState<string[]>(() => open && recentKey ? readRecent(recentKey) : []);
    const recentItems = useMemo(() => recentIds
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is CommandItem => Boolean(it))
        .slice(0, recentLimit), [recentIds, items, recentLimit]);
    const showRecent = recentItems.length > 0 && query.trim() === "";
    const hasIcons = useMemo(() => items.some((it) => it.icon), [items]);
    const listHeight = useMemo(() => {
        const groups = new Set(items.map((it) => it.group ?? "")).size + (recentItems.length ? 1 : 0);
        return LIST_PAD + groups * GROUP_LABEL + Math.max(0, groups - 1) * GROUP_GAP + items.length * ROW;
    }, [items, recentItems.length]);
    const fallbackGroup = t("results");
    const recentLabel = t("recent");
    const grouped = useMemo(() => {
        const map = new Map<string, CommandItem[]>();
        const listed = new Set(showRecent ? recentItems : []);
        filtered.forEach((it) => {
            if (listed.has(it))
                return;
            const g = it.group ?? fallbackGroup;
            const groupItems = map.get(g) ?? [];
            groupItems.push(it);
            map.set(g, groupItems);
        });
        const groups = Array.from(map.entries());
        return showRecent ? [[recentLabel, recentItems] as [
                string,
                CommandItem[]
            ], ...groups] : groups;
    }, [filtered, fallbackGroup, showRecent, recentItems, recentLabel]);
    const rows = useMemo(() => grouped.flatMap(([, list]) => list), [grouped]);
    const { activeIndex: active, moveTo, moveActive } = useRowCursor(rows, query);
    const entries = useMemo(() => {
        const out: Entry[] = [];
        let index = 0;
        grouped.forEach(([group, list], groupIndex) => {
            out.push({
                kind: "label",
                key: `group:${group}`,
                group,
                lang: list[0]?.groupLang,
                size: GROUP_LABEL + (groupIndex > 0 ? GROUP_GAP : 0),
            });
            for (const item of list)
                out.push({ kind: "row", key: item.id, item, index: index++, size: ROW });
        });
        return out;
    }, [grouped]);
    const rowEntry = useMemo(() => entries.flatMap((entry, i) => (entry.kind === "row" ? [i] : [])), [entries]);
    const visibleHeight = Math.min(Math.max(listHeight, LIST_MIN), LIST_MAX);
    const virtualizer = useVirtualizer({
        count: entries.length,
        getScrollElement: () => listRef.current,
        estimateSize: (i) => entries[i]?.size ?? ROW,
        getItemKey: (i) => entries[i]?.key ?? i,
        paddingStart: LIST_PAD / 2,
        paddingEnd: LIST_PAD / 2,
        overscan: 6,
        initialRect: { width: 0, height: visibleHeight },
        observeElementRect: (instance, cb) => observeElementRect(instance, (rect) => cb(rect.height > 0 ? rect : { width: rect.width, height: visibleHeight })),
        enabled: open,
    });
    const drawnRows = new Set(virtualizer.getVirtualItems().flatMap((virtual) => {
        const entry = entries[virtual.index];
        return entry?.kind === "row" ? [entry.index] : [];
    }));
    useOnOpen(open, () => {
        setQuery("");
        moveTo(null);
        if (recentKey)
            setRecentIds(readRecent(recentKey));
    });
    const select = (it: CommandItem) => {
        if (recentKey) {
            const next = [it.id, ...readRecent(recentKey).filter((id) => id !== it.id)].slice(0, recentLimit);
            writeRecent(recentKey, next);
            setRecentIds(next);
        }
        it.onSelect();
        setOpen(false);
    };
    const clearRecent = () => {
        if (recentKey)
            writeRecent(recentKey, []);
        setRecentIds([]);
        inputRef.current?.focus();
    };
    useEffect(() => {
        if (!open)
            return;
        const frame = requestAnimationFrame(() => inputRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, [open]);
    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            moveActive(1);
        }
        else if (e.key === "ArrowUp") {
            e.preventDefault();
            moveActive(-1);
        }
        else if (e.key === "Enter") {
            if (e.nativeEvent.isComposing || e.keyCode === 229)
                return;
            if (e.target !== inputRef.current)
                return;
            e.preventDefault();
            const it = rows[active];
            if (it)
                select(it);
        }
    };
    useEffect(() => {
        if (!open || rows.length === 0)
            return;
        if (active === 0)
            virtualizer.scrollToOffset(0);
        else {
            const entry = rowEntry[active];
            if (entry !== undefined)
                virtualizer.scrollToIndex(entry, { align: "auto" });
        }
    }, [active, open, rows.length, rowEntry, virtualizer]);
    if (!mounted)
        return null;
    return createPortal(<AnimatePresence initial={false}>
      {open ? (<PresenceGate key="backdrop">
          {({ gate }) => (<motion.button type="button" aria-label={t("close")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: PANEL_OUT }} transition={PANEL_IN} {...gate} onClick={() => setOpen(false)} className="pointer-events-auto fixed inset-0 z-[100] bg-black/25 dark:bg-black/50"/>)}
        </PresenceGate>) : null}

      {open ? (<PresenceGate key="panel-layer">
          {({ isPresent, gate }) => (<div inert={!isPresent} className="pointer-events-none fixed inset-x-4 bottom-4 top-[18vh] z-[100] flex items-start justify-center">
              <motion.div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t("dialog")} initial={{ opacity: 0, y: reduce ? 0 : -DROP_PX }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduce ? 0 : -DROP_PX, transition: PANEL_OUT }} transition={PANEL_IN} {...gate} onKeyDown={onKeyDown} className={cn("pointer-events-auto flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-[0_16px_48px_-12px_rgb(0_0_0/0.25)] outline-none", className)}>
                <div className="flex items-center gap-3 border-b border-border px-4">
                  <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground"/>
                  <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} role="combobox" aria-expanded="true" aria-controls={`${uid}-list`} aria-activedescendant={drawnRows.has(active) ? `${uid}-opt-${active}` : undefined} aria-autocomplete="list" className={cn("h-12 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none", canTouch && "text-base")}/>
                </div>
                <div ref={listRef} id={`${uid}-list`} role="listbox" aria-label={t("list")} style={{ height: `min(${visibleHeight}px, 55vh)` }} className="overflow-y-auto overscroll-contain px-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {rows.length === 0 ? (<div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
                      <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full border border-border">
                        <Search className="size-4"/>
                      </span>
                      {emptyMessage}
                    </div>) : (<LayoutGroup id={`${uid}-${query}`}>
                    <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                    {virtualizer.getVirtualItems().map((virtual) => {
                        const entry = entries[virtual.index];
                        if (!entry)
                            return null;
                        const place = {
                            height: virtual.size,
                            transform: `translateY(${virtual.start}px)`,
                        };
                        if (entry.kind === "label") {
                            return (<div key={virtual.key} aria-hidden style={place} className="absolute top-0 left-0 flex w-full items-end px-3 pb-1 text-xs font-medium text-muted-foreground">
                            <span lang={entry.lang}>{entry.group}</span>
                          </div>);
                        }
                        const { item: it, index: idx } = entry;
                        const isActive = idx === active;
                        const Icon = it.icon;
                        return (<button key={virtual.key} type="button" id={`${uid}-opt-${idx}`} role="option" aria-selected={isActive} aria-setsize={rows.length} aria-posinset={idx + 1} data-index={idx} style={place} onMouseEnter={() => moveTo(it.id)} onClick={() => select(it)} className={cn("absolute top-0 left-0 isolate flex w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors duration-150", isActive
                                ? "text-foreground"
                                : "text-muted-foreground")}>
                              {isActive ? (<motion.span layoutId="active" className="absolute inset-0 z-0 rounded-lg bg-foreground/[0.06]" transition={reduce ? { duration: 0 } : HIGHLIGHT}/>) : null}
                              {Icon ? (<Icon aria-hidden="true" className="relative z-10 size-4 shrink-0"/>) : hasIcons ? (<span className="relative z-10 size-4 shrink-0"/>) : null}
                              <span className="relative z-10 flex-1 truncate" lang={it.lang}>
                                {it.label}
                              </span>
                              {it.badge ? (<span className="relative z-10 shrink-0">
                                  {it.badge}
                                </span>) : null}
                              {it.hint ? (<kbd className={cn(KEY, "relative z-10 shrink-0 bg-background")}>
                                  {it.hint}
                                </kbd>) : null}
                            </button>);
                    })}
                    </div>
                    </LayoutGroup>)}
                </div>
                
                {canTouch && recentItems.length === 0 ? null : (<div className="flex h-10 shrink-0 items-center gap-4 border-t border-border px-4 text-xs text-muted-foreground">
                    {canTouch ? null : (<>
                        <span aria-hidden="true" className="inline-flex items-center gap-1.5">
                          <kbd className={KEY}>↑</kbd>
                          <kbd className={KEY}>↓</kbd>
                          {t("navigate")}
                        </span>
                        <span aria-hidden="true" className="inline-flex items-center gap-1.5">
                          <kbd className={KEY}>↵</kbd>
                          {t("select")}
                        </span>
                      </>)}
                    <span className="ml-auto inline-flex items-center gap-4">
                      {recentItems.length ? (<button type="button" onClick={clearRecent} className="-mx-2 rounded-full px-2 py-1 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                          {t("clearRecent")}
                        </button>) : null}
                      {canTouch ? null : (<span aria-hidden="true" className="inline-flex items-center gap-1.5">
                          <kbd className={KEY}>Esc</kbd>
                          {t("dismiss")}
                        </span>)}
                    </span>
                  </div>)}
              </motion.div>
            </div>)}
        </PresenceGate>) : null}
    </AnimatePresence>, document.body);
}
