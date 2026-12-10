export type VoiceGuideStatus = "active" | "paused" | "done" | "skipped";

export interface VoiceGuideState {
  status: VoiceGuideStatus;
  stepId: string;
  maxStepId: string;
}

export type VoiceGuideEventType =
  | "step_viewed"
  | "step_completed"
  | "step_skipped"
  | "paused"
  | "resumed"
  | "skipped"
  | "done"
  | "restarted";

export interface SetupFlags {
  dialnexaAccountCreated?: boolean;
  dialnexaApiKeyAdded?: boolean;
  phoneNumberConfigured?: boolean;
  shareNumberEnabled?: boolean;
  agentTested?: boolean;
  agentPhoneLinked?: boolean;
  campaignReviewed?: boolean;
}

/**
 * Live workspace state returned by GET /api/voice/setup-status.
 * [FIELDS TBD] Expand as additional DialNexa telemetry is wired in.
 */
export interface Live {
  dialnexaConnected: boolean;
  kycConfirmed: boolean;
  phoneNumbersCount: number;
  agentsCount: number;
  voiceCampaignsCount: number;
  /** null when cannot be auto-detected from API */
  firstCallPlaced: boolean | null;
  flags: SetupFlags;
}

export interface Step {
  id: string;
  phase: "Welcome" | "Tour" | "Setup" | "Launch";
  href: string;
  hash?: string;
  nav?: string;
  title: string;
  lines: string[];
  links?: { label: string; href: string }[];
  check?: (s: Live) => boolean;
  checkLabel?: string;
  checks?: { label: string; ok: (s: Live) => boolean | null }[];
  callout?: { title: string; body: string };
  confirm?: string;
  flag?: keyof SetupFlags;
  confirms?: { label: string; flag: keyof SetupFlags; auto?: (s: Live) => boolean }[];
  optional?: boolean;
  modal?: boolean;
  support?: { title: string; body: string; subject: string; category: string };
}
