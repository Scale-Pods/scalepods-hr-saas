"use client";

import { useSyncExternalStore } from "react";

let currentGuideStep: string | null = null;
const listeners = new Set<() => void>();

export function setGuideStep(stepId: string | null): void {
  if (currentGuideStep === stepId) return;
  currentGuideStep = stepId;
  for (const listener of listeners) {
    listener();
  }
}

export function getGuideStepSnapshot(): string | null {
  return currentGuideStep;
}

export function useGuideStep(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => currentGuideStep,
    () => null,
  );
}

/**
 * Dispatches the channel refresh event so the VoiceGuide refetches
 * /api/voice/setup-status?fresh=1 immediately after a save.
 */
export function emitVoiceChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("sp:voice-changed"));
  }
}
