"use client";

import OutreachHoursCard from "@/components/settings/OutreachHoursCard";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import TourAndAlertSettings from "@/components/TourAndAlertSettings";
import LeadDistributionTools from "@/components/LeadDistributionTools";
import EmailSignatureGeneratorCard from "@/components/EmailSignatureGeneratorCard";
import MetaAdAccountCard from "@/components/MetaAdAccountCard";
import { TwilioOnboardingCard } from "../../components/TwilioOnboardingCard";
import ConnectedEmailCard from "@/components/ConnectedEmailCard";
import {
  Building2,
  Users,
  UserPlus,
  Sparkles,
  Check,
  Trash2,
  Shield,
  CreditCard,
  Copy,
  MailCheck,
  Landmark,
  MessageSquareText,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Palette,
  Sun,
  Moon,
  Link as LinkIcon,
  Share2,
  Upload,
  Image as ImageIcon,
  UserCircle2,
  ChevronDown,
  ChevronUp,
  Send,
  ExternalLink,
  Loader2,
  X,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
import { startSubscriptionCheckout } from "../../lib/billing";
import { formatE164 } from "@/lib/formatE164";
import { BROKERAGE_PRESETS, type BrokeragePreset } from "@/lib/brokeragePresets";

const PLANS = [
  {
    id: "agent",
    name: "Solo Agent",
    badge: "14-Day Free Trial",
    price: "$99",
    bundlePrice: "$79",
    period: "/month",
    description:
      "Built for independent producing agents to capture leads, run AI qualification, and replace Listings to Leads & Homebot.",
    features: [
      "14-day free trial, then $99/mo",
      "Up to 2 team seats",
      "Public Property & Home Valuation Capture Pages",
      "Autonomous AI Voice & SMS Qualifier",
      "Interactive Google Maps Listing Inventory",
    ],
  },
  {
    id: "team",
    name: "Pro Team",
    badge: "Most Popular",
    price: "$299",
    bundlePrice: "$239",
    period: "/month",
    description:
      "Real-time multi-user pipeline sync, automated lender warm-transfer routing, and executive brokerage analytics.",
    features: [
      "14-day free trial, then $299/mo",
      "Up to 10 team seats with role permissions",
      "Real-Time Multi-User Pipeline Sync",
      "Partner Lender Routing & Warm-Transfer Fallback",
      "Behavioral Intent Scoring & Priority Alerts",
    ],
  },
  {
    id: "brokerage",
    name: "White-Label Brokerage",
    badge: "Unlimited Seats",
    price: "$599",
    bundlePrice: "$479",
    period: "/month",
    description:
      "Full white-label workspace with custom Dark/Light mode, brand accent colors, and unlimited seats across your office.",
    features: [
      "14-day free trial, then $599/mo",
      "Unlimited agent & admin seats",
      "White-Label Custom Theme & Brand Accent Colors",
      "Isolated Multi-Tenant Workspace Security",
      "Priority Onboarding & Dedicated Support",
    ],
  },
];

const BRAND_SWATCHES = [
  { label: "OperReach Emerald", hex: "#22c55e" },
  { label: "Royal Blue", hex: "#3b82f6" },
  { label: "Luxury Gold", hex: "#eab308" },
  { label: "Crimson Red", hex: "#ef4444" },
  { label: "Modern Violet", hex: "#8b5cf6" },
  { label: "Coastal Teal", hex: "#14b8a6" },
];

type SocialAutoPostConfig = {
  auto_post_new_listings: boolean;
  facebook: boolean;
  instagram: boolean;
  youtube_shorts: boolean;
  linkedin: boolean;
  tiktok: boolean;
};

type OAuthAvailability = {
  meta: boolean;
  google: boolean;
  tiktok: boolean;
  linkedin: boolean;
};

interface TestPostChannelResult {
  channel: string;
  label: string;
  ok: boolean;
  postId?: string;
  permalink?: string;
  detail: string;
}

const DEFAULT_SOCIAL_AUTOPOST: SocialAutoPostConfig = {
  auto_post_new_listings: true,
  facebook: true,
  instagram: true,
  youtube_shorts: false,
  linkedin: false,
  tiktok: false,
};

function extractHandle(url: string, fallback: string): string {
  const clean = (url || "").trim();
  if (!clean) return fallback;
  try {
    const parts = clean.replace(/\/+$/, "").split("/");
    const last = parts[parts.length - 1];
    if (last && !last.includes(".")) {
      return last.startsWith("@") ? last : `@${last}`;
    }
  } catch {}
  return fallback;
}

export default function SettingsClient({
  currentUserId,
  userEmail,
  currentUserRole,
  tenantId,
  initialWorkspaceName,
  initialAgentName = "",
  initialAgentHeadshotUrl = "",
  initialAgentSlogan = "",
  initialLicensedStates = "",
  initialBrokerageLogoUrl = "",
  initialOperDealBundle = false,
  initialPlanTier,
  initialSubscriptionStatus,
  initialTrialEndsAt,
  isUnlimited = false,
  initialThemeMode = "dark",
  initialBrandColor = "#22c55e",
  initialOpeningScript,
  initialFacebookUrl = "",
  initialXUrl = "",
  initialInstagramUrl = "",
  initialYoutubeUrl = "",
  initialLinkedinUrl = "",
  initialTiktokUrl = "",
  initialMetaPageId = "",
  initialMetaAccessToken = "",
  initialLinkedinAccessToken = "",
  initialTiktokAccessToken = "",
  initialSocialWebhookUrl = "",
  initialMembers,
  initialInvites,
  initialLenders,
}: {
  currentUserId: string;
  userEmail: string;
  currentUserRole: string;
  tenantId: string;
  initialWorkspaceName: string;
  initialAgentName?: string;
  initialAgentHeadshotUrl?: string;
  initialAgentSlogan?: string;
  initialLicensedStates?: string;
  initialBrokerageLogoUrl?: string;
  initialOperDealBundle?: boolean;
  initialPlanTier: string;
  initialSubscriptionStatus: string;
  initialTrialEndsAt: string | null;
  isUnlimited?: boolean;
  initialThemeMode?: string;
  initialBrandColor?: string;
  initialOpeningScript: string;
  initialFacebookUrl?: string;
  initialXUrl?: string;
  initialInstagramUrl?: string;
  initialYoutubeUrl?: string;
  initialLinkedinUrl?: string;
  initialTiktokUrl?: string;
  initialMetaPageId?: string;
  initialMetaAccessToken?: string;
  initialLinkedinAccessToken?: string;
  initialTiktokAccessToken?: string;
  initialSocialWebhookUrl?: string;
  initialMembers: any[];
  initialInvites: any[];
  initialLenders: any[];
}) {
  const router = useRouter();
  const supabase = createClient();
  const isAdmin = ["admin", "owner", "team_lead"].includes(String(currentUserRole || "").toLowerCase());

  const [paywallReason, setPaywallReason] = useState<string | null>(null);

  const [agentName, setAgentName] = useState(initialAgentName);
  const [agentHeadshotUrl, setAgentHeadshotUrl] = useState(
    initialAgentHeadshotUrl
  );
  const [uploadingHeadshot, setUploadingHeadshot] = useState(false);
  const [workspaceName, setWorkspaceName] = useState(initialWorkspaceName);
  const [agentSlogan, setAgentSlogan] = useState(initialAgentSlogan);
  const [licensedStates, setLicensedStates] = useState(initialLicensedStates);
  const [brokerageLogoUrl, setBrokerageLogoUrl] = useState(
    initialBrokerageLogoUrl
  );
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [themeMode, setThemeMode] = useState(initialThemeMode || "dark");
  const [brandColor, setBrandColor] = useState(initialBrandColor || "#22c55e");
  const [openingScript, setOpeningScript] = useState(initialOpeningScript);

  // Public Social URLs (Auto-filled from OAuth connections unless manually overridden)
  const [facebookUrl, setFacebookUrl] = useState(initialFacebookUrl);
  const [instagramUrl, setInstagramUrl] = useState(initialInstagramUrl);
  const [youtubeUrl, setYoutubeUrl] = useState(initialYoutubeUrl);
  const [linkedinUrl, setLinkedinUrl] = useState(initialLinkedinUrl);
  const [tiktokUrl, setTiktokUrl] = useState(initialTiktokUrl);
  const [showPublicProfileOverrides, setShowPublicProfileOverrides] =
    useState(false);

  // Connected Social Account Status (Read-only from OAuth — no manual token inputs)
  const [metaPageId, setMetaPageId] = useState(initialMetaPageId);
  const [metaPageName, setMetaPageName] = useState("");
  const [metaInstagramUsername, setMetaInstagramUsername] = useState("");
  const [metaUserName, setMetaUserName] = useState("");
  const [hasMetaConnected, setHasMetaConnected] = useState(Boolean(initialMetaAccessToken));
  const [youtubeConnected, setYoutubeConnected] = useState(false);
  const [youtubeChannelTitle, setYoutubeChannelTitle] = useState("");
  const [hasLinkedinConnected, setHasLinkedinConnected] = useState(Boolean(initialLinkedinAccessToken));
  const [hasTiktokConnected, setHasTiktokConnected] = useState(Boolean(initialTiktokAccessToken));
  const [disconnectingPlatform, setDisconnectingPlatform] = useState<string | null>(null);
  const hasWebhookConnected = Boolean(initialSocialWebhookUrl);

  const [socialAutoPost, setSocialAutoPost] = useState<SocialAutoPostConfig>(
    DEFAULT_SOCIAL_AUTOPOST
  );
  const [savingSocialToggle, setSavingSocialToggle] = useState(false);
  const [socialToggleSavedMsg, setSocialToggleSavedMsg] = useState("");
  const [socialSetupNotice, setSocialSetupNotice] = useState("");
  const [oauthConfigured, setOauthConfigured] = useState<OAuthAvailability>({
    meta: true,
    google: false,
    tiktok: false,
    linkedin: false,
  });

  // 1-Click Send Test Post Modal State
  const [showTestPostModal, setShowTestPostModal] = useState(false);
  const [testPostChannels, setTestPostChannels] = useState<string[]>([
    "facebook",
    "instagram",
  ]);
  const [testPostCaption, setTestPostCaption] = useState("");
  const [sendingTestPost, setSendingTestPost] = useState(false);
  const [testPostResults, setTestPostResults] = useState<
    TestPostChannelResult[] | null
  >(null);
  const [testPostError, setTestPostError] = useState("");

  const [isSavingWorkspace, setIsSavingWorkspace] = useState(false);
  const [workspaceSavedMsg, setWorkspaceSavedMsg] = useState("");
  const [workspaceErrorMsg, setWorkspaceErrorMsg] = useState("");

  // Billing & OperDeal Multi-App Bundle State
  const [planTier, setPlanTier] = useState(initialPlanTier);
  const [subStatus, setSubStatus] = useState(initialSubscriptionStatus);
  const [hasOperDealBundle, setHasOperDealBundle] = useState(
    initialOperDealBundle
  );
  const [billingLoading, setBillingLoading] = useState<string | null>(null);
  const [billingNotice, setBillingNotice] = useState("");

  // Partner Lenders State
  const [lenders, setLenders] = useState(initialLenders);
  const [newLender, setNewLender] = useState({
    full_name: "",
    company: "",
    email: "",
    phone: "",
  });
  const [isAddingLender, setIsAddingLender] = useState(false);
  const [editingLenderId, setEditingLenderId] = useState<string | null>(null);
  const [editLenderForm, setEditLenderForm] = useState({ full_name: "", company: "", phone: "", email: "" });
  const [isSavingLenderEdit, setIsSavingLenderEdit] = useState(false);

  // Team Members & Invites State
  const [members, setMembers] = useState(initialMembers);
  const [invites, setInvites] = useState(initialInvites);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("agent");
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setPaywallReason(params.get("paywall"));

    if (params.get("youtube") === "connected") {
      setSocialToggleSavedMsg("YouTube Shorts connected & enabled!");
      setTimeout(() => setSocialToggleSavedMsg(""), 4500);
    } else if (params.get("youtube_error")) {
      setSocialSetupNotice(params.get("youtube_error") || "");
    } else if (params.get("linkedin") === "connected") {
      setSocialToggleSavedMsg("LinkedIn connected & enabled!");
      setTimeout(() => setSocialToggleSavedMsg(""), 4500);
    } else if (params.get("linkedin_error")) {
      setSocialSetupNotice(params.get("linkedin_error") || "");
    }

    fetch("/api/social/test-post", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.oauthConfigured) {
          setOauthConfigured({
            meta: Boolean(data.oauthConfigured.meta),
            google: Boolean(data.oauthConfigured.google),
            tiktok: Boolean(data.oauthConfigured.tiktok),
            linkedin: Boolean(data.oauthConfigured.linkedin),
          });
        }
      })
      .catch(() => {});

    if (tenantId) {
      supabase
        .from("tenants")
        .select(
          "agent_headshot_url, meta_page_id, meta_page_name, meta_instagram_username, meta_user_name, social_youtube_url, mainline_config"
        )
        .eq("id", tenantId)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          if (!initialAgentHeadshotUrl && data.agent_headshot_url) {
            setAgentHeadshotUrl(data.agent_headshot_url);
          }
          if (data.meta_page_name) setMetaPageName(data.meta_page_name);
          if (data.meta_page_id && !facebookUrl) {
            setFacebookUrl(`https://www.facebook.com/${data.meta_page_id}`);
          }
          if (data.meta_instagram_username) {
            setMetaInstagramUsername(data.meta_instagram_username);
            if (!instagramUrl) {
              setInstagramUrl(
                `https://www.instagram.com/${data.meta_instagram_username}`
              );
            }
          }
          if (data.meta_user_name) setMetaUserName(data.meta_user_name);

          const ytOauth = data.mainline_config?.youtube_oauth;
          if (ytOauth?.connected) {
            setYoutubeConnected(true);
            setYoutubeChannelTitle(
              ytOauth.custom_url || ytOauth.channel_title || "YouTube Connected"
            );
            if (!youtubeUrl && (ytOauth.channel_url || data.social_youtube_url)) {
              setYoutubeUrl(ytOauth.channel_url || data.social_youtube_url);
            }
          }

          const savedSocial = data.mainline_config?.social_auto_post;
          if (savedSocial && typeof savedSocial === "object") {
            setSocialAutoPost({
              auto_post_new_listings:
                savedSocial.auto_post_new_listings ??
                DEFAULT_SOCIAL_AUTOPOST.auto_post_new_listings,
              facebook:
                savedSocial.facebook ?? DEFAULT_SOCIAL_AUTOPOST.facebook,
              instagram:
                savedSocial.instagram ?? DEFAULT_SOCIAL_AUTOPOST.instagram,
              youtube_shorts:
                savedSocial.youtube_shorts ??
                DEFAULT_SOCIAL_AUTOPOST.youtube_shorts,
              linkedin:
                savedSocial.linkedin ?? DEFAULT_SOCIAL_AUTOPOST.linkedin,
              tiktok: savedSocial.tiktok ?? DEFAULT_SOCIAL_AUTOPOST.tiktok,
            });
          }
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const persistSocialAutoPost = async (nextConfig: SocialAutoPostConfig) => {
    setSocialAutoPost(nextConfig);
    if (!tenantId || !isAdmin) return;
    setSavingSocialToggle(true);
    setSocialToggleSavedMsg("");
    try {
      const { data: currentTenant } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();

      const mergedConfig = {
        ...(currentTenant?.mainline_config || {}),
        social_auto_post: nextConfig,
      };

      await supabase
        .from("tenants")
        .update({ mainline_config: mergedConfig })
        .eq("id", tenantId);

      setSocialToggleSavedMsg("Auto-post settings saved!");
      setTimeout(() => setSocialToggleSavedMsg(""), 2500);
    } finally {
      setSavingSocialToggle(false);
    }
  };

  const toggleSocialChannel = (key: keyof SocialAutoPostConfig) => {
    if (!isAdmin) return;
    const nextConfig = {
      ...socialAutoPost,
      [key]: !socialAutoPost[key],
    };
    persistSocialAutoPost(nextConfig);
  };

  const handleSocialDisconnect = async (
    platform: "meta" | "youtube" | "tiktok" | "linkedin"
  ) => {
    if (!tenantId || disconnectingPlatform) return;
    setDisconnectingPlatform(platform);
    setSocialSetupNotice("");
    try {
      const res = await fetch("/api/social/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, platform }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSocialSetupNotice(data?.error || `Could not disconnect ${platform}.`);
        return;
      }
      if (platform === "tiktok") setHasTiktokConnected(false);
      if (platform === "linkedin") setHasLinkedinConnected(false);
      if (platform === "youtube") {
        setYoutubeConnected(false);
        setYoutubeChannelTitle("");
      }
      if (platform === "meta") {
        setHasMetaConnected(false);
        setMetaPageId("");
        setMetaPageName("");
        setMetaInstagramUsername("");
        setMetaUserName("");
      }
      setSocialToggleSavedMsg(`Disconnected ${platform.toUpperCase()} — click Connect to link a fresh token.`);
      setTimeout(() => setSocialToggleSavedMsg(""), 4000);
      router.refresh();
    } finally {
      setDisconnectingPlatform(null);
    }
  };

  const handleSocialConnectClick = (
    platform: "youtube" | "tiktok" | "linkedin"
  ) => {
    setSocialSetupNotice("");
    if (platform === "youtube") {
      if (oauthConfigured.google) {
        window.location.href = "/api/social/youtube/connect?returnTo=/settings";
      } else {
        setSocialSetupNotice(
          "1-click YouTube Shorts sign-in requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Environment Variables."
        );
      }
      return;
    }

    if (platform === "tiktok") {
      if (oauthConfigured.tiktok) {
        window.location.href = `/api/social/tiktok/connect?tenantId=${encodeURIComponent(tenantId || "")}`;
      } else {
        setSocialSetupNotice(
          "1-click TikTok sign-in requires TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET in Vercel Environment Variables."
        );
      }
      return;
    }

    if (platform === "linkedin") {
      if (oauthConfigured.linkedin) {
        window.location.href = "/api/social/linkedin/connect?returnTo=/settings";
      } else {
        setSocialSetupNotice(
          "1-click LinkedIn sign-in requires LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in Vercel Environment Variables."
        );
      }
    }
  };

  const handleOpenTestPostModal = () => {
    setTestPostResults(null);
    setTestPostError("");
    const displayAgent = agentName.trim() || fallbackEmailName;
    const displayBrokerage = workspaceName.trim() || "RE/MAX Specialists";
    setTestPostCaption(
      `Market Check-In from ${displayAgent} at ${displayBrokerage}!\n\nThinking about buying or selling this season? Reach out anytime for off-market listings or an updated neighborhood home value report!`
    );
    const defaultCh: string[] = [];
    if (hasMetaConnected || metaPageId) {
      defaultCh.push("facebook", "instagram");
    }
    if (hasLinkedinConnected) defaultCh.push("linkedin");
    if (hasWebhookConnected) defaultCh.push("webhook");
    setTestPostChannels(
      defaultCh.length > 0 ? defaultCh : ["facebook", "instagram"]
    );
    setShowTestPostModal(true);
  };

  const handleRunTestPost = async () => {
    if (testPostChannels.length === 0) {
      setTestPostError("Select at least one channel to test.");
      return;
    }
    setSendingTestPost(true);
    setTestPostError("");
    setTestPostResults(null);

    try {
      const res = await fetch("/api/social/test-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          channels: testPostChannels,
          caption: testPostCaption.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not send test post.");
      }
      if (data.discoveredInstagramUsername && !metaInstagramUsername) {
        setMetaInstagramUsername(data.discoveredInstagramUsername);
      }
      setTestPostResults(Array.isArray(data.results) ? data.results : []);
    } catch (err: any) {
      setTestPostError(err.message || "Failed to send test post.");
    } finally {
      setSendingTestPost(false);
    }
  };

  const daysRemaining = initialTrialEndsAt
    ? Math.max(
        0,
        Math.ceil(
          (new Date(initialTrialEndsAt).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : 0;

  const isLight = themeMode === "light";
  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const subSurface = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#1A1D1F] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-white";

  const canCustomizeBranding =
    isUnlimited ||
    isAdmin ||
    planTier === "brokerage" ||
    planTier === "enterprise";

  const broadcastLiveTheme = (
    nextMode: string,
    nextColor: string,
    nextName?: string,
    nextAgentName?: string
  ) => {
    if (typeof window === "undefined") return;
    localStorage.setItem("operreach_theme_mode", nextMode);
    localStorage.setItem("operreach_brand_color", nextColor);
    const detail = {
      themeMode: nextMode,
      brandColor: nextColor,
      workspaceName: nextName ?? workspaceName,
      agentName: nextAgentName ?? agentName,
    };
    window.dispatchEvent(new CustomEvent("operreach:theme-updated", { detail }));
    window.dispatchEvent(new CustomEvent("closeflow:theme-updated", { detail }));
  };

  const handleThemeModeChange = (nextMode: "dark" | "light") => {
    setThemeMode(nextMode);
    broadcastLiveTheme(nextMode, brandColor);
  };

  const handleBrandColorChange = (nextColor: string) => {
    setBrandColor(nextColor);
    broadcastLiveTheme(themeMode, nextColor);
  };

  const handleApplyBrokeragePreset = (preset: BrokeragePreset) => {
    if (!canCustomizeBranding) return;
    const nextName = workspaceName.trim() ? workspaceName : preset.name;
    if (!workspaceName.trim()) {
      setWorkspaceName(preset.name);
    }
    setBrandColor(preset.primaryColor);
    broadcastLiveTheme(themeMode, preset.primaryColor, nextName);
  };

  const handleHeadshotFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !tenantId) return;
    setUploadingHeadshot(true);
    setWorkspaceErrorMsg("");

    try {
      const ext = file.name.split(".").pop() || "jpg";
      const filePath = `${tenantId}/headshot-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(filePath, file, {
          cacheControl: "31536000",
          upsert: true,
        });

      if (!upErr) {
        const { data: pub } = supabase.storage
          .from("branding")
          .getPublicUrl(filePath);
        if (pub?.publicUrl) {
          setAgentHeadshotUrl(pub.publicUrl);
          await supabase
            .from("tenants")
            .update({ agent_headshot_url: pub.publicUrl })
            .eq("id", tenantId);
          setWorkspaceSavedMsg("Agent headshot uploaded & saved!");
          router.refresh();
          return;
        }
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("tenantId", tenantId);
      formData.append("assetType", "headshot");

      const res = await fetch("/api/settings/workspace", {
        method: "PUT",
        body: formData,
      });
      const data = await res.json();
      const uploadedUrl = data.headshotUrl || data.logoUrl;
      if (!res.ok || !uploadedUrl) {
        setWorkspaceErrorMsg(
          data.error ||
            "Headshot upload failed. You can also paste an image URL."
        );
      } else {
        setAgentHeadshotUrl(uploadedUrl);
        await fetch("/api/settings/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            updates: {
              agent_headshot_url: uploadedUrl,
              brokerage_logo_url: brokerageLogoUrl.trim() || null,
            },
          }),
        });
        setWorkspaceSavedMsg("Agent headshot uploaded & saved!");
        router.refresh();
      }
    } catch {
      setWorkspaceErrorMsg("Network error while uploading agent headshot.");
    } finally {
      setUploadingHeadshot(false);
    }
  };

  const handleLogoFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !tenantId) return;
    setUploadingLogo(true);
    setWorkspaceErrorMsg("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("tenantId", tenantId);

      const res = await fetch("/api/settings/workspace", {
        method: "PUT",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.logoUrl) {
        setWorkspaceErrorMsg(
          data.error ||
            "Logo upload failed. Make sure the branding bucket exists."
        );
      } else {
        setBrokerageLogoUrl(data.logoUrl);
        setWorkspaceSavedMsg("Brokerage logo uploaded and saved!");
        router.refresh();
      }
    } catch {
      setWorkspaceErrorMsg("Network error while uploading brokerage logo.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim()) return;
    setIsSavingWorkspace(true);
    setWorkspaceSavedMsg("");
    setWorkspaceErrorMsg("");

    const autoFacebookUrl =
      facebookUrl.trim() ||
      (metaPageId ? `https://www.facebook.com/${metaPageId}` : "");
    const autoInstagramUrl =
      instagramUrl.trim() ||
      (metaInstagramUsername
        ? `https://www.instagram.com/${metaInstagramUsername}`
        : "");

    try {
      const res = await fetch("/api/settings/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          updates: {
            name: workspaceName.trim(),
            agent_name: agentName.trim() || null,
            agent_slogan: agentSlogan.trim(),
            licensed_states: licensedStates,
            agent_headshot_url: agentHeadshotUrl.trim() || null,
            brokerage_logo_url: brokerageLogoUrl.trim() || null,
            theme_mode: themeMode,
            brand_color: brandColor,
            ai_opening_script: openingScript.trim(),
            social_facebook_url: autoFacebookUrl || null,
            social_x_url: initialXUrl.trim() || null,
            social_instagram_url: autoInstagramUrl || null,
            social_youtube_url: youtubeUrl.trim() || null,
            social_linkedin_url: linkedinUrl.trim() || null,
            social_tiktok_url: tiktokUrl.trim() || null,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setWorkspaceErrorMsg(
          data.error || "Could not save workspace settings."
        );
      } else {
        broadcastLiveTheme(
          themeMode,
          brandColor,
          workspaceName.trim(),
          agentName.trim()
        );
        setWorkspaceSavedMsg(
          "Workspace profile, agent headshot, brokerage logo & social settings saved!"
        );
        router.refresh();
        setTimeout(() => setWorkspaceSavedMsg(""), 4000);
      }
    } catch {
      setWorkspaceErrorMsg("Network error while saving workspace settings.");
    } finally {
      setIsSavingWorkspace(false);
    }
  };

  const handleSelectPlan = async (
    targetPlan: "agent" | "team" | "brokerage" | "operdeal_bundle"
  ) => {
    if (!isAdmin) return;
    setBillingLoading(targetPlan);
    setBillingNotice("");

    try {
      const billingKey =
        targetPlan === "operdeal_bundle" ? "clearclose_ai" : targetPlan;
      const data = await startSubscriptionCheckout({
        plan: billingKey as any,
        tenantId,
      });

      if (data?.url) {
        window.location.href = data.url;
        return;
      }

      if (data?.provider === "google_play" && data?.success) {
        setSubStatus("active");
        setPaywallReason(null);
        setBillingNotice("Google Play subscription verified and unlocked!");
        return;
      }

      if (targetPlan === "operdeal_bundle") {
        const nextVal = !hasOperDealBundle;
        setHasOperDealBundle(nextVal);
        await supabase
          .from("tenants")
          .update({ has_clearclose_ai: nextVal })
          .eq("id", tenantId);
      } else {
        setPlanTier(targetPlan);
        setSubStatus("active");
        setPaywallReason(null);
        await supabase
          .from("tenants")
          .update({ plan_tier: targetPlan, subscription_status: "active" })
          .eq("id", tenantId);
      }

      setBillingNotice(
        data?.message ||
          "Updated in preview mode. Connect Stripe or Play Store keys to process live payments."
      );
    } finally {
      setBillingLoading(null);
    }
  };

  const handleAddLender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLender.full_name.trim() || !newLender.phone.trim()) return;
    const formattedPhone = formatE164(newLender.phone);
    if (!formattedPhone) {
      alert("Please enter a valid 10-digit phone number for the lender.");
      return;
    }

    setIsAddingLender(true);

    const { data, error } = await supabase
      .from("partner_lenders")
      .insert([
        {
          tenant_id: tenantId,
          full_name: newLender.full_name.trim(),
          company: newLender.company.trim() || "Partner Lending",
          email: newLender.email.trim(),
          phone: formattedPhone,
          referrals_count: 0,
          is_active: true,
        },
      ])
      .select()
      .single();

    setIsAddingLender(false);
    if (!error && data) {
      setLenders((prev) => [...prev, data]);
      setNewLender({ full_name: "", company: "", email: "", phone: "" });
      router.refresh();
    }
  };

  const handleToggleLender = async (
    lenderId: string,
    currentActive: boolean
  ) => {
    setLenders((prev) =>
      prev.map((l) =>
        l.id === lenderId ? { ...l, is_active: !currentActive } : l
      )
    );
    await supabase
      .from("partner_lenders")
      .update({ is_active: !currentActive })
      .eq("id", lenderId);
  };

  const handleDeleteLender = async (lenderId: string) => {
    setLenders((prev) => prev.filter((l) => l.id !== lenderId));
    await supabase.from("partner_lenders").delete().eq("id", lenderId);
  };

  const handleStartEditLender = (lender: any) => {
    setEditingLenderId(lender.id);
    setEditLenderForm({
      full_name: lender.full_name || "",
      company: lender.company || "",
      phone: lender.phone || "",
      email: lender.email || "",
    });
  };

  const handleSaveEditLender = async (lenderId: string) => {
    if (!editLenderForm.full_name.trim() || !editLenderForm.phone.trim()) return;
    const formattedPhone = formatE164(editLenderForm.phone);
    if (!formattedPhone) {
      alert("Please enter a valid 10-digit phone number for the lender.");
      return;
    }
    setIsSavingLenderEdit(true);
    const updates = {
      full_name: editLenderForm.full_name.trim(),
      company: editLenderForm.company.trim() || "Partner Lending",
      phone: formattedPhone,
      email: editLenderForm.email.trim(),
    };
    const { error } = await supabase
      .from("partner_lenders")
      .update(updates)
      .eq("id", lenderId);
    setIsSavingLenderEdit(false);
    if (!error) {
      setLenders((prev) =>
        prev.map((l) => (l.id === lenderId ? { ...l, ...updates } : l))
      );
      setEditingLenderId(null);
      router.refresh();
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!isAdmin || memberId === currentUserId) return;
    if (!confirm("Remove this team member from your workspace?")) return;
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
    await fetch("/api/team/invite", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId }),
    });
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !isAdmin) return;
    setIsInviting(true);
    setInviteError("");
    setInviteSuccess("");

    const cleanEmail = inviteEmail.trim().toLowerCase();

    const { data, error } = await supabase
      .from("tenant_invites")
      .insert([
        {
          tenant_id: tenantId,
          email: cleanEmail,
          role: inviteRole,
          invited_by: userEmail,
          status: "Pending",
        },
      ])
      .select()
      .single();

    if (error) {
      setIsInviting(false);
      setInviteError(error.message);
      return;
    }

    const emailRes = await fetch("/api/invites/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: cleanEmail,
        role: inviteRole,
        workspaceName,
        invitedBy: userEmail,
      }),
    });
    const emailData = await emailRes.json();

    setIsInviting(false);

    if (data) {
      setInvites((prev) => [data, ...prev]);
      setInviteEmail("");
      setInviteSuccess(
        emailData.sent
          ? `Invitation email sent to ${cleanEmail}!`
          : `Invite saved for ${cleanEmail}. Copy the invite link below to share.`
      );
    }
  };

  const handleCopyInviteLink = (id: string, email: string) => {
    const link = `${window.location.origin}/login?invite=${encodeURIComponent(
      email
    )}`;
    navigator.clipboard.writeText(link);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    await supabase.from("tenant_invites").delete().eq("id", inviteId);
  };

  const handleRoleChange = async (memberId: string, nextRole: string) => {
    if (!isAdmin || memberId === currentUserId) return;
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, role: nextRole } : m))
    );
    await supabase.from("users").update({ role: nextRole }).eq("id", memberId);
  };

  const fallbackEmailName = userEmail ? userEmail.split("@")[0] : "Agent";

  const renderToggleSwitch = (
    enabled: boolean,
    onClick: () => void,
    disabled?: boolean
  ) => (
    <button
      type="button"
      disabled={disabled || !isAdmin || savingSocialToggle}
      onClick={onClick}
      className={`relative inline-flex items-center w-14 h-7 rounded-full transition-colors cursor-pointer disabled:opacity-40 shrink-0 ${
        enabled ? "bg-emerald-500" : "bg-gray-700"
      }`}
    >
      <span
        className={`text-[10px] font-bold uppercase text-white transition-all ${
          enabled ? "pl-2" : "pl-7 text-gray-300"
        }`}
      >
        {enabled ? "ON" : "OFF"}
      </span>
      <span
        className={`absolute w-5 h-5 rounded-full bg-white shadow transition-transform ${
          enabled ? "translate-x-8" : "translate-x-1"
        }`}
      />
    </button>
  );

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Settings...">
      <div className="max-w-5xl space-y-6 pb-12">
        <OutreachHoursCard tenantId={tenantId} isAdmin={isAdmin} themeMode={themeMode} brandColor={brandColor} />
        <TourAndAlertSettings themeMode={themeMode} brandColor={brandColor} />
        <LeadDistributionTools
          tenantId={tenantId}
          themeMode={themeMode}
          brandColor={brandColor}
        />
        <TwilioOnboardingCard
          tenantId={tenantId}
          isAdmin={isAdmin}
          themeMode={themeMode}
          brandColor={brandColor}
        />
        <ConnectedEmailCard
          tenantId={tenantId}
          isAdmin={isAdmin}
          themeMode={themeMode}
          brandColor={brandColor}
          defaultFromName={agentName.trim() || fallbackEmailName}
          defaultEmail={userEmail}
        />

        {/* In-Place Facebook Ad Account & Default Pages Connection */}
        <MetaAdAccountCard
          returnTo="/settings"
          themeMode={themeMode}
          initialTenant={{
            meta_access_token: initialMetaAccessToken,
            meta_page_id: metaPageId,
          }}
          onSelectionChange={(sel) => {
            if (sel.pageId) {
              setMetaPageId(sel.pageId);
              if (!facebookUrl) {
                setFacebookUrl(`https://www.facebook.com/${sel.pageId}`);
              }
            }
            if (sel.pageName) setMetaPageName(sel.pageName);
            if (sel.instagramUsername) {
              setMetaInstagramUsername(sel.instagramUsername);
              if (!instagramUrl) {
                setInstagramUrl(
                  `https://www.instagram.com/${sel.instagramUsername}`
                );
              }
            }
          }}
        />

        <div>
          <h1 className="text-2xl font-semibold">
            OperReach Workspace, Brokerage Compliance &amp; Billing
          </h1>
          <p
            className={`text-sm ${
              isLight ? "text-slate-500" : "text-gray-400"
            }`}
          >
            Manage your OperReach subscription, OperDeal bundle discount, agent
            headshot, brokerage marketing logo, white-label theme, and social
            auto-posting
          </p>
        </div>

        {isUnlimited && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-300">
              <ShieldCheck size={18} className="text-emerald-500 shrink-0" />
              <span>
                <strong>Unlimited OperReach Enterprise Workspace Active:</strong>{" "}
                Your founder account and all invited teammates have unrestricted
                access with no trial limits.
              </span>
            </div>
            <span className="bg-emerald-500/20 text-emerald-500 px-3 py-1 rounded-full font-semibold shrink-0">
              Unlimited Plan
            </span>
          </div>
        )}

        {!isUnlimited &&
          paywallReason === "trial_expired" &&
          subStatus !== "active" && (
            <div className="bg-red-500/15 border border-red-500/40 rounded-xl p-4 flex items-center gap-3 text-sm text-red-500">
              <AlertTriangle size={20} className="shrink-0" />
              <div>
                <div className="font-semibold">
                  Your 14-Day Free Trial Has Ended
                </div>
                <p className="text-xs opacity-80">
                  Select an OperReach subscription tier below to unlock your
                  pipeline, listings, and AI Concierge.
                </p>
              </div>
            </div>
          )}

        {!isUnlimited &&
          subStatus === "trialing" &&
          paywallReason !== "trial_expired" && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-emerald-600">
                <Clock size={16} className="shrink-0" />
                <span>
                  <strong>14-Day OperReach Free Trial Active:</strong>{" "}
                  {daysRemaining} {daysRemaining === 1 ? "day" : "days"}{" "}
                  remaining.
                </span>
              </div>
              <span className="bg-emerald-500/20 text-emerald-500 px-2.5 py-1 rounded-full font-medium shrink-0">
                Trialing
              </span>
            </div>
          )}

        {/* Subscription Plans */}
        <div className={`border rounded-xl p-6 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2.5">
              <CreditCard size={18} style={{ color: brandColor }} />
              <div>
                <h2 className="text-base font-medium">
                  OperReach Plans Built to Scale With Your Deal Volume
                </h2>
                <p className="text-xs text-gray-400">
                  Current Tier:{" "}
                  <span
                    style={{ color: brandColor }}
                    className="font-semibold uppercase"
                  >
                    {isUnlimited ? "UNLIMITED ENTERPRISE" : planTier}
                  </span>{" "}
                  - Status:{" "}
                  <span className="capitalize">
                    {isUnlimited ? "Active" : subStatus}
                  </span>
                </p>
              </div>
            </div>
            {hasOperDealBundle && (
              <span className="bg-purple-500/20 border border-purple-500/40 text-purple-400 text-xs px-3 py-1 rounded-full font-medium">
                ✓ 20% OperReach + OperDeal Bundle Active
              </span>
            )}
          </div>

          {billingNotice && (
            <div className="bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs p-3 rounded-lg mb-4">
              {billingNotice}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLANS.map((plan) => {
              const isCurrent =
                !isUnlimited && planTier === plan.id && subStatus === "active";
              const isPopular = plan.id === "team";
              const displayPrice = hasOperDealBundle
                ? plan.bundlePrice
                : plan.price;

              return (
                <div
                  key={plan.id}
                  className={`rounded-xl p-5 border flex flex-col justify-between ${
                    isCurrent || isPopular
                      ? `${subSurface} border-emerald-500`
                      : subSurface
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-semibold">{plan.name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-emerald-500/15 text-emerald-500">
                        {isCurrent ? "Active" : plan.badge}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="text-3xl font-bold">{displayPrice}</span>
                      <span className="text-xs text-gray-400">
                        {plan.period}
                      </span>
                      {hasOperDealBundle && (
                        <span className="text-xs text-gray-400 line-through">
                          {plan.price}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-emerald-500 font-medium mb-3">
                      Or {plan.bundlePrice}/mo with OperDeal (20% Bundle
                      Savings)
                    </p>

                    <p className="text-xs text-gray-400 mb-4 leading-relaxed">
                      {plan.description}
                    </p>
                    <ul className="space-y-2 text-xs mb-5">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check
                            size={13}
                            className="text-emerald-500 shrink-0 mt-0.5"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={
                      !isAdmin ||
                      isUnlimited ||
                      isCurrent ||
                      billingLoading === plan.id
                    }
                    onClick={() => handleSelectPlan(plan.id as any)}
                    style={
                      !isUnlimited && !isCurrent
                        ? { backgroundColor: brandColor }
                        : undefined
                    }
                    className={`w-full py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isUnlimited || isCurrent
                        ? "bg-gray-500/20 text-gray-400 cursor-default"
                        : "text-white hover:opacity-90"
                    }`}
                  >
                    {isUnlimited
                      ? "Included in Unlimited Plan"
                      : billingLoading === plan.id
                      ? "Connecting..."
                      : isCurrent
                      ? "Current Plan"
                      : "Start 14-Day Free Trial"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* OperDeal Companion App & 20% OperReach Bundle Discount Card */}
        <div
          className={`border border-purple-500/30 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${cardSurface}`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles size={18} className="text-purple-400" />
              <h2 className="text-base font-medium">
                OperDeal Transaction Suite — Save 20% When Bundled With
                OperReach
              </h2>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                  hasOperDealBundle
                    ? "bg-purple-500/20 text-purple-400 border border-purple-500/40"
                    : "bg-gray-500/20 text-gray-400"
                }`}
              >
                {hasOperDealBundle ? "20% Bundle Active" : "20% Bundle Savings"}
              </span>
            </div>
            <p className="text-xs text-gray-400 max-w-xl">
              Run both OperReach CRM &amp; Voice ISA alongside OperDeal Offer
              &amp; Transaction Management to unlock 20% off OperReach plus
              1-click Active Offer handoffs.
            </p>
          </div>

          <button
            type="button"
            disabled={!isAdmin || billingLoading === "operdeal_bundle"}
            onClick={() => handleSelectPlan("operdeal_bundle")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
              hasOperDealBundle
                ? "bg-purple-600 hover:bg-purple-500 text-white"
                : `border hover:opacity-90 ${inputSurface}`
            }`}
          >
            {hasOperDealBundle
              ? "OperDeal Linked (20% Off)"
              : "Link / Add OperDeal Bundle"}
          </button>
        </div>

        {/* MAIN WORKSPACE FORM */}
        <form
          onSubmit={handleSaveWorkspace}
          className={`border rounded-xl p-6 space-y-6 ${cardSurface}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Building2 size={18} style={{ color: brandColor }} />
              <div>
                <h2 className="text-base font-medium">
                  OperReach Workspace Profile, Agent Headshot &amp; Brokerage
                  Logo
                </h2>
                <p className="text-xs text-gray-400">
                  Configure your agent name, agent headshot, brokerage logo,
                  Dark/Light mode, brand colors, and social auto-posting
                </p>
              </div>
            </div>
            <span className="text-[11px] bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 px-2.5 py-1 rounded-full font-medium">
              Workspace Settings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                Agent Full Name (Shown on Ads, Dashboard &amp; Spoken on Calls)
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder="e.g. Frankie Guerrido"
                className={`w-full border rounded-lg px-3.5 py-2 text-sm outline-none disabled:opacity-60 ${inputSurface}`}
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Leave blank to default to your email name ({fallbackEmailName}).
              </p>
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                Brokerage / Team Name (Required on Marketing &amp; Calls)
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="e.g. RE/MAX Specialists"
                className={`w-full border rounded-lg px-3.5 py-2 text-sm outline-none disabled:opacity-60 ${inputSurface}`}
              />
              <p className="text-[11px] text-gray-400 mt-1">
                AI says: &ldquo;Calling on behalf of{" "}
                <strong>{agentName.trim() || fallbackEmailName}</strong> with{" "}
                <strong>{workspaceName.trim() || "Your Brokerage"}</strong>
                &rdquo;
              </p>
            </div>
          </div>

          {/* Agent Headshot & Brokerage Logo Uploaders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                Agent Headshot (Stamped on Ad Banners, Social Posts &amp; Email
                Signature)
              </label>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                <div
                  className={`h-12 w-12 rounded-full border flex items-center justify-center overflow-hidden shrink-0 ${subSurface}`}
                >
                  {agentHeadshotUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={agentHeadshotUrl}
                      alt="Agent Headshot"
                      decoding="async"
                      className="h-full w-full object-cover object-top"
                    />
                  ) : (
                    <UserCircle2 size={24} className="text-gray-400" />
                  )}
                </div>

                <label
                  style={{ backgroundColor: brandColor }}
                  className="inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer hover:opacity-90 shrink-0"
                >
                  <Upload size={13} />
                  <span>
                    {uploadingHeadshot ? "Uploading..." : "Upload Headshot"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleHeadshotFileUpload}
                    disabled={!isAdmin || uploadingHeadshot}
                    className="hidden"
                  />
                </label>

                <input
                  type="url"
                  disabled={!isAdmin}
                  value={agentHeadshotUrl}
                  onChange={(e) => setAgentHeadshotUrl(e.target.value)}
                  placeholder="Or paste headshot URL..."
                  className={`flex-1 min-w-0 border rounded-lg px-2.5 py-2 text-xs outline-none ${inputSurface}`}
                />
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Upload a 500×500px+ headshot for crisp HD ad banners.
              </p>
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5">
                Brokerage Logo (Auto-stamped on Social Posts, Email Signature
                &amp; AI Videos)
              </label>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                <div
                  className={`h-12 w-16 rounded-lg border flex items-center justify-center overflow-hidden shrink-0 ${subSurface}`}
                >
                  {brokerageLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={brokerageLogoUrl}
                      alt="Brokerage Logo"
                      decoding="async"
                      className="max-h-9 max-w-14 object-contain"
                    />
                  ) : (
                    <ImageIcon size={18} className="text-gray-400" />
                  )}
                </div>

                <label
                  style={{ backgroundColor: brandColor }}
                  className="inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer hover:opacity-90 shrink-0"
                >
                  <Upload size={13} />
                  <span>{uploadingLogo ? "Uploading..." : "Upload Logo"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoFileUpload}
                    disabled={!isAdmin || uploadingLogo}
                    className="hidden"
                  />
                </label>

                <input
                  type="url"
                  disabled={!isAdmin}
                  value={brokerageLogoUrl}
                  onChange={(e) => setBrokerageLogoUrl(e.target.value)}
                  placeholder="Or paste logo URL..."
                  className={`flex-1 min-w-0 border rounded-lg px-2.5 py-2 text-xs outline-none ${inputSurface}`}
                />
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Transparent PNG/SVG recommended for brokerage advertising
                compliance.
              </p>
            </div>
          </div>

          {/* White-Label Theme Mode & Brand Accent Color Picker */}
          <div className={`border rounded-xl p-4 space-y-4 ${subSurface}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Palette size={15} style={{ color: brandColor }} />
                <span>White-Label Theme Mode &amp; Brand Accent Color</span>
              </div>
              {!canCustomizeBranding && (
                <span className="text-[11px] text-amber-500">
                  Available on White-Label Brokerage ($599/mo)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-400 mb-2">
                  Workspace Theme Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!canCustomizeBranding}
                    onClick={() => handleThemeModeChange("dark")}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      themeMode === "dark"
                        ? "bg-[#111315] border-emerald-500 text-white"
                        : "border-gray-400/30 text-gray-400"
                    }`}
                  >
                    <Moon size={14} />
                    <span>Dark Mode</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canCustomizeBranding}
                    onClick={() => handleThemeModeChange("light")}
                    className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      themeMode === "light"
                        ? "bg-white border-emerald-500 text-slate-900 shadow-xs"
                        : "border-gray-400/30 text-gray-400"
                    }`}
                  >
                    <Sun size={14} />
                    <span>Light Mode</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-2">
                  Brand Accent Color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {BRAND_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      disabled={!canCustomizeBranding}
                      onClick={() => handleBrandColorChange(swatch.hex)}
                      title={swatch.label}
                      style={{ backgroundColor: swatch.hex }}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer disabled:opacity-50 ${
                        brandColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? "border-current scale-110"
                          : "border-transparent opacity-80 hover:opacity-100"
                      }`}
                    />
                  ))}
                  <div
                    className={`flex items-center gap-1.5 border rounded-lg px-2 py-1 ${inputSurface}`}
                  >
                    <input
                      type="color"
                      disabled={!canCustomizeBranding}
                      value={brandColor}
                      onChange={(e) => handleBrandColorChange(e.target.value)}
                      className="w-5 h-5 bg-transparent border-none cursor-pointer disabled:opacity-50"
                      aria-label="Custom Brand Color Picker"
                    />
                    <input
                      type="text"
                      disabled={!canCustomizeBranding}
                      value={brandColor}
                      onChange={(e) => handleBrandColorChange(e.target.value)}
                      className="w-16 bg-transparent text-xs outline-none uppercase"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-500/20 space-y-1.5">
              <label className="block text-xs font-medium text-gray-400">
                Agent Slogan / Tagline (Auto-included on Social Media Posts)
              </label>
              <input
                type="text"
                value={agentSlogan}
                onChange={(e) => setAgentSlogan(e.target.value)}
                placeholder='e.g. "Thinking about making a move? Real Talk. Real Results."'
                className="w-full rounded-lg border border-gray-500/30 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-[11px] text-gray-400">
                Appears above your contact footer on automated &amp; manual Facebook, Instagram, LinkedIn, YouTube Shorts, and TikTok posts.
              </p>
            </div>

            <div className="pt-3 border-t border-gray-500/20 space-y-1.5">
              <label className="block text-xs font-medium text-gray-400">
                Licensed State(s) — where you can send listings
              </label>
              <input
                type="text"
                value={licensedStates}
                onChange={(e) => setLicensedStates(e.target.value)}
                placeholder="e.g. FL or FL, GA"
                className="w-full rounded-lg border border-gray-500/30 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-[11px] text-gray-400">
                If a lead is looking in a state you are not licensed in, listing
                sends pause and we confirm the place with them first, then flag
                them for a referral if they confirm. Leave blank to turn this
                guardrail off.
              </p>
            </div>

            <div className="pt-3 border-t border-gray-500/20 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-400">
                  1-Click Brokerage Brand Presets (Applies Official Colors to
                  CRM &amp; Property Sites)
                </label>
                <span className="text-[10px] text-gray-400">
                  Click &ldquo;Save Workspace Settings&rdquo; below to lock in
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {BROKERAGE_PRESETS.map((preset) => {
                  const isSelected =
                    brandColor.toLowerCase() ===
                    preset.primaryColor.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!canCustomizeBranding}
                      onClick={() => handleApplyBrokeragePreset(preset)}
                      style={
                        isSelected
                          ? {
                              borderColor: preset.primaryColor,
                              backgroundColor: `${preset.primaryColor}18`,
                            }
                          : undefined
                      }
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left text-[11px] font-medium transition cursor-pointer disabled:opacity-50 ${
                        isSelected
                          ? ""
                          : isLight
                          ? "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                          : "bg-[#111315] border-gray-800 hover:border-gray-600 text-gray-300"
                      }`}
                    >
                      <span className="flex items-center -space-x-1 shrink-0">
                        <span
                          style={{ backgroundColor: preset.primaryColor }}
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                        />
                        <span
                          style={{ backgroundColor: preset.accentColor }}
                          className="w-3.5 h-3.5 rounded-full border border-white/40"
                        />
                      </span>
                      <span className="truncate">{preset.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SOCIAL AUTO-POSTING CHANNELS + 1-CLICK SEND TEST POST */}
          <div className={`border rounded-xl p-5 space-y-4 ${subSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-500/20 pb-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Share2 size={16} style={{ color: brandColor }} />
                  <span>Connect Social Media Accounts &amp; Auto-Posting</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Connect once here — auto-publishes listing posts &amp;
                  vertical videos (Reels, TikTok, YouTube Shorts) and syncs your
                  public profile links automatically
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenTestPostModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition shadow-xs"
                >
                  <Send size={13} />
                  <span>Send Test Post</span>
                </button>

                {socialToggleSavedMsg && (
                  <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                    <Check size={13} /> {socialToggleSavedMsg}
                  </span>
                )}
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span className="text-gray-400">Auto-Post New Listings:</span>
                  {renderToggleSwitch(
                    socialAutoPost.auto_post_new_listings,
                    () => toggleSocialChannel("auto_post_new_listings")
                  )}
                </div>
              </div>
            </div>

            {socialSetupNotice && (
              <div className="bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs px-3.5 py-2.5 rounded-lg flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    size={15}
                    className="text-amber-400 shrink-0 mt-0.5"
                  />
                  <span>{socialSetupNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSocialSetupNotice("")}
                  className="text-amber-300 hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="divide-y divide-gray-500/20">
              {/* Facebook Row */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-[210px]">
                  <a
                    href="/api/social/meta/connect?returnTo=/settings"
                    className="w-52 text-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors"
                  >
                    {hasMetaConnected
                      ? `f  Connected${
                          metaUserName ? ` (${metaUserName.split(" ")[0]})` : ""
                        }`
                      : "f  Connect Facebook"}
                  </a>
                  {hasMetaConnected && (
                    <button
                      type="button"
                      disabled={disconnectingPlatform === "meta"}
                      onClick={() => handleSocialDisconnect("meta")}
                      className="px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 cursor-pointer transition-colors"
                    >
                      {disconnectingPlatform === "meta" ? "..." : "Disconnect"}
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-[200px]">
                  {metaPageName || metaPageId ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                      {metaPageName || `Page ID: ${metaPageId}`}
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400">
                      Connect Facebook above to select your Business Page
                    </span>
                  )}
                </div>
                {renderToggleSwitch(socialAutoPost.facebook, () =>
                  toggleSocialChannel("facebook")
                )}
              </div>

              {/* Instagram Row */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-[210px]">
                  <a
                    href="/api/social/meta/connect?returnTo=/settings"
                    className="w-52 text-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-pink-600 to-rose-500 hover:opacity-90 text-white transition-opacity"
                  >
                    {metaInstagramUsername || hasMetaConnected
                      ? "IG  Connected via Meta"
                      : "IG  Connect Instagram"}
                  </a>
                </div>
                <div className="flex-1 min-w-[200px]">
                  {metaInstagramUsername || instagramUrl ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                      {metaInstagramUsername
                        ? `@${metaInstagramUsername}`
                        : extractHandle(instagramUrl, "Instagram Connected")}
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400">
                      Link Instagram Business Account to your Facebook Page,
                      then click Send Test Post to verify
                    </span>
                  )}
                </div>
                {renderToggleSwitch(socialAutoPost.instagram, () =>
                  toggleSocialChannel("instagram")
                )}
              </div>

              {/* YouTube Shorts Row */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-[210px]">
                  <button
                    type="button"
                    onClick={() => handleSocialConnectClick("youtube")}
                    className="w-52 text-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#FF0000] hover:bg-red-600 text-white transition-colors cursor-pointer"
                  >
                    {youtubeConnected
                      ? "▶  YouTube Shorts Connected"
                      : "▶  Connect YouTube Shorts"}
                  </button>
                  {youtubeConnected && (
                    <button
                      type="button"
                      disabled={disconnectingPlatform === "youtube"}
                      onClick={() => handleSocialDisconnect("youtube")}
                      className="px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 cursor-pointer transition-colors"
                    >
                      {disconnectingPlatform === "youtube" ? "..." : "Disconnect"}
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-[200px]">
                  {youtubeConnected ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                      {youtubeChannelTitle} • Auto-Posts Vertical #Shorts
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400">
                      Connect your YouTube channel to auto-publish vertical
                      listing #Shorts
                    </span>
                  )}
                </div>
                {renderToggleSwitch(socialAutoPost.youtube_shorts, () =>
                  toggleSocialChannel("youtube_shorts")
                )}
              </div>

              {/* TikTok Row */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-[210px]">
                  <button
                    type="button"
                    onClick={() => handleSocialConnectClick("tiktok")}
                    className="w-52 text-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-black hover:bg-gray-900 border border-gray-700 text-white transition-colors cursor-pointer"
                  >
                    {hasTiktokConnected
                      ? "♪  TikTok Connected"
                      : "♪  Connect TikTok"}
                  </button>
                  {hasTiktokConnected && (
                    <button
                      type="button"
                      disabled={disconnectingPlatform === "tiktok"}
                      onClick={() => handleSocialDisconnect("tiktok")}
                      className="px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 cursor-pointer transition-colors"
                    >
                      {disconnectingPlatform === "tiktok" ? "..." : "Disconnect"}
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-[200px]">
                  <span className="text-xs text-gray-300">
                    {hasTiktokConnected
                      ? "Direct TikTok Posting Active"
                      : tiktokUrl
                      ? extractHandle(tiktokUrl, tiktokUrl)
                      : "Connect TikTok to auto-post vertical property videos"}
                  </span>
                </div>
                {renderToggleSwitch(socialAutoPost.tiktok, () =>
                  toggleSocialChannel("tiktok")
                )}
              </div>

              {/* LinkedIn Row */}
              <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-[210px]">
                  <button
                    type="button"
                    onClick={() => handleSocialConnectClick("linkedin")}
                    className="w-52 text-center px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0A66C2] hover:bg-[#0958A8] text-white transition-colors cursor-pointer"
                  >
                    in{"  "}
                    {hasLinkedinConnected
                      ? "LinkedIn Connected"
                      : "Connect LinkedIn"}
                  </button>
                  {hasLinkedinConnected && (
                    <button
                      type="button"
                      disabled={disconnectingPlatform === "linkedin"}
                      onClick={() => handleSocialDisconnect("linkedin")}
                      className="px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 cursor-pointer transition-colors"
                    >
                      {disconnectingPlatform === "linkedin" ? "..." : "Disconnect"}
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-[200px]">
                  <span className="text-xs text-gray-300">
                    {hasLinkedinConnected
                      ? "LinkedIn Auto-Posting Active"
                      : linkedinUrl
                      ? extractHandle(linkedinUrl, "LinkedIn Profile Linked")
                      : "Connect LinkedIn to share listing updates automatically"}
                  </span>
                </div>
                {renderToggleSwitch(socialAutoPost.linkedin, () =>
                  toggleSocialChannel("linkedin")
                )}
              </div>
            </div>

            {/* Collapsible Optional Footer / Signature URL Overrides */}
            <div className="pt-3 border-t border-gray-500/20 space-y-3">
              <button
                type="button"
                onClick={() => setShowPublicProfileOverrides((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-300 hover:text-white cursor-pointer"
              >
                <LinkIcon size={13} style={{ color: brandColor }} />
                {showPublicProfileOverrides ? (
                  <ChevronUp size={14} />
                ) : (
                  <ChevronDown size={14} />
                )}
                <span>
                  {showPublicProfileOverrides
                    ? "Hide Custom Footer & Signature Profile URLs"
                    : "Optional: Custom Footer & Signature Profile URLs (Auto-Synced from Connected Accounts)"}
                </span>
              </button>

              {showPublicProfileOverrides && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 pt-2">
                  {[
                    {
                      label: "Facebook URL (Auto-filled from Meta)",
                      val: facebookUrl,
                      set: setFacebookUrl,
                      ph: "https://www.facebook.com/...",
                    },
                    {
                      label: "Instagram URL (Auto-filled from Meta)",
                      val: instagramUrl,
                      set: setInstagramUrl,
                      ph: "https://www.instagram.com/...",
                    },
                    {
                      label: "YouTube Channel URL (Auto-filled from YouTube)",
                      val: youtubeUrl,
                      set: setYoutubeUrl,
                      ph: "https://www.youtube.com/@...",
                    },
                    {
                      label: "TikTok Profile URL",
                      val: tiktokUrl,
                      set: setTiktokUrl,
                      ph: "https://www.tiktok.com/@...",
                    },
                    {
                      label: "LinkedIn Profile URL",
                      val: linkedinUrl,
                      set: setLinkedinUrl,
                      ph: "https://www.linkedin.com/in/...",
                    },
                  ].map((item) => (
                    <div key={item.label}>
                      <label className="block text-[11px] text-gray-400 mb-1">
                        {item.label}
                      </label>
                      <input
                        type="url"
                        disabled={!isAdmin}
                        value={item.val}
                        onChange={(e) => item.set(e.target.value)}
                        placeholder={item.ph}
                        className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>



          {workspaceErrorMsg && (
            <div className="text-xs text-red-500 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5">
              {workspaceErrorMsg}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={isSavingWorkspace}
              style={{ backgroundColor: brandColor }}
              className="text-white text-sm font-semibold px-6 py-2 rounded-lg transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {isSavingWorkspace ? "Saving..." : "Save Workspace Settings"}
            </button>
            {workspaceSavedMsg && (
              <span className="text-xs text-emerald-500 font-medium flex items-center gap-1">
                <Check size={14} /> {workspaceSavedMsg}
              </span>
            )}
          </div>
        </form>

        {/* Lead-Gen Email Signature Generator */}
        <EmailSignatureGeneratorCard
          tenantId={tenantId}
          themeMode={themeMode}
          brandColor={brandColor}
          defaultName={agentName.trim() || fallbackEmailName}
          defaultBrokerage={workspaceName.trim() || "RE/MAX Specialists"}
          defaultLogoUrl={brokerageLogoUrl}
          defaultHeadshotUrl={agentHeadshotUrl}
          defaultEmail={userEmail}
        />

        {/* Partner Lender Network */}
        <div className={`border rounded-xl p-6 space-y-5 ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Landmark size={18} style={{ color: brandColor }} />
              <div>
                <h2 className="text-base font-medium">
                  Partner Lender Network
                </h2>
                <p className="text-xs text-gray-400">
                  Unapproved buyers warm-transfer here during AI calls —
                  referral counts update automatically on transfer
                </p>
              </div>
            </div>
            <span className="text-xs bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 px-2.5 py-1 rounded-full">
              Free Partner Access
            </span>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddLender}
              className={`border rounded-lg p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 ${subSurface}`}
            >
              <input
                type="text"
                required
                placeholder="Lender Name *"
                value={newLender.full_name}
                onChange={(e) =>
                  setNewLender({ ...newLender, full_name: e.target.value })
                }
                className={`border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
              <input
                type="text"
                placeholder="Mortgage Company"
                value={newLender.company}
                onChange={(e) =>
                  setNewLender({ ...newLender, company: e.target.value })
                }
                className={`border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
              <input
                type="tel"
                required
                placeholder="Direct Phone *"
                value={newLender.phone}
                onChange={(e) =>
                  setNewLender({ ...newLender, phone: e.target.value })
                }
                className={`border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
              <input
                type="email"
                placeholder="Lender Email"
                value={newLender.email}
                onChange={(e) =>
                  setNewLender({ ...newLender, email: e.target.value })
                }
                className={`border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
              <button
                type="submit"
                disabled={isAddingLender}
                style={{ backgroundColor: brandColor }}
                className="text-white text-xs font-semibold px-3 py-2 rounded-lg hover:opacity-90 cursor-pointer"
              >
                {isAddingLender ? "Adding..." : "+ Add Lender"}
              </button>
            </form>
          )}

          {lenders.length === 0 ? (
            <p className="text-xs text-gray-400 italic">
              No partner lenders added yet. Add a loan officer above to enable
              automatic pre-qualification warm transfers.
            </p>
          ) : (
            <div className="divide-y divide-gray-500/20 border border-gray-500/20 rounded-lg overflow-hidden">
              {lenders.map((lender) => (
                <div
                  key={lender.id}
                  className={`p-3.5 text-xs ${subSurface}`}
                >
                  {editingLenderId === lender.id ? (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center">
                      <input
                        type="text"
                        value={editLenderForm.full_name}
                        onChange={(e) =>
                          setEditLenderForm({ ...editLenderForm, full_name: e.target.value })
                        }
                        placeholder="Lender Name *"
                        className={`border rounded-lg px-2.5 py-1.5 text-xs outline-none ${inputSurface}`}
                      />
                      <input
                        type="text"
                        value={editLenderForm.company}
                        onChange={(e) =>
                          setEditLenderForm({ ...editLenderForm, company: e.target.value })
                        }
                        placeholder="Company"
                        className={`border rounded-lg px-2.5 py-1.5 text-xs outline-none ${inputSurface}`}
                      />
                      <input
                        type="tel"
                        value={editLenderForm.phone}
                        onChange={(e) =>
                          setEditLenderForm({ ...editLenderForm, phone: e.target.value })
                        }
                        placeholder="Phone *"
                        className={`border rounded-lg px-2.5 py-1.5 text-xs outline-none ${inputSurface}`}
                      />
                      <input
                        type="email"
                        value={editLenderForm.email}
                        onChange={(e) =>
                          setEditLenderForm({ ...editLenderForm, email: e.target.value })
                        }
                        placeholder="Email"
                        className={`border rounded-lg px-2.5 py-1.5 text-xs outline-none ${inputSurface}`}
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingLenderEdit}
                          onClick={() => handleSaveEditLender(lender.id)}
                          style={{ backgroundColor: brandColor }}
                          className="text-white px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
                        >
                          {isSavingLenderEdit ? "Saving..." : "Save"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLenderId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-gray-500/20 text-gray-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold">
                          {lender.full_name}{" "}
                          <span className="text-gray-400 font-normal">
                            ({lender.company})
                          </span>
                        </div>
                        <div className="text-gray-400 mt-0.5">
                          {lender.phone} {lender.email ? `• ${lender.email}` : ""} •{" "}
                          <span className="text-emerald-500 font-semibold">
                            {Number(lender.referrals_count || 0)}{" "}
                            {Number(lender.referrals_count || 0) === 1
                              ? "referral"
                              : "referrals"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isAdmin}
                          onClick={() =>
                            handleToggleLender(lender.id, lender.is_active)
                          }
                          className={`px-2.5 py-1 rounded-full font-medium cursor-pointer disabled:opacity-50 ${
                            lender.is_active
                              ? "bg-emerald-500/20 text-emerald-500"
                              : "bg-gray-500/20 text-gray-400"
                          }`}
                        >
                          {lender.is_active ? "Active Rotation" : "Paused"}
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEditLender(lender)}
                              className="px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 font-medium cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLender(lender.id)}
                              className="text-gray-400 hover:text-red-500 p-1 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Team Members & Invites */}
        <div className={`border rounded-xl p-6 space-y-6 ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Users size={18} style={{ color: brandColor }} />
              <div>
                <h2 className="text-base font-medium">
                  Team Members &amp; Automated Invites
                </h2>
                <p className="text-xs text-gray-400">
                  Invited teammates receive an email link and join this
                  OperReach workspace automatically
                </p>
              </div>
            </div>
            <span
              className={`text-xs border px-2.5 py-1 rounded-full ${subSurface}`}
            >
              {members.length} Active{" "}
              {members.length === 1 ? "Member" : "Members"}
            </span>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleInviteMember}
              className={`border rounded-lg p-4 space-y-3 ${subSurface}`}
            >
              <div className="text-xs font-medium flex items-center gap-1.5">
                <UserPlus size={14} style={{ color: brandColor }} />
                <span>Invite a Teammate</span>
              </div>

              {inviteError && (
                <div className="text-xs text-red-500 bg-red-500/10 border border-red-500/30 p-2 rounded">
                  {inviteError}
                </div>
              )}

              {inviteSuccess && (
                <div className="text-xs text-emerald-500 bg-emerald-500/10 border border-emerald-500/30 p-2 rounded flex items-center gap-1.5">
                  <MailCheck size={14} /> {inviteSuccess}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="agent@brokerage.com"
                  className={`flex-1 border rounded-lg px-3 py-2 text-sm outline-none ${inputSurface}`}
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className={`border rounded-lg px-3 py-2 text-sm outline-none cursor-pointer ${inputSurface}`}
                >
                  <option value="agent">Agent</option>
                  <option value="tc">Transaction Coordinator</option>
                  <option value="assistant">Assistant</option>
                  <option value="admin">Team Lead / Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={isInviting}
                  style={{ backgroundColor: brandColor }}
                  className="text-white text-sm font-medium px-4 py-2 rounded-lg hover:opacity-90 cursor-pointer"
                >
                  {isInviting ? "Sending..." : "Send Invite"}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-gray-500/20 border border-gray-500/20 rounded-lg overflow-hidden">
            {members.map((member) => {
              const isSelf = member.id === currentUserId;
              return (
                <div
                  key={member.id}
                  className={`flex items-center justify-between p-3.5 text-sm ${subSurface}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-500 font-semibold uppercase text-xs">
                      {member.email?.charAt(0)}
                    </div>
                    <div>
                      <div className="font-medium flex items-center gap-2">
                        <span>{member.email}</span>
                        {isSelf && (
                          <span className="text-[10px] bg-gray-500/20 text-gray-400 px-2 py-0.5 rounded">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-400">
                        Active OperReach Member
                      </div>
                    </div>
                  </div>

                  {isAdmin && !isSelf ? (
                    <div className="flex items-center gap-1">
                    <select
                      value={member.role}
                      onChange={(e) =>
                        handleRoleChange(member.id, e.target.value)
                      }
                      className={`border rounded-lg px-2.5 py-1 text-xs outline-none cursor-pointer ${inputSurface}`}
                    >
                      <option value="agent">Agent</option>
                      <option value="tc">Transaction Coordinator</option>
                      <option value="assistant">Assistant</option>
                      <option value="admin">Team Lead / Admin</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      title={`Remove ${member.email}`}
                      className="text-gray-400 hover:text-red-500 p-1 ml-1 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                    </div>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 text-xs border px-2.5 py-1 rounded capitalize ${inputSurface}`}
                    >
                      <Shield size={12} className="text-emerald-500" />
                      {member.role}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {invites.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                Invitations
              </h3>
              <div className="divide-y divide-gray-500/20 border border-gray-500/20 rounded-lg overflow-hidden">
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className={`flex items-center justify-between p-3 text-xs ${inputSurface}`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-medium">{inv.email}</span>
                      <span className="bg-gray-500/20 text-gray-400 px-2 py-0.5 rounded capitalize">
                        {inv.role}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded ${
                          inv.status === "Accepted"
                            ? "bg-emerald-500/20 text-emerald-500"
                            : "bg-amber-500/20 text-amber-500"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {inv.status === "Pending" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyInviteLink(inv.id, inv.email)
                          }
                          className="inline-flex items-center gap-1 bg-gray-500/20 hover:bg-gray-500/30 px-2.5 py-1 rounded cursor-pointer"
                        >
                          <Copy size={12} />
                          <span>
                            {copiedId === inv.id ? "Copied!" : "Copy Link"}
                          </span>
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          title="Delete invitation"
                          className="text-gray-400 hover:text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 1-Click Send Test Post Modal */}
      {showTestPostModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sendingTestPost) {
              setShowTestPostModal(false);
            }
          }}
        >
          <div className="bg-[#1A1D1F] border border-gray-700 rounded-2xl w-full max-w-lg p-6 text-white space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <Send size={16} className="text-emerald-400" />
                  <span>Send Live Social Media Test Post</span>
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Verify your Facebook Page, Instagram Business link, LinkedIn,
                  or Webhook and preview how your posts look live.
                </p>
              </div>
              <button
                type="button"
                disabled={sendingTestPost}
                onClick={() => setShowTestPostModal(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-300 font-semibold mb-1.5">
                  Select Channels to Test
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "facebook", label: "Facebook Page" },
                    { id: "instagram", label: "Instagram Business" },
                    { id: "linkedin", label: "LinkedIn" },
                    { id: "webhook", label: "Social Webhook (Make / Zapier)" },
                  ].map((ch) => {
                    const checked = testPostChannels.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition ${
                          checked
                            ? "bg-emerald-500/15 border-emerald-500/40 text-white"
                            : "bg-[#111315] border-gray-800 text-gray-400"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setTestPostChannels((prev) =>
                              checked
                                ? prev.filter((x) => x !== ch.id)
                                : [...prev, ch.id]
                            )
                          }
                          className="accent-emerald-500"
                        />
                        <span className="font-medium">{ch.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-gray-300 font-semibold mb-1">
                  Test Post Caption
                </label>
                <textarea
                  rows={4}
                  value={testPostCaption}
                  onChange={(e) => setTestPostCaption(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500 leading-relaxed"
                />
                <p className="text-[10px] text-gray-500 mt-1">
                  Uses your latest active listing photo (or a crisp fallback
                  home photo if none exist) so Instagram publishes cleanly.
                </p>
              </div>

              {testPostError && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 px-3 py-2 rounded-lg">
                  {testPostError}
                </div>
              )}

              {testPostResults && (
                <div className="space-y-2 pt-1">
                  {testPostResults.map((r) => (
                    <div
                      key={r.channel}
                      className={`p-3 rounded-lg border flex items-start justify-between gap-2 ${
                        r.ok
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold">
                          {r.ok ? "✓ " : "⚠ "}
                          {r.label}
                        </div>
                        <div className="text-[11px] opacity-90">{r.detail}</div>
                      </div>
                      {r.ok && r.permalink && (
                        <a
                          href={r.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                        >
                          <span>View Post</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-gray-800">
              <button
                type="button"
                disabled={sendingTestPost}
                onClick={() => setShowTestPostModal(false)}
                className="px-4 py-2 text-xs text-gray-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={sendingTestPost || testPostChannels.length === 0}
                onClick={handleRunTestPost}
                className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sendingTestPost ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>
                  {sendingTestPost
                    ? "Publishing Test Post..."
                    : "Publish Live Test Post"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}