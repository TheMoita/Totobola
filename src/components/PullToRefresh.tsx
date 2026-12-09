"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  computeDampedPull,
  PULL_HOLD_PX,
  PULL_THRESHOLD_PX,
} from "@/lib/refresh-policy";

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  children: ReactNode;
}

type GestureState = "idle" | "pending" | "pulling" | "ignored";

function hasScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement
): boolean {
  let current: HTMLElement | null =
    target instanceof HTMLElement ? target : null;

  while (current && current !== boundary) {
    const tag = current.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }

    if (current.scrollTop > 0) {
      const style = window.getComputedStyle(current);
      if (style.overflowY === "auto" || style.overflowY === "scroll") {
        return true;
      }
    }

    current = current.parentElement;
  }

  return false;
}

function isDocumentScrolled(): boolean {
  return (window.scrollY || document.documentElement.scrollTop || 0) > 0;
}

export function PullToRefresh({
  onRefresh,
  disabled = false,
  children,
}: PullToRefreshProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const gestureStateRef = useRef<GestureState>("idle");
  const startXRef = useRef(0);
  const startYRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function resetGesture() {
      gestureStateRef.current = "idle";
      setIsPulling(false);
      if (!isRefreshingRef.current) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    }

    function handleTouchStart(event: TouchEvent) {
      if (
        disabled ||
        isRefreshingRef.current ||
        event.touches.length !== 1 ||
        document.body.style.overflow === "hidden" ||
        isDocumentScrolled()
      ) {
        gestureStateRef.current = "ignored";
        return;
      }

      const container = containerRef.current;
      if (!container || !(event.target instanceof Node) || !container.contains(event.target)) {
        gestureStateRef.current = "ignored";
        return;
      }

      if (hasScrollableAncestor(event.target, container)) {
        gestureStateRef.current = "ignored";
        return;
      }

      const touch = event.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      gestureStateRef.current = "pending";
      pullDistanceRef.current = 0;
    }

    function handleTouchMove(event: TouchEvent) {
      const state = gestureStateRef.current;
      if (state === "idle" || state === "ignored" || isRefreshingRef.current) {
        return;
      }

      if (event.touches.length !== 1 || document.body.style.overflow === "hidden") {
        resetGesture();
        return;
      }

      const touch = event.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (state === "pending") {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
          return;
        }
        if (dy <= 0 || Math.abs(dx) >= Math.abs(dy) || isDocumentScrolled()) {
          gestureStateRef.current = "ignored";
          return;
        }
        gestureStateRef.current = "pulling";
        setIsPulling(true);
      }

      if (gestureStateRef.current === "pulling") {
        if (dy <= 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
          return;
        }
        if (event.cancelable) {
          event.preventDefault();
        }
        const damped = computeDampedPull(dy);
        pullDistanceRef.current = damped;
        setPullDistance(damped);
      }
    }

    function handleTouchEnd() {
      const wasPulling = gestureStateRef.current === "pulling";
      const distance = pullDistanceRef.current;
      gestureStateRef.current = "idle";
      setIsPulling(false);

      if (!wasPulling) {
        return;
      }

      if (distance >= PULL_THRESHOLD_PX && !isRefreshingRef.current) {
        isRefreshingRef.current = true;
        setIsRefreshing(true);
        pullDistanceRef.current = PULL_HOLD_PX;
        setPullDistance(PULL_HOLD_PX);

        Promise.allSettled([
          Promise.resolve().then(() => onRefreshRef.current()),
          new Promise<void>((resolve) => setTimeout(resolve, 350)),
        ]).finally(() => {
          isRefreshingRef.current = false;
          setIsRefreshing(false);
          pullDistanceRef.current = 0;
          setPullDistance(0);
        });
      } else {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    }

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [disabled]);

  const spacerHeight = isRefreshing ? PULL_HOLD_PX : pullDistance;
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD_PX);
  const indicatorOpacity = isRefreshing
    ? 1
    : Math.min(1, pullDistance / 32);
  const indicatorScale = isRefreshing ? 1 : 0.75 + 0.25 * progress;
  const iconRotationDeg = Math.round(progress * 270);

  return (
    <div ref={containerRef}>
      <div
        aria-live="polite"
        aria-label={isRefreshing ? "A atualizar..." : undefined}
        className={`flex items-center justify-center overflow-hidden ${
          isPulling ? "" : "transition-[height,opacity] duration-200 ease-out"
        }`}
        style={{
          height: `${spacerHeight}px`,
          opacity: indicatorOpacity,
        }}
      >
        <div
          className="flex h-10 w-10 items-center justify-center rounded-full border border-black/5 bg-white shadow-md"
          style={{
            transform: `scale(${indicatorScale})`,
          }}
        >
          <RefreshCw
            aria-hidden="true"
            strokeWidth={2.5}
            className={`h-4 w-4 text-[#C8102E] ${
              isRefreshing ? "animate-spin" : ""
            }`}
            style={
              isRefreshing
                ? undefined
                : { transform: `rotate(${iconRotationDeg}deg)` }
            }
          />
        </div>
      </div>

      {children}
    </div>
  );
}
