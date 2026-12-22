import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Zap,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Match the pathname exactly instead of also matching child routes. */
  exact?: boolean;
}

export const RECRUITER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/campaigns", label: "Campaigns", icon: FolderKanban },
  { href: "/whatsapp", label: "WhatsApp", icon: MessageSquare },
  { href: "/billing", label: "Usage & Billing", icon: Zap },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const INSIGHTS_NAV_ITEM: NavItem = {
  href: "/dashboard/insights",
  label: "Insights",
  icon: BarChart3,
};

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
