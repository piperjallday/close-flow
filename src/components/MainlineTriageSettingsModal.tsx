"use client";

import { useState, useEffect } from "react";
import {
  PhoneForwarded,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  Loader2,
  UserPlus,
  Sparkles,
  Copy,
} from "lucide-react";

interface TeamMemberRoute {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  handles: string;
  active: boolean;
}

interface MainlineModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function MainlineTriageSettingsModal({
  isOpen,
  onClose,
}: MainlineModalProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [areaCode, setAreaCode] = useState("904");
  const [mainlinePhone, setMainlinePhone] = useState("");
  const [existingMainNumber, setExistingMainNumber] = useState("");
  const [businessDisplayName, setBusinessDisplayName] = useState("");
  const [customGreeting, setCustomGreeting] = useState("");
  const [confidencePct, setConfidencePct] = useState(80);
  const [roster, setRoster] = useState<TeamMemberRoute[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedForwardCode, setCopiedForwardCode] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    setErrorMsg("");
    setStatusMsg("");

    fetch("/api/call-center/mainline/config")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const cfg = data.config || {};
        setMainlinePhone(data.mainlinePhoneNumber || "");
        setExistingMainNumber(cfg.existing_main_number || "");
        const defaultBiz = [data.agentName, data.brokerage]
          .filter(Boolean)
          .join(" with ");
        setBusinessDisplayName(cfg.business_display_name || defaultBiz);
        setCustomGreeting(
          cfg.custom_greeting ||
            `Thank you for calling ${
              cfg.business_display_name || defaultBiz || "our office"
            }, how can I help you?`
        );
        setConfidencePct(Number(cfg.confidence_threshold_pct ?? 80));
        setRoster(
          Array.isArray(cfg.team_roster) && cfg.team_roster.length > 0
            ? cfg.team_roster
            : [
                {
                  id: crypto.randomUUID(),
                  name: data.agentName || "Lead Agent",
                  role: "Lead Agent / Owner",
                  phone: "",
                  email: "",
                  handles:
                    "Sellers, complex deal questions, and direct requests",
                  active: true,
                },
              ]
        );
      })
      .catch(() => {
        if (active) setErrorMsg("Could not load mainline settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAddPerson = () => {
    setRoster((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: "",
        role: "Operations / Coordinator",
        phone: "",
        email: "",
        handles: "Listing logistics, showing coordination, and callbacks",
        active: true,
      },
    ]);
  };

  const handleUpdatePerson = (
    id: string,
    field: keyof TeamMemberRoute,
    value: any
  ) => {
    setRoster((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  };

  const handleRemovePerson = (id: string) => {
    setRoster((prev) => prev.filter((p) => p.id !== id));
  };

  const handleProvisionNewNumber = async () => {
    setProvisioning(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/call-center/mainline/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ areaCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not provision number.");
      setMainlinePhone(data.phoneNumber);
      setStatusMsg(
        `Provisioned new AI Mainline number ${data.phoneNumber}! Ready to answer or forward your cell to.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Provisioning failed.");
    } finally {
      setProvisioning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/call-center/mainline/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mainlinePhoneNumber: mainlinePhone,
          config: {
            enabled: true,
            business_display_name: businessDisplayName,
            custom_greeting: customGreeting,
            existing_main_number: existingMainNumber,
            confidence_threshold_pct: confidencePct,
            team_roster: roster.filter((r) => r.name.trim()),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings.");
      setStatusMsg(
        "Saved! Your AI Mainline Receptionist greeting & active team routing are live immediately."
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const cleanDigits = mainlinePhone.replace(/\D/g, "").slice(-10);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl w-full max-w-2xl p-6 text-white space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-green-500/15 text-green-400">
              <PhoneForwarded size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold">
                AI Mainline Receptionist &amp; Team Call Routing
              </h3>
              <p className="text-xs text-gray-400">
                Customize your greeting, buy or forward your main number, and add/remove team members anytime
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-gray-400">
            Loading your mainline receptionist settings...
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5 text-xs">
            {errorMsg && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-3 rounded-xl">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 p-3 rounded-xl flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            {/* 1. Dedicated AI Number OR Forward Existing Main Line */}
            <div className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-3">
              <div className="font-semibold text-gray-200 text-sm">
                1. Mainline Number Setup (Buy New or Forward Your Existing Cell)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Dedicated AI Receptionist Line
                  </label>
                  <input
                    type="text"
                    value={mainlinePhone}
                    onChange={(e) => setMainlinePhone(e.target.value)}
                    placeholder="+19045550199"
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>

                <div>
                  <label className="block text-gray-400 mb-1">
                    Or Provision a New Local AI Number
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={3}
                      value={areaCode}
                      onChange={(e) => setAreaCode(e.target.value)}
                      placeholder="904"
                      className="w-20 bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white text-center outline-none"
                    />
                    <button
                      type="button"
                      disabled={provisioning}
                      onClick={handleProvisionNewNumber}
                      className="flex-1 py-2 px-3 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {provisioning ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Plus size={13} />
                      )}
                      <span>
                        {provisioning ? "Provisioning..." : "Get Local Number"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-1 border-t border-gray-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Your Personal / Office Main Number (Optional Forwarding)
                  </label>
                  <input
                    type="text"
                    value={existingMainNumber}
                    onChange={(e) => setExistingMainNumber(e.target.value)}
                    placeholder="(904) 746-4643"
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
                {cleanDigits && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`*71${cleanDigits}`);
                      setCopiedForwardCode(true);
                      setTimeout(() => setCopiedForwardCode(false), 2500);
                    }}
                    className="py-2 px-3 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy size={12} />
                    <span>
                      {copiedForwardCode
                        ? "✓ Copied *71 Code!"
                        : `Copy Unanswered Forward (*71${cleanDigits})`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. Editable Greeting & 80% Confidence Keypad Threshold */}
            <div className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gray-200 text-sm">
                  2. Custom Brand Greeting &amp; Keypad Fallback
                </span>
                <span className="text-[11px] text-green-400 inline-flex items-center gap-1">
                  <Sparkles size={12} /> Updates live on next call
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-gray-400 mb-1">
                    Brand / Team Display Name
                  </label>
                  <input
                    type="text"
                    value={businessDisplayName}
                    onChange={(e) => setBusinessDisplayName(e.target.value)}
                    placeholder="Frankie Guerrido with RE/MAX Specialists and Guerrido Labs"
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Keypad Fallback Threshold (%)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={confidencePct}
                    onChange={(e) =>
                      setConfidencePct(Number(e.target.value) || 80)
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">
                  Exact Opening Spoken Greeting
                </label>
                <textarea
                  rows={2}
                  value={customGreeting}
                  onChange={(e) => setCustomGreeting(e.target.value)}
                  className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                />
              </div>
            </div>

            {/* 3. Dynamic Team Routing Roster (Toggle Off or Remove Anyone Instantly) */}
            <div className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-gray-200 text-sm">
                    3. Team Routing Roster (Who Calls Transfer / Route To)
                  </div>
                  <p className="text-[11px] text-gray-400">
                    Toggle anyone OFF (or delete them) and the AI immediately stops mentioning or transferring to them.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddPerson}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus size={13} />
                  <span>Add Person</span>
                </button>
              </div>

              <div className="space-y-3">
                {roster.map((person) => (
                  <div
                    key={person.id}
                    className={`border rounded-xl p-3 space-y-2.5 transition ${
                      person.active
                        ? "bg-[#1A1D1F] border-gray-700"
                        : "bg-[#141618] border-gray-800 opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="text"
                          placeholder="Name (e.g. Frankie or Chazelle)"
                          value={person.name}
                          onChange={(e) =>
                            handleUpdatePerson(
                              person.id,
                              "name",
                              e.target.value
                            )
                          }
                          className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white font-semibold w-44 outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Role (e.g. Lead Agent / Operations)"
                          value={person.role}
                          onChange={(e) =>
                            handleUpdatePerson(
                              person.id,
                              "role",
                              e.target.value
                            )
                          }
                          className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200 flex-1 outline-none"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
                          <input
                            type="checkbox"
                            checked={person.active}
                            onChange={(e) =>
                              handleUpdatePerson(
                                person.id,
                                "active",
                                e.target.checked
                              )
                            }
                            className="accent-green-500 w-3.5 h-3.5"
                          />
                          <span
                            className={
                              person.active ? "text-green-400" : "text-gray-500"
                            }
                          >
                            {person.active ? "Active" : "Off"}
                          </span>
                        </label>
                        {roster.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemovePerson(person.id)}
                            title="Remove from AI routing immediately"
                            className="text-gray-500 hover:text-red-400 p-1 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="tel"
                        placeholder="Direct Transfer / SMS Alert Phone"
                        value={person.phone}
                        onChange={(e) =>
                          handleUpdatePerson(person.id, "phone", e.target.value)
                        }
                        className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <input
                        type="email"
                        placeholder="Task & Alert Email"
                        value={person.email}
                        onChange={(e) =>
                          handleUpdatePerson(person.id, "email", e.target.value)
                        }
                        className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                    </div>

                    <input
                      type="text"
                      placeholder="What calls should route to this person? (e.g. Sellers, complex negotiations, direct asks)"
                      value={person.handles}
                      onChange={(e) =>
                        handleUpdatePerson(person.id, "handles", e.target.value)
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-300 outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
              >
                {saving ? "Saving..." : "Save Mainline & Routing"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}