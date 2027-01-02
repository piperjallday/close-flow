"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import OperReachLogo from "./OperReachLogo";
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  PhoneCall,
  Building2,
  Megaphone,
  Share2,
  Globe,
  DollarSign,
  Contact2,
  CheckSquare,
  Workflow,
  BarChart3,
  Settings,
  LogOut,
  Search,
  Bell,
  Sparkles,
  BookOpen,
  Briefcase,
  ScrollText,
  X,
} from "lucide-react";
import { createClient } from "../lib/supabase/client";

const TEAM_LEAD_ONLY_HREFS = new Set(["/ads", "/social-media", "/landing-pages"]);

const NAV_ITEMS = [
{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Leads", href: "/leads", icon: Users },
  { label: "SMS Inbox", href: "/inbox", icon: MessageSquare },
  { label: "AI Call Center", href: "/call-center", icon: PhoneCall },
  { label: "Listings", href: "/listings", icon: Building2 },
  { label: "Ad Studio", href: "/ads", icon: Megaphone },
  { label: "Social Media", href: "/social-media", icon: Share2 },
  { label: "Landing Pages", href: "/landing-pages", icon: Globe },
  { label: "Deals", href: "/deals", icon: DollarSign },
  { label: "Contacts", href: "/contacts", icon: Contact2 },
  { label: "Tasks", href: "/tasks", icon: CheckSquare },
  { label: "Workflows", href: "/workflows", icon: Workflow },
  { label: "Reports", href: "/reports", icon: BarChart3 },
];

export default function AppShell({
  userEmail,
  searchPlaceholder = "Search leads by name or tag...",
  searchValue,
  searchQuery,
  notificationCount,
  onSearchChange,
  headerActions,
  children,
}: {
  userEmail: string;
  searchPlaceholder?: string;
  searchValue?: string;
  searchQuery?: string;
  notificationCount?: number;
  onSearchChange?: (val: string) => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [activeTenantId, setActiveTenantId] = useState<string>("");
  const [agentName, setAgentName] = useState<string>("");
  const [userRoleLabel, setUserRoleLabel] = useState<string>("Team Lead");
  const [rawUserRole, setRawUserRole] = useState<string>("admin");
  const isTeamLeadRole = rawUserRole === "admin" || rawUserRole === "owner" || rawUserRole === "team_lead";
  const [themeMode, setThemeMode] = useState<"dark" | "light">("dark");
  const [brandColor, setBrandColor] = useState<string>("#22c55e");

  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      title: string;
      detail: string;
      time: string;
      unread: boolean;
      href?: string;
    }>
  >([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [instantAlert, setInstantAlert] = useState<{
    id: string;
    heading: string;
    name: string;
    detail: string;
    ctaLabel: string;
    href: string;
  } | null>(null);

  const isLight = themeMode === "light";

  useEffect(() => {
    const savedMode = localStorage.getItem("operreach_theme_mode");
    const savedColor = localStorage.getItem("operreach_brand_color");
    if (savedMode === "light" || savedMode === "dark") setThemeMode(savedMode);
    if (savedColor) setBrandColor(savedColor);

    const handleThemeEvent = (e: Event) => {
      const custom = e as CustomEvent;
      const nextMode = custom.detail?.themeMode === "light" ? "light" : "dark";
      const nextColor = custom.detail?.brandColor || "#22c55e";
      setThemeMode(nextMode);
      setBrandColor(nextColor);
      if (typeof custom.detail?.agentName === "string") {
        setAgentName(custom.detail.agentName);
      }
      localStorage.setItem("operreach_theme_mode", nextMode);
      localStorage.setItem("operreach_brand_color", nextColor);
    };

    window.addEventListener("operreach:theme-updated", handleThemeEvent);
    window.addEventListener("closeflow:theme-updated", handleThemeEvent);
    return () => {
      window.removeEventListener("operreach:theme-updated", handleThemeEvent);
      window.removeEventListener("closeflow:theme-updated", handleThemeEvent);
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
    document.documentElement.style.setProperty("--brand-color", brandColor);
  }, [themeMode, brandColor]);

  useEffect(() => {
    let activeChannel: any = null;

    async function initGlobalNotifications() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from("users")
        .select("tenant_id, role")
        .eq("id", user.id)
        .maybeSingle();

      let tenantId = profile?.tenant_id;
      let role = profile?.role;

      if (!tenantId && user.email) {
        const { data: byEmail } = await supabase
          .from("users")
          .select("tenant_id, role")
          .eq("email", user.email)
          .maybeSingle();
        tenantId = byEmail?.tenant_id;
        role = byEmail?.role;
      }

      if (role) {
        const cleanR = String(role).toLowerCase().trim();
        setRawUserRole(cleanR);
        const prettyRole =
          cleanR === "admin" || cleanR === "owner" || cleanR === "team_lead"
            ? "Team Lead"
            : cleanR === "tc"
            ? "Transaction Coordinator"
            : cleanR === "assistant"
            ? "Assistant"
            : "Agent";
        setUserRoleLabel(prettyRole);
        if (
          cleanR !== "admin" &&
          cleanR !== "owner" &&
          cleanR !== "team_lead" &&
          TEAM_LEAD_ONLY_HREFS.has(pathname)
        ) {
          router.replace("/dashboard");
        }
      }

      if (!tenantId) return;
      setActiveTenantId(tenantId);

      const { data: tenantRow } = await supabase
        .from("tenants")
        .select("theme_mode, brand_color, agent_name")
        .eq("id", tenantId)
        .maybeSingle();

      if (tenantRow) {
        const dbMode = tenantRow.theme_mode === "light" ? "light" : "dark";
        const dbColor = tenantRow.brand_color || "#22c55e";
        setThemeMode(dbMode);
        setBrandColor(dbColor);
        if (typeof tenantRow.agent_name === "string") {
          setAgentName(tenantRow.agent_name);
        }
        localStorage.setItem("operreach_theme_mode", dbMode);
        localStorage.setItem("operreach_brand_color", dbColor);
      }

      const clearedAt =
        localStorage.getItem(`operreach_alerts_cleared_${tenantId}`) || "";

      const [{ data: recentLogs }, { data: recentLeads }] = await Promise.all([
        supabase
          .from("activity_logs")
          .select("id, title, detail, href, created_at")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("leads")
          .select("id, full_name, source, created_at, last_contacted_at")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(12),
      ]);

      const combinedBell = [
        ...(recentLogs || []).map((lg: any) => ({
          id: `log-${lg.id}`,
          title: lg.title,
          detail: lg.detail || "",
          ts: new Date(lg.created_at || 0).getTime(),
          time: new Date(lg.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          unread: !clearedAt || new Date(lg.created_at || 0).getTime() > new Date(clearedAt).getTime(),
          href: lg.href || "/logs",
        })),
        ...(recentLeads || []).map((l: any) => {
          const itemTime = new Date(l.last_contacted_at || l.created_at || 0).getTime();
          return {
            id: l.id,
            title: `New Lead: ${l.full_name || "Prospect"}`,
            detail: `Captured via ${l.source || "Direct"}`,
            ts: new Date(l.created_at || 0).getTime(),
            time: new Date(l.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
            unread: !clearedAt || itemTime > new Date(clearedAt).getTime(),
            href: "/leads",
          };
        }),
      ]
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 25);

      setNotifications(combinedBell);

      const channelName = `global-alerts-${tenantId}`;
      const existing = supabase
        .getChannels()
        .find((c) => c.topic === `realtime:${channelName}`);
      if (existing) supabase.removeChannel(existing);

      activeChannel = supabase
        .channel(channelName)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "tenants",
            filter: `id=eq.${tenantId}`,
          },
          (payload) => {
            const updatedTenant = payload.new as any;
            if (
              typeof updatedTenant?.agent_name === "string" ||
              updatedTenant?.agent_name === null
            ) {
              setAgentName(updatedTenant.agent_name || "");
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "leads",
            filter: `tenant_id=eq.${tenantId}`,
          },
          (payload) => {
            const lead = payload.new as any;
            const alertItem = {
              id: lead.id || String(Date.now()),
              title: `New Lead: ${lead.full_name || "Website Visitor"}`,
              detail: `Submitted ${lead.source || "Capture Form"}`,
              time: "Just now",
              unread: true,
              href: "/leads",
            };

            setNotifications((prev) => [alertItem, ...prev.slice(0, 19)]);
            setInstantAlert({
              id: alertItem.id,
              heading: "New Lead Captured — Auto-Converting!",
              name: lead.full_name || "New Prospect",
              detail: `via ${lead.source || "Lead Capture Form"}`,
              ctaLabel: "Open Lead & AI Concierge",
              href: "/leads",
            });
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "call_logs",
            filter: `tenant_id=eq.${tenantId}`,
          },
          (payload) => {
            const log = payload.new as any;
            const finished = ["completed", "voicemail", "transferred"].includes(
              log.status
            );
            if (!finished) return;

            const outcomeLabel = log.outcome || log.status;
            const alertItem = {
              id: `call-${log.id}-${log.status}`,
              title: `Call Complete (${outcomeLabel})`,
              detail: log.summary || `Dialed ${log.phone_dialed || "lead"}`,
              time: "Just now",
              unread: true,
              href: "/call-center",
            };

            setNotifications((prev) =>
              prev.some((n) => n.id === alertItem.id)
                ? prev
                : [alertItem, ...prev.slice(0, 19)]
            );

            if (
              outcomeLabel === "Hot Appointment" ||
              outcomeLabel === "Offer Ready" ||
              outcomeLabel === "Lender Transfer"
            ) {
              setInstantAlert({
                id: alertItem.id,
                heading: `AI Call Alert: ${outcomeLabel}`,
                name: log.phone_dialed || "Lead",
                detail: log.summary || "Ready for follow-up",
                ctaLabel: "View Call Transcript",
                href: "/call-center",
              });
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "call_sessions",
            filter: `tenant_id=eq.${tenantId}`,
          },
          (payload) => {
            const session = payload.new as any;
            if (session.status !== "completed") return;

            const alertItem = {
              id: `session-done-${session.id}`,
              title: `Session Complete: ${session.name}`,
              detail: `${session.connected_count || 0} connected • ${
                session.voicemail_count || 0
              } voicemails • ${session.hot_handoffs_count || 0} hot handoffs`,
              time: "Just now",
              unread: true,
              href: "/call-center",
            };

            setNotifications((prev) =>
              prev.some((n) => n.id === alertItem.id)
                ? prev
                : [alertItem, ...prev.slice(0, 19)]
            );

            setInstantAlert({
              id: alertItem.id,
              heading: "AI Dialer Session Complete!",
              name: session.name || "Outbound Session",
              detail: `${session.connected_count || 0} live calls • ${
                session.hot_handoffs_count || 0
              } hot handoffs ready`,
              ctaLabel: "Review Session Results",
              href: "/call-center",
            });
          }
        )
        .subscribe();
    }

    initGlobalNotifications();

    return () => {
      if (activeChannel) supabase.removeChannel(activeChannel);
    };
  }, [supabase]);

  const unreadCount =
    typeof notificationCount === "number"
      ? notificationCount
      : notifications.filter((n) => n.unread).length;

  const handleOpenBell = () => {
    setBellOpen((prev) => !prev);
  };

  const handleClearAllAlerts = () => {
    const nowIso = new Date().toISOString();
    if (activeTenantId) {
      localStorage.setItem(
        `operreach_alerts_cleared_${activeTenantId}`,
        nowIso
      );
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  const headerDisplayName =
    agentName.trim() || userEmail?.split("@")[0] || "Agent";
  const avatarInitial = headerDisplayName.charAt(0).toUpperCase();

  return (
    <div
      data-theme={themeMode}
      style={{ "--brand-color": brandColor } as React.CSSProperties}
      className={`min-h-screen flex transition-colors ${
        isLight ? "bg-slate-50 text-slate-900" : "bg-[#111315] text-white"
      }`}
    >
      {/* Left Sidebar */}
      <aside
        className={`w-60 shrink-0 border-r sticky top-0 h-screen overflow-y-auto flex flex-col transition-colors ${
          isLight
            ? "bg-white border-slate-200"
            : "bg-[#14171A] border-gray-800"
        }`}
      >
        <div
          className={`h-14 px-4 flex items-center border-b shrink-0 ${
            isLight ? "border-slate-200" : "border-gray-800"
          }`}
        >
          <Link href="/dashboard" className="truncate">
            <OperReachLogo size="sm" showSubtext={false} />
          </Link>
        </div>

        <nav className="p-2.5 space-y-0.5">
          {NAV_ITEMS.filter((item) => isTeamLeadRole || !TEAM_LEAD_ONLY_HREFS.has(item.href)).map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                style={
                  isActive
                    ? {
                        backgroundColor: `${brandColor}1f`,
                        color: brandColor,
                        borderColor: `${brandColor}4d`,
                      }
                    : undefined
                }
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                  isActive
                    ? "border-current"
                    : isLight
                    ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div
            className={`pt-2.5 mt-2.5 border-t space-y-0.5 ${
              isLight ? "border-slate-200" : "border-gray-800"
            }`}
          >
            <Link
              href="/logs"
              style={
                pathname === "/logs"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                pathname === "/logs"
                  ? "border-current"
                  : isLight
                  ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <ScrollText size={16} />
              <span>Activity Logs</span>
            </Link>
            <Link
              href="/guide"
              style={
                pathname === "/guide"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                pathname === "/guide"
                  ? "border-current"
                  : isLight
                  ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <BookOpen size={16} />
              <span>How-To Guide</span>
            </Link>
            <Link
              href="/support"
              style={
                pathname === "/support"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                pathname === "/support"
                  ? "border-current"
                  : isLight
                  ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Sparkles size={16} />
              <span>Support</span>
            </Link>
            <Link
              href="/settings"
              style={
                pathname === "/settings"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                pathname === "/settings"
                  ? "border-current"
                  : isLight
                  ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Settings size={16} />
              <span>Settings</span>
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                isLight
                  ? "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
          </div>
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Global Top Header */}
        <header
          className={`h-14 border-b px-6 flex items-center justify-between gap-4 relative z-30 transition-colors ${
            isLight
              ? "bg-white border-slate-200"
              : "bg-[#14171A] border-gray-800"
          }`}
        >
          <div className="relative w-full max-w-sm">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={searchValue ?? searchQuery ?? ""}
              onChange={(e) => onSearchChange?.(e.target.value)}
              placeholder={searchPlaceholder}
              className={`w-full border rounded-xl pl-9 pr-3.5 py-1.5 text-xs outline-none transition-colors ${
                isLight
                  ? "bg-slate-100 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-emerald-500"
                  : "bg-[#111315] border-gray-800 text-white placeholder-gray-500 focus:border-green-500"
              }`}
            />
          </div>

          <div className="flex items-center gap-3">
            {headerActions}

            <Link
              href="/drip"
              style={
                pathname === "/drip"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors border ${
                pathname === "/drip"
                  ? "border-current"
                  : isLight
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:text-white hover:bg-emerald-500/25"
              }`}
            >
              <Sparkles size={15} />
              <span>Drip</span>
            </Link>

            <Link
              href="/vendors"
              style={
                pathname === "/logs"
                  ? {
                      backgroundColor: `${brandColor}1f`,
                      color: brandColor,
                      borderColor: `${brandColor}4d`,
                    }
                  : undefined
              }
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                pathname === "/logs"
                  ? "border-current"
                  : isLight
                  ? "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
              }`}
            >
              <Briefcase size={16} />
              <span>Vendor List</span>
            </Link>


            {/* Global Synced Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={handleOpenBell}
                className={`relative p-2 rounded-xl border cursor-pointer transition-colors ${
                  isLight
                    ? "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900"
                    : "bg-[#111315] border-gray-800 text-gray-300 hover:text-white"
                }`}
                aria-label="Notifications"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span
                    style={{ backgroundColor: brandColor }}
                    className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold flex items-center justify-center"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div
                  className={`absolute right-0 mt-2 w-80 border rounded-2xl shadow-2xl overflow-hidden z-50 ${
                    isLight
                      ? "bg-white border-slate-200 text-slate-900"
                      : "bg-[#24282B] border-gray-700 text-white"
                  }`}
                >
                  <div
                    className={`px-4 py-3 border-b flex items-center justify-between ${
                      isLight ? "border-slate-200" : "border-gray-800"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      Live Lead, SMS &amp; Call Alerts
                    </span>
                    <div className="flex items-center gap-3">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAllAlerts}
                          style={{ color: brandColor }}
                          className="text-[11px] hover:underline cursor-pointer font-medium"
                        >
                          Clear all
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setBellOpen(false)}
                        className="text-gray-400 hover:opacity-80 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  <div
                    className={`max-h-72 overflow-y-auto divide-y ${
                      isLight ? "divide-slate-100" : "divide-gray-800"
                    }`}
                  >
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-gray-400">
                        No recent alerts.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href || "/leads"}
                          onClick={() => setBellOpen(false)}
                          className={`block p-3.5 transition-colors ${
                            isLight ? "hover:bg-slate-50" : "hover:bg-white/5"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{n.title}</span>
                            <span className="text-[10px] text-gray-400">
                              {n.time}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] mt-0.5 line-clamp-2 ${
                              isLight ? "text-slate-500" : "text-gray-400"
                            }`}
                          >
                            {n.detail}
                          </p>
                        </Link>
                      ))
                    )}
                  </div>
                  <Link
                    href="/vendors"
                    onClick={() => setBellOpen(false)}
                    style={{ color: brandColor }}
                    className={`block px-4 py-2.5 text-center text-xs font-semibold border-t transition-colors ${
                      isLight
                        ? "border-slate-200 bg-slate-50 hover:bg-slate-100"
                        : "border-gray-800 bg-[#1A1D1F] hover:bg-white/5"
                    }`}
                  >
                    View All Activity Logs →
                  </Link>
                </div>
              )}
            </div>

            <div
              className={`flex items-center gap-2.5 pl-2 border-l ${
                isLight ? "border-slate-200" : "border-gray-800"
              }`}
            >
              <div
                style={{
                  backgroundColor: `${brandColor}22`,
                  borderColor: `${brandColor}55`,
                  color: brandColor,
                }}
                className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold uppercase"
              >
                {avatarInitial}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-xs font-medium truncate max-w-[140px]">
                  {headerDisplayName}
                </div>
                <div className="text-[10px] text-gray-400">{userRoleLabel}</div>
              </div>
            </div>
          </div>
        </header>

        {/* Global Instant Toast Banner */}
        {instantAlert && (
          <div
            className={`fixed bottom-5 right-5 z-50 border rounded-2xl p-4 shadow-2xl max-w-sm flex items-start gap-3 ${
              isLight
                ? "bg-white border-emerald-500 text-slate-900"
                : "bg-[#24282B] border-green-500 text-white"
            }`}
          >
            <div
              style={{ backgroundColor: brandColor }}
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
            >
              <Sparkles size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold">{instantAlert.heading}</div>
              <p
                className={`text-xs mt-0.5 line-clamp-2 ${
                  isLight ? "text-slate-600" : "text-gray-300"
                }`}
              >
                <strong>{instantAlert.name}</strong> — {instantAlert.detail}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <Link
                  href={instantAlert.href}
                  onClick={() => setInstantAlert(null)}
                  style={{ backgroundColor: brandColor }}
                  className="text-white text-[11px] font-semibold px-3 py-1 rounded-lg"
                >
                  {instantAlert.ctaLabel}
                </Link>
                <button
                  type="button"
                  onClick={() => setInstantAlert(null)}
                  className="text-[11px] text-gray-400 hover:opacity-80 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}