"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { createClient } from "@/lib/supabase/client";
import {
  Briefcase,
  Plus,
  Search,
  Phone,
  Mail,
  Globe,
  Clock,
  MapPin,
  Edit3,
  Trash2,
  Megaphone,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  DollarSign,
  Send,
  X,
} from "lucide-react";

const VENDOR_TYPES = [
  "Home Inspector",
  "Mortgage Lender",
  "Roofer",
  "Title Company",
  "Plumber",
  "HVAC",
  "Electrician",
  "General Contractor",
  "Photographer / Videographer",
  "Moving Company",
  "Insurance Agent",
  "Handyman",
  "Landscaping / Lawn",
  "Staging / Cleaning",
  "Other",
];

const TIERS = [
  {
    id: "directory",
    name: "Directory Partner",
    price: 39,
    desc: "Preferred Vendor Directory listing + 2 automated organic social posts/mo.",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  {
    id: "ad_sponsor",
    name: "Featured Ad Sponsor",
    price: 179,
    desc: "Directory + 2 organic social posts/mo + 2 paid local promo ads/mo.",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  {
    id: "lead_capture",
    name: "Sponsored Lead Capture",
    price: 349,
    desc: "Everything above + exclusive homeowner lead capture routed directly to vendor.",
    badge: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  },
];

const EMPTY_FORM = {
  company_name: "",
  vendor_type: "Home Inspector",
  contact_name: "",
  phone: "",
  email: "",
  website: "",
  service_areas: "Northeast Florida",
  hours_of_operation: "Mon-Fri 8am - 6pm",
  logo_url: "",
  notes: "",
  status: "Active Partner",
  tier: "directory",
  monthly_rate: "39",
};

export default function VendorsClient({
  userEmail,
  tenantId,
  tenant,
  initialVendors,
}: {
  userEmail: string;
  tenantId: string;
  tenant: any;
  initialVendors: any[];
}) {
  const supabase = createClient();
  const [vendors, setVendors] = useState<any[]>(initialVendors);
  const [activeTab, setActiveTab] = useState<"directory" | "outreach" | "recruit_ads">("directory");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const teamName = tenant?.agent_name || tenant?.brokerage || tenant?.name || "Our Real Estate Team";
  const brokerageName = tenant?.brokerage || tenant?.name || "RE/MAX Specialists";

  // Vendor Recruitment Ad Builder State
  const [recruitTarget, setRecruitTarget] = useState("Local Contractors, Inspectors, Roofers & Lenders");
  const [recruitArea, setRecruitArea] = useState("Northeast Florida");
  const [recruitOffer, setRecruitOffer] = useState("Founding Partner spots open starting at $39/mo (or $179/mo with 2 paid local promo ads/month)");
  const [recruitHeadline, setRecruitHeadline] = useState(`Get Promoted to Active ${"Northeast Florida"} Homebuyers & Sellers`);
  const [recruitBody, setRecruitBody] = useState(
    `Are you a local home inspector, roofer, plumber, mover, contractor, or lender in Northeast Florida?\n\n${teamName} (${brokerageName}) is opening spots in our Preferred Vendor Partner Program! Get featured in our homeowner directory, promoted twice a month on our social channels, and optionally run co-branded local promo ads directly to our buyer & seller audience.\n\nNo shared-lead bidding wars. Limited to 2 partners per trade.\n\nTap "Apply Now" below to lock in our Founding Partner rate!`
  );

  const filteredVendors = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return vendors.filter((v) => {
      if (typeFilter !== "All" && v.vendor_type !== typeFilter) return false;
      if (!q) return true;
      return (
        String(v.company_name || "").toLowerCase().includes(q) ||
        String(v.vendor_type || "").toLowerCase().includes(q) ||
        String(v.contact_name || "").toLowerCase().includes(q) ||
        String(v.service_areas || "").toLowerCase().includes(q)
      );
    });
  }, [vendors, searchQuery, typeFilter]);

  const activeMrr = useMemo(() => {
    return vendors
      .filter((v) => v.status === "Active Partner")
      .reduce((sum, v) => sum + Number(v.monthly_rate || 0), 0);
  }, [vendors]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4500);
  };

  const openAddModal = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setModalOpen(true);
  };

  const openEditModal = (v: any) => {
    setEditingId(v.id);
    setForm({
      company_name: v.company_name || "",
      vendor_type: v.vendor_type || "Home Inspector",
      contact_name: v.contact_name || "",
      phone: v.phone || "",
      email: v.email || "",
      website: v.website || "",
      service_areas: v.service_areas || "Northeast Florida",
      hours_of_operation: v.hours_of_operation || "",
      logo_url: v.logo_url || "",
      notes: v.notes || "",
      status: v.status || "Active Partner",
      tier: v.tier || "directory",
      monthly_rate: String(v.monthly_rate ?? 39),
    });
    setModalOpen(true);
  };

  const handleTierSelect = (tierId: string) => {
    const found = TIERS.find((t) => t.id === tierId);
    setForm((prev) => ({
      ...prev,
      tier: tierId,
      monthly_rate: String(found ? found.price : prev.monthly_rate),
    }));
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.company_name.trim() || !tenantId) return;
    setSaving(true);
    const payload = {
      tenant_id: tenantId,
      company_name: form.company_name.trim(),
      vendor_type: form.vendor_type,
      contact_name: form.contact_name.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      website: form.website.trim() || null,
      service_areas: form.service_areas.trim() || "Northeast Florida",
      hours_of_operation: form.hours_of_operation.trim() || null,
      logo_url: form.logo_url.trim() || null,
      notes: form.notes.trim() || null,
      status: form.status,
      tier: form.tier,
      monthly_rate: Number(form.monthly_rate) || 0,
      updated_at: new Date().toISOString(),
    };

    if (editingId) {
      const { data, error } = await supabase
        .from("vendors")
        .update(payload)
        .eq("id", editingId)
        .select()
        .single();
      setSaving(false);
      if (!error && data) {
        setVendors((prev) => prev.map((v) => (v.id === editingId ? data : v)));
        setModalOpen(false);
        showToast(`Updated ${data.company_name}!`);
      } else {
        showToast(`Error: ${error?.message || "Could not update vendor"}`);
      }
    } else {
      const { data, error } = await supabase
        .from("vendors")
        .insert([payload])
        .select()
        .single();
      setSaving(false);
      if (!error && data) {
        setVendors((prev) => [data, ...prev]);
        setModalOpen(false);
        showToast(`Added ${data.company_name} to Vendor List!`);
      } else {
        showToast(`Error: ${error?.message || "Could not save vendor"}`);
      }
    }
  };

  const handleDeleteVendor = async (id: string, name: string) => {
    if (!confirm(`Delete ${name} from your Vendor List?`)) return;
    setVendors((prev) => prev.filter((v) => v.id !== id));
    await supabase.from("vendors").delete().eq("id", id);
    showToast(`Removed ${name}.`);
  };

  const copyText = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    showToast(`${label} copied to clipboard!`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const buildVendorPitch = (v: any) =>
    `Hi ${v.contact_name || "there"}, this is ${teamName} with ${brokerageName}. We're building our Preferred Vendor Partner Network for our ${v.service_areas || "Northeast Florida"} buyers & sellers and only taking 2 ${v.vendor_type} partners. Plans start at $39/mo (directory + 2 social promos/mo) or $179/mo (includes 2 paid local promo ads/mo). Want me to send over the quick details?`;

  const applyRecruitTemplate = (preset: "general" | "contractors" | "lenders") => {
    if (preset === "contractors") {
      setRecruitTarget("Roofers, Plumbers, HVAC & Home Inspectors");
      setRecruitHeadline(`Attention ${recruitArea} Contractors: Partner With Our Real Estate Team`);
      setRecruitBody(
        `Tired of paying Angi & Thumbtack for shared leads?\n\n${teamName} (${brokerageName}) works with active homebuyers and sellers across ${recruitArea} every week — and they constantly ask us for trusted roofers, inspectors, plumbers, and HVAC pros.\n\nJoin our Preferred Vendor Partner Program (${recruitOffer}) and get featured directly to our client base + promoted on our social channels & local ads.\n\nOnly 2 spots per trade. Tap "Apply Now" to claim your spot!`
      );
    } else if (preset === "lenders") {
      setRecruitTarget("Local Mortgage Lenders, Title & Insurance Agents");
      setRecruitHeadline(`Co-Market With ${brokerageName} Across ${recruitArea}`);
      setRecruitBody(
        `Looking to get your brand in front of active ${recruitArea} buyers and sellers every month?\n\nOur Preferred Vendor Partner Program gives local real estate pros a featured directory spot, 2x/month social spotlights, and optional co-branded local promo ads (${recruitOffer}).\n\nTap "Apply Now" to request partner availability in your category!`
      );
    } else {
      setRecruitTarget("Local Contractors, Inspectors, Roofers & Lenders");
      setRecruitHeadline(`Get Promoted to Active ${recruitArea} Homebuyers & Sellers`);
      setRecruitBody(
        `Are you a local home inspector, roofer, plumber, mover, contractor, or lender in ${recruitArea}?\n\n${teamName} (${brokerageName}) is opening spots in our Preferred Vendor Partner Program! Get featured in our homeowner directory, promoted twice a month on our social channels, and optionally run co-branded local promo ads directly to our buyer & seller audience.\n\nNo shared-lead bidding wars. Limited to 2 partners per trade.\n\nTap "Apply Now" below to lock in our Founding Partner rate!`
      );
    }
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search vendors by company, trade, contact, or area..."
    >
      <div className="space-y-6 pb-10">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold flex items-center gap-2.5">
              <Briefcase size={22} className="text-emerald-400" />
              <span>Preferred Vendor Network</span>
            </h1>
            <p className="text-xs text-gray-400 mt-1">
              Manage your trusted local vendors, pitch paid partner sponsorships, and run B2B recruitment ads to sign up new vendors.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 font-semibold flex items-center gap-1.5">
              <DollarSign size={14} />
              <span>Est. Partner MRR: ${activeMrr.toLocaleString()}/mo</span>
            </div>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus size={15} />
              <span>Add Vendor</span>
            </button>
          </div>
        </div>

        {toast && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
            {toast}
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-800 pb-3">
          {[
            { id: "directory", label: `Vendor Directory (${vendors.length})`, icon: Briefcase },
            { id: "outreach", label: "Sponsorship Tiers & Pitch", icon: Send },
            { id: "recruit_ads", label: "Run Vendor Recruitment Ads", icon: Megaphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                  active
                    ? "bg-emerald-600 border-emerald-500 text-white"
                    : "bg-[#1A1D1F] border-gray-800 text-gray-300 hover:border-gray-600"
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: VENDOR DIRECTORY */}
        {activeTab === "directory" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="bg-[#1A1D1F] border border-gray-800 rounded-xl px-3 py-1.5 text-xs text-gray-200 outline-none"
              >
                <option value="All">All Vendor Types</option>
                {VENDOR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <span className="text-xs text-gray-400">
                Showing {filteredVendors.length} vendor{filteredVendors.length === 1 ? "" : "s"}
              </span>
            </div>

            {filteredVendors.length === 0 ? (
              <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-10 text-center space-y-3">
                <p className="text-sm text-gray-300 font-medium">No vendors added yet.</p>
                <p className="text-xs text-gray-400">
                  Add your trusted inspectors, lenders, roofers, plumbers, and movers — or switch to &ldquo;Run Vendor Recruitment Ads&rdquo; to attract paying partners.
                </p>
                <button
                  type="button"
                  onClick={openAddModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add First Vendor</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredVendors.map((v) => {
                  const tierObj = TIERS.find((t) => t.id === v.tier) || TIERS[0];
                  return (
                    <div
                      key={v.id}
                      className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            {v.logo_url ? (
                              <img
                                src={v.logo_url}
                                alt={v.company_name}
                                className="w-10 h-10 rounded-xl object-cover border border-gray-700 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-sm shrink-0">
                                {String(v.company_name || "V").charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-white truncate">
                                {v.company_name}
                              </h3>
                              <div className="text-[11px] text-emerald-400 font-medium">
                                {v.vendor_type}
                              </div>
                            </div>
                          </div>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${tierObj.badge}`}>
                            ${Number(v.monthly_rate || tierObj.price)}/mo
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs text-gray-300">
                          {v.contact_name && <div>Contact: <strong>{v.contact_name}</strong></div>}
                          {v.phone && (
                            <div className="flex items-center gap-1.5 text-gray-400">
                              <Phone size={12} /> <span>{v.phone}</span>
                            </div>
                          )}
                          {v.email && (
                            <div className="flex items-center gap-1.5 text-gray-400 truncate">
                              <Mail size={12} /> <span className="truncate">{v.email}</span>
                            </div>
                          )}
                          {v.service_areas && (
                            <div className="flex items-center gap-1.5 text-gray-400">
                              <MapPin size={12} /> <span>{v.service_areas}</span>
                            </div>
                          )}
                          {v.hours_of_operation && (
                            <div className="flex items-center gap-1.5 text-gray-400">
                              <Clock size={12} /> <span>{v.hours_of_operation}</span>
                            </div>
                          )}
                          {v.website && (
                            <a
                              href={v.website.startsWith("http") ? v.website : `https://${v.website}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                            >
                              <Globe size={12} /> <span>Website</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-gray-800 gap-2">
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-gray-800 text-gray-300">
                          {v.status}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copyText(`pitch-${v.id}`, buildVendorPitch(v), "Vendor pitch")}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                          >
                            {copiedKey === `pitch-${v.id}` ? "Copied!" : "Copy Pitch"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(v)}
                            className="p-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 cursor-pointer"
                            title="Edit vendor"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVendor(v.id, v.company_name)}
                            className="p-1.5 rounded-lg bg-gray-800 hover:bg-red-500/20 text-gray-400 hover:text-red-400 cursor-pointer"
                            title="Delete vendor"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SPONSORSHIP TIERS & PITCH */}
        {activeTab === "outreach" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {TIERS.map((tier) => (
                <div
                  key={tier.id}
                  className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${tier.badge}`}>
                      {tier.name}
                    </span>
                    <span className="text-xl font-bold text-white">${tier.price}<span className="text-xs text-gray-400 font-normal">/mo</span></span>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">{tier.desc}</p>
                  <div className="text-[11px] text-gray-500 pt-2 border-t border-gray-800">
                    Stripe Checkout ready — framed as fair-market co-marketing &amp; advertising (RESPA-compliant).
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">1-Click Vendor Outreach Pitch Script</h2>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      "master-pitch",
                      buildVendorPitch({ contact_name: "[Name]", vendor_type: "[Trade]", service_areas: "Northeast Florida" }),
                      "Master pitch script"
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {copiedKey === "master-pitch" ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedKey === "master-pitch" ? "Copied!" : "Copy Pitch Script"}</span>
                </button>
              </div>
              <p className="text-xs text-gray-300 bg-[#111315] border border-gray-800 rounded-xl p-3.5 leading-relaxed">
                {buildVendorPitch({ contact_name: "[Name]", vendor_type: "[Trade]", service_areas: "Northeast Florida" })}
              </p>
            </div>
          </div>
        )}

        {/* TAB 3: RUN VENDOR RECRUITMENT ADS */}
        {activeTab === "recruit_ads" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Ad Builder */}
            <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <Sparkles size={16} className="text-emerald-400" />
                    <span>Vendor Recruitment Ad Builder</span>
                  </h2>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Run Facebook &amp; Instagram ads to sign up local contractors, inspectors, and lenders into your partner program.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyRecruitTemplate("general")}
                  className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 cursor-pointer"
                >
                  All Local Vendors
                </button>
                <button
                  type="button"
                  onClick={() => applyRecruitTemplate("contractors")}
                  className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 cursor-pointer"
                >
                  Contractors &amp; Roofers
                </button>
                <button
                  type="button"
                  onClick={() => applyRecruitTemplate("lenders")}
                  className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 cursor-pointer"
                >
                  Lenders &amp; Title
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Target Audience</label>
                  <input
                    type="text"
                    value={recruitTarget}
                    onChange={(e) => setRecruitTarget(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Target Market Area</label>
                  <input
                    type="text"
                    value={recruitArea}
                    onChange={(e) => setRecruitArea(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Ad Headline</label>
                <input
                  type="text"
                  value={recruitHeadline}
                  onChange={(e) => setRecruitHeadline(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Primary Ad Copy</label>
                <textarea
                  rows={7}
                  value={recruitBody}
                  onChange={(e) => setRecruitBody(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      "recruit-ad",
                      `HEADLINE: ${recruitHeadline}\n\n${recruitBody}`,
                      "Vendor recruitment ad copy"
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {copiedKey === "recruit-ad" ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedKey === "recruit-ad" ? "Copied Ad Copy!" : "Copy Ad Copy"}</span>
                </button>
                <Link
                  href="/ads"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  <Megaphone size={14} />
                  <span>Launch in Ad Studio</span>
                  <ExternalLink size={12} />
                </Link>
              </div>
            </div>

            {/* Right: Live FB/IG Ad Preview */}
            <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-5 space-y-4">
              <div className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                Live Facebook &amp; Instagram Recruitment Ad Preview
              </div>
              <div className="bg-white rounded-xl overflow-hidden text-slate-900 border border-slate-200 shadow-lg">
                <div className="p-3 flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center">
                    {teamName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#1877F2]">{teamName} • {brokerageName}</div>
                    <div className="text-[11px] text-slate-500">Sponsored • B2B Local Partner Program</div>
                  </div>
                </div>
                <div className="px-3 pb-3 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                  {recruitBody}
                </div>
                <div className="bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 p-6 text-white space-y-2">
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider bg-emerald-500 text-white px-2.5 py-0.5 rounded-full">
                    Preferred Vendor Program
                  </span>
                  <div className="text-lg font-bold leading-snug">{recruitHeadline}</div>
                  <div className="text-xs text-emerald-200">
                    Target: {recruitTarget} • {recruitArea}
                  </div>
                </div>
                <div className="p-3 bg-slate-100 flex items-center justify-between gap-2 border-t border-slate-200">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase text-slate-500">OPERREACH PARTNER NETWORK</div>
                    <div className="text-xs font-bold truncate">{recruitHeadline}</div>
                  </div>
                  <span className="px-3 py-1.5 rounded-md bg-slate-200 text-slate-900 text-xs font-semibold shrink-0">
                    Apply Now
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-gray-400">
                Tip: In Meta Ad Studio, select <strong>General / Custom Ad</strong> and target local business owners in {recruitArea} (no Housing Special Ad Category required for B2B vendor recruitment!).
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Vendor Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#1A1D1F] border border-gray-700 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                {editingId ? "Edit Vendor" : "Add New Vendor"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveVendor} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Company Name *</label>
                  <input
                    type="text"
                    required
                    value={form.company_name}
                    onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Vendor Type *</label>
                  <select
                    value={form.vendor_type}
                    onChange={(e) => setForm({ ...form, vendor_type: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  >
                    {VENDOR_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={form.contact_name}
                    onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Website</label>
                  <input
                    type="text"
                    placeholder="https://..."
                    value={form.website}
                    onChange={(e) => setForm({ ...form, website: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Service Areas</label>
                  <input
                    type="text"
                    value={form.service_areas}
                    onChange={(e) => setForm({ ...form, service_areas: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Hours of Operation</label>
                  <input
                    type="text"
                    value={form.hours_of_operation}
                    onChange={(e) => setForm({ ...form, hours_of_operation: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Partner Tier</label>
                  <select
                    value={form.tier}
                    onChange={(e) => handleTierSelect(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  >
                    {TIERS.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} (${t.price}/mo)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Monthly Rate ($)</label>
                  <input
                    type="number"
                    value={form.monthly_rate}
                    onChange={(e) => setForm({ ...form, monthly_rate: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  >
                    <option value="Active Partner">Active Partner</option>
                    <option value="Prospect">Prospect</option>
                    <option value="Contacted">Contacted</option>
                    <option value="Paused">Paused</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Logo Image URL (optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={form.logo_url}
                  onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-gray-800 text-gray-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Add Vendor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}