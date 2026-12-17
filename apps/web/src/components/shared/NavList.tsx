"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useVoiceGuide } from "@/components/voice/guide/voice-guide";
import { cn } from "@/lib/utils";
import { INSIGHTS_NAV_ITEM, isNavItemActive, RECRUITER_NAV } from "./nav-items";

export interface NavListProps {
  pathname: string;
  collapsed?: boolean;
  showInsights?: boolean;
  onNavigate?: () => void;
}

/**
 * Primary recruiter navigation. Takes `pathname` as a prop (instead of calling
 * `usePathname`) so active-state rendering is trivially testable and reusable
 * in both the desktop rail and the mobile sheet.
 */
export function NavList({
  pathname,
  collapsed = false,
  showInsights = false,
  onNavigate,
}: NavListProps) {
  const { isLocked, highlight } = useVoiceGuide();
  const items = showInsights ? [...RECRUITER_NAV, INSIGHTS_NAV_ITEM] : RECRUITER_NAV;

  return (
    <nav className="flex flex-col gap-1" aria-label="Primary">
      {collapsed ? (
        <div className="mx-3 mb-1 h-px bg-sidebar-border" />
      ) : (
        <p className="nav-section-label">Recruiter</p>
      )}
      {items.map((item) => {
        const active = isNavItemActive(pathname, item);
        const locked = isLocked(item.href);
        const highlighted = highlight === item.href;
        const Icon = item.icon;
        const label = (
          <span className={cn("flex w-full items-center gap-2.5", collapsed && "justify-center")}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            <span className={cn("flex-1", collapsed && "hidden")}>{item.label}</span>
            {locked && !collapsed && (
              <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
            )}
          </span>
        );

        if (locked) {
          return (
            <div
              key={item.href}
              aria-disabled="true"
              title="Complete the current setup step to unlock"
              className={cn(
                "nav-item opacity-50 cursor-not-allowed select-none",
                collapsed && "justify-center px-2",
              )}
            >
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>{label}</TooltipTrigger>
                  <TooltipContent side="right">{item.label} (Locked)</TooltipContent>
                </Tooltip>
              ) : (
                label
              )}
            </div>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={true}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "nav-item",
              collapsed && "justify-center px-2",
              active && "nav-item-active",
              highlighted && "ring-2 ring-primary/60 bg-primary/10",
            )}
          >
            {collapsed ? (
              <Tooltip>
                <TooltipTrigger asChild>{label}</TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            ) : (
              label
            )}
          </Link>
        );
      })}
    </nav>
  );
}
