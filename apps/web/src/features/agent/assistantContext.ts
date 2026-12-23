"use client";

import { useSyncExternalStore } from "react";

export interface AssistantErrorEntry {
  message: string;
  source?: string;
  timestamp: string;
}

export interface AssistantContextSnapshot {
  pageKey: string | null;
  pageData: Record<string, unknown>;
  recentErrors: AssistantErrorEntry[];
}

const MAX_RECENT_ERRORS = 5;

let snapshot: AssistantContextSnapshot = {
  pageKey: null,
  pageData: {},
  recentErrors: [],
};

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AssistantContextSnapshot {
  return snapshot;
}

/**
 * Publishes non-sensitive UI state from the active page/component so the
 * dashboard chat assistant can diagnose what the user is currently seeing.
 */
export function setAssistantPageContext(pageKey: string, pageData: Record<string, unknown>) {
  snapshot = {
    ...snapshot,
    pageKey,
    pageData,
  };
  emitChange();
}

/**
 * Clears the current page context when a page/component unmounts.
 */
export function clearAssistantPageContext(pageKey?: string) {
  if (pageKey && snapshot.pageKey !== pageKey) return;
  snapshot = {
    ...snapshot,
    pageKey: null,
    pageData: {},
  };
  emitChange();
}

/**
 * Records a recent client-side error (e.g., failed API call or validation error)
 * so the assistant can explain why an action failed when the user asks.
 */
export function recordAssistantError(message: string, source?: string) {
  const trimmed = message.trim();
  if (!trimmed) return;

  const nextEntry: AssistantErrorEntry = {
    message: trimmed.slice(0, 400),
    source,
    timestamp: new Date().toISOString(),
  };

  const deduped = snapshot.recentErrors.filter((e) => e.message !== nextEntry.message);
  snapshot = {
    ...snapshot,
    recentErrors: [nextEntry, ...deduped].slice(0, MAX_RECENT_ERRORS),
  };
  emitChange();
}

export function useAssistantContext(): AssistantContextSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
