/* Source: https://beui.dev/r/drawer (MIT) */
"use client";
import { AnimatePresence, motion, type PanInfo, useDragControls } from "motion/react";
import { useReducedMotion } from "../lib/hooks/use-reduced-motion";
import { type PointerEvent, type ReactNode, useRef } from "react";
import { EASE_DRAWER, EASE_OUT } from "../lib/ease";
import { useFocusTrap } from "../lib/hooks/use-focus-trap";
import { useMessages } from "../lib/i18n";
import { PresenceGate } from "../lib/presence-gate";
import { useScrollLock } from "../lib/scroll-lock";
import { cn } from "../lib/utils";
const SLIDE_IN = { duration: 0.45, ease: EASE_DRAWER } as const;
const SLIDE_OUT = { duration: 0.3, ease: EASE_DRAWER } as const;
const FLING = 500;
const DISMISS_SHARE = 0.35;
const NO_DRAG = "input, textarea, select, [contenteditable='true'], [role='slider'], [data-drawer-no-drag]";
export const drawerMessages = {
    close: "Close",
};
export type DrawerMessages = typeof drawerMessages;
export interface DrawerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    side?: "left" | "right";
    children: ReactNode;
    className?: string;
    backdropClassName?: string;
    ariaLabel?: string;
    dismissable?: boolean;
    labels?: Partial<DrawerMessages>;
}
export function Drawer({ open, onOpenChange, side = "right", children, className, backdropClassName, ariaLabel, dismissable = true, labels, }: DrawerProps) {
    const t = useMessages("drawer", drawerMessages, labels);
    const reduce = useReducedMotion();
    const panelRef = useRef<HTMLDivElement>(null);
    const dragControls = useDragControls();
    useFocusTrap(open, panelRef, {
        onEscape: dismissable ? () => onOpenChange(false) : undefined,
    });
    useScrollLock(open);
    const offscreen = side === "right" ? "100%" : "-100%";
    const toward = side === "right" ? 1 : -1;
    const startSwipe = (event: PointerEvent<HTMLDivElement>) => {
        if (!dismissable || event.pointerType === "mouse")
            return;
        if ((event.target as Element).closest(NO_DRAG))
            return;
        dragControls.start(event);
    };
    const endSwipe = (_: unknown, info: PanInfo) => {
        const distance = info.offset.x * toward;
        const speed = info.velocity.x * toward;
        const width = panelRef.current?.offsetWidth ?? 320;
        if (speed > FLING || distance > width * DISMISS_SHARE)
            onOpenChange(false);
    };
    return (<AnimatePresence>
      {open ? (<PresenceGate key="backdrop">
          {({ gate }) => (<motion.button type="button" aria-label={t("close")} tabIndex={-1} onClick={() => dismissable && onOpenChange(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_OUT } }} transition={{ duration: 0.25, ease: EASE_OUT }} {...gate} className={cn("fixed inset-0 z-50 h-full w-full cursor-default bg-black/40 backdrop-blur-sm", backdropClassName)}/>)}
        </PresenceGate>) : null}
      {open ? (<PresenceGate key="panel">
          {({ gate }) => (<motion.div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={ariaLabel} initial={reduce ? { opacity: 0 } : { x: offscreen }} animate={reduce ? { opacity: 1 } : { x: 0 }} exit={reduce
                    ? { opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }
                    : { x: offscreen, transition: SLIDE_OUT }} transition={reduce ? { duration: 0.2, ease: EASE_OUT } : SLIDE_IN} drag="x" dragControls={dragControls} dragListener={false} dragConstraints={{ left: 0, right: 0 }} dragElastic={side === "right" ? { left: 0.04, right: 1 } : { left: 1, right: 0.04 }} dragMomentum={false} onPointerDown={startSwipe} onDragEnd={endSwipe} {...gate} className={cn("fixed inset-y-0 z-50 flex w-80 max-w-[85vw] touch-pan-y flex-col bg-background shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)] outline-none", side === "right"
                    ? "right-0 rounded-l-2xl border-l border-border"
                    : "left-0 rounded-r-2xl border-r border-border", className)}>
              {children}
            </motion.div>)}
        </PresenceGate>) : null}
    </AnimatePresence>);
}
