"use client";

import { createContext, useContext } from "react";

import {
  DEFAULT_CLIENT_ASSISTANT,
  type ClientAssistantBranding,
} from "@/lib/ai/assistant-branding-shared";

export type HarlyAIContextValue = {
  /** Whether the AI panel is currently open. */
  open: boolean;
  /** Toggle the panel. Wired to the bottom-right launcher and ⌘K. */
  toggle: () => void;
  /** False when the workspace has no usable AI config; the panel then explains how to turn it on. */
  enabled: boolean;
  /** True when the viewer may open AI settings (drives "Connect an AI provider" links). */
  canConfigure: boolean;
  /** Open the panel and send `text` as a new turn (command menu hand-off). */
  ask: (text: string) => void;
  /** Workspace branding of the assistant (name, avatar, "Powered by" flag). */
  assistant: ClientAssistantBranding;
};

export const HarlyAIContext = createContext<HarlyAIContextValue>({
  open: false,
  toggle: () => {},
  enabled: false,
  canConfigure: false,
  ask: () => {},
  assistant: DEFAULT_CLIENT_ASSISTANT,
});

/** Read by anything that opens the panel (launcher, command menu). */
export function useHarlyAI() {
  return useContext(HarlyAIContext);
}

/** Avatar for the assistant: the workspace's upload, or the Plomum symbol. */
export function AssistantAvatar({
  avatarUrl,
  size,
  className,
}: {
  avatarUrl: string | null;
  size: number;
  className?: string;
}) {
  if (avatarUrl) {
    return (
      // Plain <img>: workspace uploads live on arbitrary storage hosts.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt=""
        width={size}
        height={size}
        className={className}
        style={{ objectFit: "cover" }}
      />
    );
  }
  // Default: simbolo oficial Plomum, variante por fundo (manual v2.1).
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/plomum/icon_dark.svg"
        alt=""
        width={size}
        height={size}
        className={`${className ?? ""} dark:hidden`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/plomum/icon_light.svg"
        alt=""
        width={size}
        height={size}
        className={`${className ?? ""} hidden dark:block`}
      />
    </>
  );
}
