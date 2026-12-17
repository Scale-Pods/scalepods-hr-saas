"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { HireDeviceType, HireEventType } from "@/lib/analytics/config";
import { sanitizeClickLabel } from "@/lib/analytics/path-sanitizer";
import { useConsent } from "./ConsentContext";

interface QueuedEvent {
  type: HireEventType;
  path: string;
  referrer?: string;
  device: HireDeviceType;
  x?: number;
  y?: number;
  pageHeight?: number;
  clickLabel?: string | null;
  isDeadClick?: boolean;
  visibleMs?: number;
  maxScrollPct?: number;
}

const INTERACTIVE_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "label",
  "summary",
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="radio"]',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(",");

function getDeviceType(): HireDeviceType {
  const w = window.innerWidth;
  if (w < 768) return "mobile";
  if (w < 1024) return "tablet";
  return "desktop";
}

function getScrollMetrics(): { scrollTop: number; pageHeight: number; viewportHeight: number } {
  const docEl = document.documentElement;
  const winHeight = window.innerHeight || docEl.clientHeight || 1;
  const docScrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0);

  if (docScrollHeight > winHeight + 24) {
    return {
      scrollTop: window.scrollY || docEl.scrollTop || 0,
      pageHeight: docScrollHeight,
      viewportHeight: winHeight,
    };
  }

  // Fallback: detect inner scrollable container (e.g. dashboard main/overflow container)
  const candidates = document.querySelectorAll<HTMLElement>(
    "[data-scroll-container], main, [class*='overflow-y-auto']",
  );
  let best: HTMLElement | null = null;
  let bestDelta = 0;

  for (const el of candidates) {
    const delta = el.scrollHeight - el.clientHeight;
    if (delta > 24 && delta > bestDelta) {
      best = el;
      bestDelta = delta;
    }
  }

  if (best) {
    return {
      scrollTop: best.scrollTop,
      pageHeight: best.scrollHeight,
      viewportHeight: best.clientHeight || winHeight,
    };
  }

  return {
    scrollTop: window.scrollY || 0,
    pageHeight: docScrollHeight || winHeight,
    viewportHeight: winHeight,
  };
}

function isInteractiveElement(target: Element): boolean {
  return Boolean(target.closest(INTERACTIVE_SELECTOR));
}

function extractClickLabel(target: Element): string | null {
  if (target.closest("[data-private], table")) {
    return null;
  }

  const tracked = target.closest<HTMLElement>("[data-track]");
  if (tracked) {
    const attr = tracked.getAttribute("data-track");
    if (attr) return sanitizeClickLabel(attr);
  }

  const interactive = target.closest<HTMLElement>(INTERACTIVE_SELECTOR) || (target as HTMLElement);
  if (interactive.closest("[data-private], table")) {
    return null;
  }

  const aria = interactive.getAttribute("aria-label");
  if (aria) return sanitizeClickLabel(aria);

  const text = interactive.textContent;
  return sanitizeClickLabel(text);
}

function createVisitUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function HireTracker() {
  const pathname = usePathname();
  const { consent, ready } = useConsent();

  // Visit ID lives strictly in tab memory — never written to storage or cookies.
  const visitIdRef = useRef<string | null>(null);
  const queueRef = useRef<QueuedEvent[]>([]);
  const currentPathRef = useRef<string>(pathname || "/");
  const visibleMsRef = useRef<number>(0);
  const visibleStartRef = useRef<number | null>(null);
  const maxScrollPctRef = useRef<number>(0);
  const recentClicksRef = useRef<Array<{ x: number; y: number; t: number }>>([]);
  const initialPageviewSentRef = useRef<boolean>(false);

  const flush = useRef(() => {
    if (!visitIdRef.current || queueRef.current.length === 0) return;
    if (typeof navigator === "undefined" || typeof navigator.sendBeacon !== "function") return;

    const batch = queueRef.current.splice(0, 50);
    const blob = new Blob([JSON.stringify({ visitId: visitIdRef.current, events: batch })], {
      type: "application/json",
    });
    navigator.sendBeacon("/api/hire/collect", blob);
  });

  useEffect(() => {
    if (!ready || !consent) return;
    // Never run inside iframes (e.g. heatmap preview)
    if (typeof window === "undefined" || window.self !== window.top) return;

    if (!visitIdRef.current) {
      visitIdRef.current = createVisitUuid();
    }

    const updateScrollDepth = () => {
      const { scrollTop, pageHeight, viewportHeight } = getScrollMetrics();
      if (pageHeight <= 0) return;
      const pct = Math.min(
        100,
        Math.max(0, Math.round(((scrollTop + viewportHeight) / pageHeight) * 100)),
      );
      if (pct > maxScrollPctRef.current) {
        maxScrollPctRef.current = pct;
      }
    };

    const startVisibleTimer = () => {
      if (document.visibilityState === "visible" && visibleStartRef.current === null) {
        visibleStartRef.current = Date.now();
      }
    };

    const pauseVisibleTimer = () => {
      if (visibleStartRef.current !== null) {
        visibleMsRef.current += Math.max(0, Date.now() - visibleStartRef.current);
        visibleStartRef.current = null;
      }
    };

    startVisibleTimer();
    updateScrollDepth();

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        pauseVisibleTimer();
        updateScrollDepth();
        queueRef.current.push({
          type: "leave",
          path: currentPathRef.current,
          device: getDeviceType(),
          visibleMs: visibleMsRef.current,
          maxScrollPct: maxScrollPctRef.current,
          pageHeight: getScrollMetrics().pageHeight,
        });
        flush.current();
      } else {
        startVisibleTimer();
      }
    };

    const handlePageHide = () => {
      pauseVisibleTimer();
      updateScrollDepth();
      queueRef.current.push({
        type: "leave",
        path: currentPathRef.current,
        device: getDeviceType(),
        visibleMs: visibleMsRef.current,
        maxScrollPct: maxScrollPctRef.current,
        pageHeight: getScrollMetrics().pageHeight,
      });
      flush.current();
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-no-track]")) return;

      const winW = window.innerWidth || 1;
      const { scrollTop, pageHeight } = getScrollMetrics();
      const x = Math.max(0, Math.min(1000, Math.round((e.clientX / winW) * 1000)));
      const y = Math.max(0, Math.round(e.clientY + scrollTop));
      const clickLabel = extractClickLabel(target);
      const isDeadClick = !isInteractiveElement(target);
      const device = getDeviceType();

      queueRef.current.push({
        type: "click",
        path: currentPathRef.current,
        device,
        x,
        y,
        pageHeight,
        clickLabel,
        isDeadClick,
      });

      const now = Date.now();
      recentClicksRef.current = recentClicksRef.current.filter((c) => now - c.t <= 1000);
      recentClicksRef.current.push({ x: e.clientX, y: e.clientY, t: now });

      const inSameSpot = recentClicksRef.current.filter(
        (c) => Math.hypot(c.x - e.clientX, c.y - e.clientY) <= 24,
      );
      if (inSameSpot.length >= 3) {
        recentClicksRef.current = [];
        queueRef.current.push({
          type: "rage",
          path: currentPathRef.current,
          device,
          x,
          y,
          pageHeight,
          clickLabel,
          isDeadClick,
        });
      }
    };

    window.addEventListener("scroll", updateScrollDepth, { passive: true, capture: true });
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("click", handleClick, true);

    const interval = window.setInterval(() => {
      flush.current();
    }, 5000);

    return () => {
      window.removeEventListener("scroll", updateScrollDepth, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("click", handleClick, true);
      window.clearInterval(interval);
    };
  }, [ready, consent]);

  // Track route changes & initial pageview once consent is present
  useEffect(() => {
    if (!ready || !consent) return;
    if (typeof window === "undefined" || window.self !== window.top) return;

    const nextPath = pathname || "/";
    if (initialPageviewSentRef.current && currentPathRef.current !== nextPath) {
      if (visibleStartRef.current !== null) {
        visibleMsRef.current += Math.max(0, Date.now() - visibleStartRef.current);
      }
      queueRef.current.push({
        type: "leave",
        path: currentPathRef.current,
        device: getDeviceType(),
        visibleMs: visibleMsRef.current,
        maxScrollPct: maxScrollPctRef.current,
        pageHeight: getScrollMetrics().pageHeight,
      });
    }

    currentPathRef.current = nextPath;
    visibleMsRef.current = 0;
    visibleStartRef.current = document.visibilityState === "visible" ? Date.now() : null;
    maxScrollPctRef.current = 0;

    queueRef.current.push({
      type: "pageview",
      path: nextPath,
      referrer: !initialPageviewSentRef.current ? document.referrer : undefined,
      device: getDeviceType(),
      pageHeight: getScrollMetrics().pageHeight,
    });
    initialPageviewSentRef.current = true;
  }, [pathname, ready, consent]);

  return null;
}
