/* Source: https://beui.dev/r/select (MIT) */
"use client";
import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, animate, type MotionValue, motion, useMotionValue, useMotionValueEvent, useTransform, type Variants } from "motion/react";
import { useReducedMotion } from "../lib/hooks/use-reduced-motion";
import { createPortal } from "react-dom";
import { createContext, type ReactNode, type RefObject, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, } from "react";
import { MENU_ITEM_CLASS, MenuItemHighlight } from "./menu/menu-item-highlight";
import { EASE_OUT } from "../lib/ease";
import { type DismissReason, useDismiss } from "../lib/hooks/use-dismiss";
import { type ListboxRow, useListbox } from "../lib/hooks/use-listbox";
import { useSound } from "../lib/sound";
import { closeSound } from "../lib/sounds/close";
import { openSound } from "../lib/sounds/open";
import { selectSound } from "../lib/sounds/select";
import { cn } from "../lib/utils";
const UNFOLD_SPRING = {
    type: "spring",
    visualDuration: 0.2,
    bounce: 0.12,
} as const;
const UNFOLD_EXIT = { duration: 0.15, ease: EASE_OUT } as const;
const INSTANT = { duration: 0 } as const;
const LABEL_IN = { duration: 0.18, ease: EASE_OUT } as const;
const LABEL_OUT = { duration: 0.12, ease: EASE_OUT } as const;
const TRIGGER_RADIUS = 20;
const PANEL_RADIUS = 16;
const GAP = 8;
const LIP = 8;
const SCREEN_MARGIN = 8;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ITEM_VARIANTS: Variants = {
    hidden: (instant = false) => ({
        opacity: 0,
        y: -4,
        transition: instant ? INSTANT : { duration: 0.08, ease: EASE_OUT },
    }),
    show: (instant = false) => ({
        opacity: 1,
        y: 0,
        transition: instant ? INSTANT : { duration: 0.12, ease: EASE_OUT },
    }),
};
type Placement = "bottom" | "top";
interface SelectContextValue {
    value: string | undefined;
    open: boolean;
    setOpen: (open: boolean, quiet?: boolean, instant?: boolean) => void;
    select: (value: string, instant?: boolean) => void;
    register: (value: string, label: string, disabled: boolean) => void;
    unregister: (value: string) => void;
    labelFor: (value: string | undefined) => string | undefined;
    rows: ListboxRow[];
    close: (quiet?: boolean, instant?: boolean) => void;
    instant: boolean;
    reduce: boolean;
    progress: MotionValue<number>;
    triggerId: string;
    listId: string;
    disabled: boolean;
    placement: Placement;
    setPlacement: (p: Placement) => void;
    panelRef: RefObject<HTMLDivElement | null>;
    owns: (node: Node | null) => boolean;
}
const SelectContext = createContext<SelectContextValue | null>(null);
interface ActiveOption {
    activeId: string | undefined;
    glide: boolean;
    setActive: (id: string) => void;
}
const ActiveOptionContext = createContext<ActiveOption>({
    activeId: undefined,
    glide: true,
    setActive: () => { },
});
function useSelectContext(component: string) {
    const ctx = useContext(SelectContext);
    if (!ctx)
        throw new Error(`${component} must be used within <Select>`);
    return ctx;
}
export interface SelectProps {
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    disabled?: boolean;
    sound?: boolean;
    className?: string;
    children: ReactNode;
}
export function Select({ value, defaultValue, onValueChange, open: openProp, defaultOpen = false, onOpenChange, disabled = false, sound = false, className, children, }: SelectProps) {
    const reduce = useReducedMotion();
    const baseId = useId();
    const rootRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const owns = useCallback((node: Node | null) => Boolean(node) &&
        (Boolean(rootRef.current?.contains(node)) ||
            Boolean(panelRef.current?.contains(node))), []);
    const [internalOpen, setInternalOpen] = useState(defaultOpen);
    const [internal, setInternal] = useState(defaultValue);
    const [labels, setLabels] = useState<Map<string, {
        label: string;
        disabled: boolean;
    }>>(new Map());
    const [placement, setPlacement] = useState<Placement>("bottom");
    const [instant, setInstant] = useState(false);
    const [pointerFocusTarget, setPointerFocusTarget] = useState<HTMLElement | null>(null);
    const controlled = value !== undefined;
    const current = controlled ? value : internal;
    const openControlled = openProp !== undefined;
    const open = openControlled ? openProp : internalOpen;
    const progress = useMotionValue(open ? 1 : 0);
    const playOpen = useSound(openSound, { enabled: sound });
    const playClose = useSound(closeSound, { enabled: sound });
    const playSelect = useSound(selectSound, { enabled: sound });
    const setOpen = useCallback((next: boolean, quiet = false, now = false) => {
        if (next !== open) {
            if (!quiet) {
                if (next)
                    playOpen();
                else
                    playClose();
            }
            setInstant(now);
        }
        if (!openControlled)
            setInternalOpen(next);
        onOpenChange?.(next);
    }, [onOpenChange, openControlled, open, playOpen, playClose]);
    useLayoutEffect(() => {
        if (!pointerFocusTarget)
            return;
        const active = document.activeElement;
        if (rootRef.current?.contains(pointerFocusTarget) &&
            (active === document.body || owns(active)))
            pointerFocusTarget.focus({ preventScroll: true });
        setPointerFocusTarget(null);
    }, [pointerFocusTarget, owns]);
    const close = useCallback((quiet = false, now = false, pointerPick = false) => {
        const trigger = document.getElementById(`${baseId}-trigger`);
        if (trigger &&
            owns(document.activeElement) &&
            document.activeElement !== trigger) {
            if (pointerPick)
                setPointerFocusTarget(trigger);
            else
                trigger.focus();
        }
        setOpen(false, quiet, now);
    }, [baseId, setOpen, owns]);
    const select = useCallback((next: string, fromKeyboard = false) => {
        playSelect();
        if (!controlled)
            setInternal(next);
        onValueChange?.(next);
        close(true, fromKeyboard, !fromKeyboard);
    }, [controlled, onValueChange, close, playSelect]);
    const register = useCallback((v: string, label: string, disabled: boolean) => {
        setLabels((m) => {
            const entry = m.get(v);
            if (entry?.label === label && entry.disabled === disabled)
                return m;
            return new Map(m).set(v, { label, disabled });
        });
    }, []);
    const unregister = useCallback((v: string) => {
        setLabels((m) => {
            if (!m.has(v))
                return m;
            const next = new Map(m);
            next.delete(v);
            return next;
        });
    }, []);
    useEffect(() => {
        const animation = animate(progress, open ? 1 : 0, instant ? INSTANT : reduce ? { duration: 0.12 } : open ? UNFOLD_SPRING : UNFOLD_EXIT);
        return () => animation.stop();
    }, [open, progress, reduce, instant]);
    const dismiss = useCallback((reason: DismissReason) => (reason === "escape" ? close(false, true) : setOpen(false)), [close, setOpen]);
    useDismiss(open, dismiss, rootRef, {
        ignore: (target) => Boolean(panelRef.current?.contains(target)),
    });
    const rows = useMemo(() => Array.from(labels, ([id, entry]) => ({
        id,
        label: entry.label,
        disabled: entry.disabled,
    })), [labels]);
    const ctx = useMemo<SelectContextValue>(() => ({
        value: current,
        open,
        setOpen,
        select,
        register,
        unregister,
        labelFor: (v) => (v === undefined ? undefined : labels.get(v)?.label),
        rows,
        close,
        instant,
        reduce,
        progress,
        triggerId: `${baseId}-trigger`,
        listId: `${baseId}-list`,
        disabled,
        placement,
        setPlacement,
        panelRef,
        owns,
    }), [
        current,
        open,
        setOpen,
        select,
        register,
        unregister,
        labels,
        rows,
        close,
        instant,
        reduce,
        progress,
        baseId,
        disabled,
        placement,
        owns,
    ]);
    return (<SelectContext.Provider value={ctx}>
      <div ref={rootRef} className={cn("relative", className)}>
        {children}
      </div>
    </SelectContext.Provider>);
}
export interface SelectTriggerProps {
    ariaLabel?: string;
    className?: string;
    children: ReactNode;
}
export function SelectTrigger({ ariaLabel, className, children }: SelectTriggerProps) {
    const ctx = useSelectContext("SelectTrigger");
    const isTop = ctx.placement === "top";
    const nearRadius = useTransform(ctx.progress, [0, 0.2, 0.4, 1], [TRIGGER_RADIUS, 0, 0, TRIGGER_RADIUS]);
    const rotate = useTransform(ctx.progress, (p) => ctx.reduce ? (ctx.open ? 180 : 0) : Math.min(1, Math.max(0, p)) * 180);
    return (<motion.button type="button" id={ctx.triggerId} disabled={ctx.disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={ctx.open} aria-controls={ctx.listId} onClick={(event) => ctx.setOpen(!ctx.open, false, event.detail === 0)} onKeyDown={(event) => {
            if (!ctx.open &&
                (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                event.preventDefault();
                ctx.setOpen(true, false, true);
            }
        }} style={{
            borderTopLeftRadius: ctx.reduce || !isTop ? TRIGGER_RADIUS : nearRadius,
            borderTopRightRadius: ctx.reduce || !isTop ? TRIGGER_RADIUS : nearRadius,
            borderBottomLeftRadius: ctx.reduce || isTop ? TRIGGER_RADIUS : nearRadius,
            borderBottomRightRadius: ctx.reduce || isTop ? TRIGGER_RADIUS : nearRadius,
        }} className={cn("relative z-10 flex h-10 w-full items-center justify-between gap-2 border border-border bg-background px-4 text-sm text-foreground outline-none transition-colors", "hover:border-(--color-border-strong) focus-visible:ring-2 focus-visible:ring-foreground/20", "disabled:pointer-events-none disabled:opacity-50", className)}>
      {children}
      <motion.span aria-hidden style={{ rotate }} className="text-muted-foreground">
        <ChevronDown className="h-4 w-4"/>
      </motion.span>
    </motion.button>);
}
export interface SelectValueProps {
    placeholder?: string;
    className?: string;
}
export function SelectValue({ placeholder, className }: SelectValueProps) {
    const ctx = useSelectContext("SelectValue");
    const label = ctx.labelFor(ctx.value);
    const text = label ?? placeholder ?? "Select";
    const still = ctx.instant || ctx.reduce;
    const swap = ctx.instant ? INSTANT : ctx.reduce ? { duration: 0.12 } : LABEL_IN;
    return (<span className={cn("grid min-w-0 flex-1 overflow-hidden text-left", className)}>
      <AnimatePresence initial={false}>
        <motion.span key={text} initial={still ? { opacity: 0 } : { opacity: 0, y: "70%", filter: "blur(2px)" }} animate={{ opacity: 1, y: "0%", filter: "blur(0px)" }} exit={still
            ? { opacity: 0, transition: swap }
            : { opacity: 0, y: "-70%", filter: "blur(2px)", transition: LABEL_OUT }} transition={swap} className={cn("col-start-1 row-start-1 block truncate", label ? "text-foreground" : "text-muted-foreground")}>
          {text}
        </motion.span>
      </AnimatePresence>
    </span>);
}
export interface SelectContentProps {
    className?: string;
    children: ReactNode;
}
export function SelectContent({ className, children }: SelectContentProps) {
    const ctx = useSelectContext("SelectContent");
    const panelRef = ctx.panelRef;
    const [height, setHeight] = useState(0);
    const [anchor, setAnchor] = useState<{
        left: number;
        width: number;
        top: number;
        bottom: number;
    } | null>(null);
    const { open, progress, reduce, setPlacement } = ctx;
    const { activeId, onKeyDown, moveTo } = useListbox({
        open,
        rows: ctx.rows,
        selected: ctx.value,
        list: panelRef,
    });
    const [glide, setGlide] = useState(true);
    const active = useMemo<ActiveOption>(() => ({ activeId, glide, setActive: moveTo }), [activeId, glide, moveTo]);
    const [exiting, setExiting] = useState(false);
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (!open)
            setExiting(true);
    }
    const present = open || exiting;
    useMotionValueEvent(progress, "animationComplete", () => {
        if (progress.get() === 0)
            setExiting(false);
    });
    useLayoutEffect(() => {
        const node = panelRef.current;
        if (!node || !present)
            return;
        const measure = () => setHeight(node.offsetHeight);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, [present]);
    useLayoutEffect(() => {
        if (!open)
            return;
        const trigger = document.getElementById(ctx.triggerId);
        const node = panelRef.current;
        if (!trigger || !node)
            return;
        const rect = trigger.getBoundingClientRect();
        const h = node.offsetHeight;
        const below = window.innerHeight - rect.bottom;
        const above = rect.top;
        setPlacement(below < h + 16 && above > below ? "top" : "bottom");
    }, [open, ctx.triggerId, setPlacement]);
    useLayoutEffect(() => {
        if (!present)
            return;
        const trigger = document.getElementById(ctx.triggerId);
        const panel = panelRef.current;
        if (!trigger || !panel)
            return;
        const sync = () => {
            const rect = trigger.getBoundingClientRect();
            setAnchor({
                left: Math.max(SCREEN_MARGIN, Math.min(rect.left, window.innerWidth - SCREEN_MARGIN - panel.offsetWidth)),
                width: rect.width,
                top: rect.bottom,
                bottom: window.innerHeight - rect.top,
            });
        };
        sync();
        window.addEventListener("resize", sync);
        window.addEventListener("scroll", sync, true);
        const observer = new ResizeObserver(sync);
        observer.observe(trigger);
        observer.observe(panel);
        return () => {
            window.removeEventListener("resize", sync);
            window.removeEventListener("scroll", sync, true);
            observer.disconnect();
        };
    }, [present, ctx.triggerId]);
    const isTop = ctx.placement === "top";
    const ready = height > 0 && !reduce;
    const fromY = ready ? (isTop ? GAP : -GAP) : 0;
    const detach = useTransform(progress, [0.4, 1], [0, 1]);
    const y = useTransform(detach, (d) => lerp(fromY, 0, d));
    const nearRadius = useTransform(detach, (d) => (ready ? PANEL_RADIUS * d : PANEL_RADIUS));
    const borderRadius = useTransform(nearRadius, (near) => isTop
        ? `${PANEL_RADIUS}px ${PANEL_RADIUS}px ${near}px ${near}px`
        : `${near}px ${near}px ${PANEL_RADIUS}px ${PANEL_RADIUS}px`);
    const clipPath = useTransform([progress, nearRadius], ([p = 0, near = PANEL_RADIUS]: number[]) => {
        if (!ready)
            return "none";
        const reveal = Math.min(1, Math.max(0, p));
        if (reveal === 1)
            return "none";
        const hidden = Math.max(0, (height - LIP) * (1 - reveal));
        const inset = isTop ? `${hidden}px 0 0 0` : `0 0 ${hidden}px 0`;
        const corners = isTop
            ? `${PANEL_RADIUS}px ${PANEL_RADIUS}px ${near}px ${near}px`
            : `${near}px ${near}px ${PANEL_RADIUS}px ${PANEL_RADIUS}px`;
        return `inset(${inset} round ${corners})`;
    });
    const opacity = useTransform(progress, reduce ? [0, 1] : [0, 0.12], [0, 1]);
    if (typeof document === "undefined")
        return null;
    return createPortal(<motion.div ref={panelRef} id={ctx.listId} role="listbox" aria-labelledby={ctx.triggerId} aria-hidden={!open} inert={!open} onKeyDown={(event) => {
            setGlide(false);
            if (event.key === "Tab")
                ctx.close(false, true);
            else
                onKeyDown(event);
        }} onPointerMove={(event) => {
            if (event.pointerType !== "touch")
                setGlide(true);
        }} style={{
            visibility: present ? undefined : "hidden",
            maxHeight: present ? undefined : 0,
            borderWidth: present ? undefined : 0,
            y,
            clipPath,
            borderRadius,
            opacity,
            pointerEvents: open ? "auto" : "none",
            marginTop: isTop ? 0 : GAP,
            marginBottom: isTop ? GAP : 0,
            left: anchor?.left,
            width: anchor ? Math.max(anchor.width, 0) : undefined,
            top: !isTop ? anchor?.top : undefined,
            bottom: isTop ? anchor?.bottom : undefined,
        }} className={cn("fixed z-[100] overflow-hidden border border-border bg-background shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)]", className)}>
      <ActiveOptionContext.Provider value={active}>
        <motion.div initial={false} animate={open ? "show" : "hidden"} className="p-2">
          {children}
        </motion.div>
      </ActiveOptionContext.Provider>
    </motion.div>, document.body);
}
export interface SelectItemProps {
    value: string;
    disabled?: boolean;
    lang?: string;
    className?: string;
    children: ReactNode;
}
export function SelectItem({ value, disabled = false, lang, className, children, }: SelectItemProps) {
    const ctx = useSelectContext("SelectItem");
    const { activeId, glide, setActive } = useContext(ActiveOptionContext);
    const selected = ctx.value === value;
    const active = activeId === value;
    const label = typeof children === "string" ? children : value;
    useLayoutEffect(() => {
        ctx.register(value, label, disabled);
    }, [ctx.register, value, label, disabled]);
    useLayoutEffect(() => () => ctx.unregister(value), [ctx.unregister, value]);
    return (<motion.div custom={ctx.instant} variants={ctx.reduce ? undefined : ITEM_VARIANTS}>
      <button type="button" role="option" aria-selected={selected} disabled={disabled} tabIndex={active ? 0 : -1} data-listbox-id={value} onPointerMove={(event) => {
            if (event.pointerType !== "touch" && !disabled && !active)
                setActive(value);
        }} onClick={(event) => ctx.select(value, event.detail === 0)} className={cn(MENU_ITEM_CLASS, "justify-between gap-2 text-foreground", "disabled:pointer-events-none disabled:opacity-50", className)}>
        
        {active && !disabled ? (<MenuItemHighlight layoutId={`${ctx.listId}-highlight`} reduce={ctx.reduce} instant={!glide}/>) : null}
        <span className="flex min-w-0 flex-1 items-center gap-2" lang={lang}>{children}</span>
        {selected ? <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0"/> : null}
      </button>
    </motion.div>);
}
