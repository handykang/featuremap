/* Source: https://beui.dev/r/code-block (MIT) */
"use client";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "../lib/hooks/use-reduced-motion";
import type { ReactNode } from "react";
import { SPRING_SWAP } from "../lib/ease";
import { cn } from "../lib/utils";
export interface IconSwapProps {
    id: string;
    children: ReactNode;
    className?: string;
}
export function IconSwap({ id, children, className }: IconSwapProps) {
    const reduce = useReducedMotion();
    return (<AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={id} initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }} transition={reduce ? { duration: 0.12 } : SPRING_SWAP} className={cn("grid place-items-center", className)}>
        {children}
      </motion.span>
    </AnimatePresence>);
}
