/* Source: https://beui.dev/r/before-after-slider (MIT) */
"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type AnimationPlaybackControls, animate, motion, useInView, useMotionValue, useSpring, useTransform, useVelocity } from "motion/react";
import { useReducedMotion } from "../lib/hooks/use-reduced-motion";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState, } from "react";
import { EASE_IN_OUT, SPRING_GLIDE, SPRING_MOUSE, SPRING_PRESS } from "../lib/ease";
import { useHoverCapable } from "../lib/hooks/use-hover-capable";
import { useMessages } from "../lib/i18n";
import { capturePointer, releasePointer, TOUCH_GESTURE_CLASS } from "../lib/touch";
import { cn } from "../lib/utils";
export const beforeAfterSliderMessages = {
    label: "Before and after comparison",
    before: "Before",
    after: "After",
    valueText: "{value}% before",
};
export type BeforeAfterSliderMessages = typeof beforeAfterSliderMessages;
export interface BeforeAfterSliderProps {
    before: ReactNode;
    after: ReactNode;
    value?: number;
    defaultValue?: number;
    onValueChange?: (value: number) => void;
    showLabels?: boolean;
    hint?: boolean;
    disabled?: boolean;
    labels?: Partial<BeforeAfterSliderMessages>;
    className?: string;
}
const clamp = (value: number) => Math.min(100, Math.max(0, value));
const round = (value: number) => Math.round(value * 100) / 100;
const TOUCH_SLOP = 6;
const HANDLE_RADIUS = 20;
const HINT_REACH = 10;
const HINT_DURATION = 1.6;
const BEND_SPEED = 250;
const BEND_MAX = 0.12;
const CHEVRON_SPLIT = { rest: 0, hover: 1.5, drag: 3 };
type Gesture = {
    id: number;
    left: number;
    width: number;
    startX: number;
    startY: number;
    offset: number;
    active: boolean;
};
export function BeforeAfterSlider({ before, after, value, defaultValue = 50, onValueChange, showLabels = true, hint = true, disabled = false, labels, className, }: BeforeAfterSliderProps) {
    const t = useMessages("beforeAfterSlider", beforeAfterSliderMessages, labels);
    const reduce = useReducedMotion();
    const [internal, setInternal] = useState(() => clamp(defaultValue));
    const controlled = value !== undefined;
    const current = clamp(controlled ? value : internal);
    const [dragging, setDragging] = useState(false);
    const [hovered, setHovered] = useState(false);
    const hoverCapable = useHoverCapable();
    const gesture = useRef<Gesture | null>(null);
    const frameRef = useRef<HTMLDivElement>(null);
    const handleRef = useRef<HTMLDivElement>(null);
    const inView = useInView(frameRef, { once: true, amount: 0.6 });
    const hintState = useRef<"pending" | "done">(hint ? "pending" : "done");
    const hintRun = useRef<AnimationPlaybackControls | null>(null);
    const glide = useRef(false);
    const position = useMotionValue(current);
    const width = useMotionValue(0);
    const height = useMotionValue(0);
    const velocity = useVelocity(position);
    const pull = useTransform(velocity, [-BEND_SPEED, 0, BEND_SPEED], [-1, 0, 1]);
    const bend = useSpring(useTransform(pull, (amount) => (reduce ? 0 : amount)), SPRING_MOUSE);
    const clipPath = useTransform([position, bend, width, height], ([p = 0, amount = 0, w = 0, h = 0]: number[]) => {
        if (!w || !h)
            return `inset(0 ${100 - p}% 0 0)`;
        const middle = (p / 100) * w;
        const trail = amount * BEND_MAX * h;
        return `path("M0 0 L${middle - trail} 0 Q${middle + trail} ${h / 2} ${middle - trail} ${h} L0 ${h} Z")`;
    });
    const lineD = useTransform([position, bend, width, height], ([p = 0, amount = 0, w = 0, h = 0]: number[]) => {
        const trail = w ? ((amount * BEND_MAX * h) / w) * 100 : 0;
        return `M${p - trail} 0 Q${p + trail} 50 ${p - trail} 100`;
    });
    const dividerX = useTransform(position, (p) => `${p}%`);
    const beforeOpacity = useTransform(position, [8, 22], [0, 1]);
    const afterOpacity = useTransform(position, [78, 92], [1, 0]);
    useLayoutEffect(() => {
        if (reduce || !glide.current) {
            position.stop();
            if (reduce)
                position.jump(current);
            else
                position.set(current);
            return;
        }
        glide.current = false;
        animate(position, current, { type: "spring", ...SPRING_GLIDE });
    }, [current, position, reduce]);
    useEffect(() => () => position.stop(), [position]);
    useLayoutEffect(() => {
        const frame = frameRef.current;
        if (!frame)
            return;
        const measure = () => {
            width.set(frame.offsetWidth);
            height.set(frame.offsetHeight);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(frame);
        return () => observer.disconnect();
    }, [width, height]);
    useEffect(() => {
        if (!inView || reduce || disabled || hintState.current !== "pending")
            return;
        const from = position.get();
        const right = Math.min(100, from + HINT_REACH);
        const left = Math.max(0, from - HINT_REACH);
        const run = animate(position, [from, right, left, from], {
            duration: HINT_DURATION,
            ease: EASE_IN_OUT,
            times: [0, 0.3, 0.7, 1],
            delay: 0.25,
        });
        hintRun.current = run;
        run.then(() => {
            if (hintRun.current !== run)
                return;
            hintRun.current = null;
            hintState.current = "done";
        });
        return () => {
            if (hintRun.current !== run)
                return;
            run.stop();
            hintRun.current = null;
            position.jump(from);
        };
    }, [inView, reduce, disabled, position]);
    const stopHint = () => {
        hintState.current = "done";
        if (!hintRun.current)
            return;
        hintRun.current.stop();
        hintRun.current = null;
        position.jump(current);
    };
    const commit = (next: number, smooth: boolean) => {
        const clean = round(clamp(next));
        if (clean === current)
            return;
        glide.current = smooth;
        if (!controlled)
            setInternal(clean);
        onValueChange?.(clean);
    };
    const fromPointer = (active: Gesture, clientX: number) => ((clientX - active.left - active.offset) / active.width) * 100;
    const start = (event: PointerEvent<HTMLDivElement>, active: Gesture) => {
        active.active = true;
        setDragging(true);
        capturePointer(event.currentTarget, event.pointerId);
        handleRef.current?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (disabled || event.button !== 0 || gesture.current)
            return;
        stopHint();
        const rect = event.currentTarget.getBoundingClientRect();
        if (!rect.width)
            return;
        const dividerPx = (position.get() / 100) * rect.width;
        const pointerPx = event.clientX - rect.left;
        const onHandle = Math.abs(pointerPx - dividerPx) <= HANDLE_RADIUS;
        const active: Gesture = {
            id: event.pointerId,
            left: rect.left,
            width: rect.width,
            startX: event.clientX,
            startY: event.clientY,
            offset: onHandle ? pointerPx - dividerPx : 0,
            active: false,
        };
        gesture.current = active;
        if (event.pointerType === "touch")
            return;
        event.preventDefault();
        start(event, active);
        if (!onHandle)
            commit(fromPointer(active, event.clientX), true);
    };
    const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const active = gesture.current;
        if (!active || active.id !== event.pointerId || disabled)
            return;
        if (!active.active) {
            const dx = Math.abs(event.clientX - active.startX);
            const dy = Math.abs(event.clientY - active.startY);
            if (dx < TOUCH_SLOP && dy < TOUCH_SLOP)
                return;
            if (dy >= dx) {
                gesture.current = null;
                return;
            }
            start(event, active);
        }
        commit(fromPointer(active, event.clientX), false);
    };
    const end = (event: PointerEvent<HTMLDivElement>) => {
        const active = gesture.current;
        if (!active || active.id !== event.pointerId)
            return;
        gesture.current = null;
        if (!active.active && event.type === "pointerup" && !disabled) {
            commit(fromPointer(active, event.clientX), true);
        }
        setDragging(false);
        releasePointer(event.currentTarget, event.pointerId);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (disabled)
            return;
        const step = event.shiftKey ? 10 : 1;
        const next = {
            ArrowRight: current + step,
            ArrowUp: current + step,
            ArrowLeft: current - step,
            ArrowDown: current - step,
            PageUp: current + 10,
            PageDown: current - 10,
            Home: 0,
            End: 100,
        }[event.key];
        if (next === undefined)
            return;
        event.preventDefault();
        stopHint();
        commit(next, true);
    };
    const chip = "pointer-events-none absolute top-3 rounded-full bg-black/45 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm";
    return (<div ref={frameRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget)
                end(event);
        }} onDragStart={(event) => event.preventDefault()} className={cn("relative isolate aspect-[3/2] w-full touch-pan-y overflow-hidden rounded-2xl bg-muted", TOUCH_GESTURE_CLASS, disabled ? "opacity-60" : dragging ? "cursor-grabbing" : "cursor-ew-resize", className)}>
      <div className="absolute inset-0">{after}</div>
      <motion.div className="absolute inset-0" style={{ clipPath }}>
        {before}
      </motion.div>

      {showLabels ? (<div aria-hidden="true">
          <motion.span className={cn(chip, "left-3")} style={{ opacity: beforeOpacity }}>
            {t("before")}
          </motion.span>
          <motion.span className={cn(chip, "right-3")} style={{ opacity: afterOpacity }}>
            {t("after")}
          </motion.span>
        </div>) : null}

      
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <motion.path d={lineD} fill="none" stroke="rgb(0 0 0 / 0.14)" strokeLinecap="square" vectorEffect="non-scaling-stroke" initial={false} animate={{ strokeWidth: dragging && !reduce ? 5.5 : 4 }} transition={SPRING_PRESS}/>
        <motion.path d={lineD} fill="none" stroke="white" strokeLinecap="square" vectorEffect="non-scaling-stroke" initial={false} animate={{ strokeWidth: dragging && !reduce ? 3.5 : 2 }} transition={SPRING_PRESS}/>
      </svg>

      
      <motion.div className="pointer-events-none absolute inset-0" style={{ x: dividerX }}>
        <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2">
          <motion.div ref={handleRef} role="slider" tabIndex={disabled ? -1 : 0} aria-label={t("label")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(current)} aria-valuetext={t("valueText", { value: Math.round(current) })} aria-orientation="horizontal" aria-disabled={disabled || undefined} onKeyDown={onKeyDown} onPointerEnter={(event) => {
            if (hoverCapable && event.pointerType !== "touch")
                setHovered(true);
        }} onPointerLeave={() => setHovered(false)} animate={{ scale: reduce ? 1 : dragging ? 1.08 : hovered ? 1.04 : 1 }} transition={SPRING_PRESS} className="pointer-events-auto flex size-10 items-center justify-center rounded-full bg-white text-neutral-900 shadow-[0_0_0_1px_rgb(0_0_0/0.12)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black/20">
            
            {([ChevronLeft, ChevronRight] as const).map((Icon, index) => {
            const split = reduce
                ? 0
                : CHEVRON_SPLIT[dragging ? "drag" : hovered ? "hover" : "rest"];
            return (<motion.span key={index === 0 ? "left" : "right"} aria-hidden="true" animate={{ x: index === 0 ? -split : split }} transition={SPRING_PRESS} className={cn("flex", index === 0 ? "-mr-1" : "-ml-1")}>
                  <Icon className="size-3.5" strokeWidth={2.5}/>
                </motion.span>);
        })}
          </motion.div>
        </div>
      </motion.div>
    </div>);
}
