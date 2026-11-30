'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Flame,
  ThermometerSun,
  Snowflake,
  MessageSquare,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  Clock,
  ShieldCheck,
  Lock,
  ExternalLink,
  RefreshCw,
  Search,
  Sparkles,
  Plus,
  X,
  UserCheck,
} from 'lucide-react';
import LeadCaptureWidget from '@/components/LeadCaptureWidget';
import { sendLeadToOperDeal } from '@/utils/operdealHandoff';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const OPERDEAL_URL = process.env.NEXT_PUBLIC_OPERDEAL_URL || 'https://operdeal.com';

const supabase =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

const ADMIN_EMAILS = ['frankieguerridoworks@gmail.com', 'frankieguerridworks@gmail.com'];

interface LeadRecord {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  email: string | null;
  source: string | null;
  tcpa_consent: boolean;
  intent: 'BUYER' | 'SELLER' | 'INVESTOR' | string;
  location: string | null;
  price_range: string | null;
  motivation: string | null;
  has_agent: boolean;
  financing: string | null;
  timeline: string | null;
  score: number;
  tier: 'HOT' | 'WARM' | 'COLD' | string;
  status: string;
}

interface LeadMessage {
  id: string;
  created_at: string;
  lead_id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  body: string;
}

export default function OperReachDashboard() {
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [messages, setMessages] = useState<LeadMessage[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<'ALL' | 'HOT' | 'WARM' | 'COLD'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCaptureModal, setShowCaptureModal] = useState(false);

  // Subscription state (checked against Supabase session + team_members)
  const [userEmail, setUserEmail] = useState<string>('');
  const [userPlan, setUserPlan] = useState<string>('Free Tier');

  const isAdmin = ADMIN_EMAILS.includes(userEmail.trim().toLowerCase());
  const hasOperDealSubscription =
    isAdmin || (Boolean(userPlan) && userPlan !== 'Free Tier');

  const fetchLeads = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('leads')
      .select('*')
      .order('score', { ascending: false })
      .order('created_at', { ascending: false });

    if (!error && data) {
      setLeads(data as LeadRecord[]);
      if (!selectedLeadId && data.length > 0) {
        setSelectedLeadId(data[0].id);
      }
    }
    setLoading(false);
  };

  const fetchMessagesForLead = async (leadId: string) => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('lead_messages')
      .select('*')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setMessages(data as LeadMessage[]);
    } else {
      setMessages([]);
    }
  };

  useEffect(() => {
    const init = async () => {
      if (supabase) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const email = session?.user?.email?.trim().toLowerCase() || '';
        setUserEmail(email);

        if (email) {
          const { data: member } = await supabase
            .from('team_members')
            .select('plan')
            .ilike('email', email)
            .maybeSingle();
          if (member?.plan) setUserPlan(member.plan);
        }
      }
      await fetchLeads();
    };

    init();

    // Auto-refresh every 5 seconds so inbound SMS score updates appear live
    const interval = setInterval(fetchLeads, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (selectedLeadId) {
      fetchMessagesForLead(selectedLeadId);
    } else {
      setMessages([]);
    }
  }, [selectedLeadId, leads]);

  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (tierFilter !== 'ALL' && lead.tier !== tierFilter) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        lead.name.toLowerCase().includes(q) ||
        (lead.location || '').toLowerCase().includes(q) ||
        (lead.phone || '').toLowerCase().includes(q) ||
        (lead.email || '').toLowerCase().includes(q)
      );
    });
  }, [leads, tierFilter, searchQuery]);

  const activeLead = useMemo(() => {
    if (filteredLeads.length === 0) return null;
    return filteredLeads.find((l) => l.id === selectedLeadId) || filteredLeads[0];
  }, [filteredLeads, selectedLeadId]);

  const stats = useMemo(() => {
    const hot = leads.filter((l) => l.tier === 'HOT').length;
    const warm = leads.filter((l) => l.tier === 'WARM').length;
    const engaged = leads.filter((l) => l.status === 'ENGAGED' || l.status === 'QUALIFIED').length;
    const avgScore =
      leads.length > 0
        ? Math.round(leads.reduce((sum, l) => sum + (Number(l.score) || 0), 0) / leads.length)
        : 0;
    return { total: leads.length, hot, warm, engaged, avgScore };
  }, [leads]);

  const handleSendToOperDeal = (lead: LeadRecord) => {
    if (!hasOperDealSubscription) {
      window.open(`${OPERDEAL_URL}/?action=upgrade&from=operreach`, '_blank', 'noopener,noreferrer');
      return;
    }
    sendLeadToOperDeal(lead);
  };

  const renderTierBadge = (tier: string) => {
    if (tier === 'HOT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
          <Flame className="w-3 h-3" /> HOT
        </span>
      );
    }
    if (tier === 'WARM') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
          <ThermometerSun className="w-3 h-3" /> WARM
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">
        <Snowflake className="w-3 h-3" /> COLD
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* HEADER */}
      <header className="border-b border-slate-800 bg-slate-900/95 backdrop-blur-md sticky top-0 z-30 px-4 lg:px-8 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600 flex items-center justify-center font-black text-white shadow-md">
              OR
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base text-white tracking-tight">OperReach</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                  Lead Engine
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                LPMAMA Qualification • Sub-60s Speed-to-Lead • OperDeal Handoff
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCaptureModal(true)}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Test Capture Widget</span>
            </button>

            <button
              type="button"
              onClick={fetchLeads}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title="Refresh Leads"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            <a
              href={OPERDEAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Open OperDeal</span>
              <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-8 space-y-6">
        {/* KPI BAR */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4">
            <span className="text-[11px] uppercase font-semibold text-slate-400">Total Leads</span>
            <div className="text-2xl font-bold text-white mt-1">{stats.total}</div>
            <span className="text-[11px] text-slate-400">Avg Score: {stats.avgScore}/100</span>
          </div>
          <div className="bg-slate-900/70 border border-rose-500/30 rounded-2xl p-4">
            <span className="text-[11px] uppercase font-semibold text-rose-300">Hot Leads (75+)</span>
            <div className="text-2xl font-bold text-rose-400 mt-1">{stats.hot}</div>
            <span className="text-[11px] text-slate-400">Call within 5 minutes</span>
          </div>
          <div className="bg-slate-900/70 border border-amber-500/30 rounded-2xl p-4">
            <span className="text-[11px] uppercase font-semibold text-amber-300">Warm Leads</span>
            <div className="text-2xl font-bold text-amber-400 mt-1">{stats.warm}</div>
            <span className="text-[11px] text-slate-400">Active SMS nurture</span>
          </div>
          <div className="bg-slate-900/70 border border-emerald-500/30 rounded-2xl p-4">
            <span className="text-[11px] uppercase font-semibold text-emerald-300">SMS Engaged</span>
            <div className="text-2xl font-bold text-emerald-400 mt-1">{stats.engaged}</div>
            <span className="text-[11px] text-slate-400">Replied to speed-to-lead</span>
          </div>
        </section>

        {/* MAIN SPLIT VIEW */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: LEAD LIST */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-slate-900/80 border border-slate-800 p-3.5 rounded-2xl space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search name, area, phone, or email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {(['ALL', 'HOT', 'WARM', 'COLD'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTierFilter(tab)}
                    className={`px-3 py-1 rounded-xl text-[11px] font-semibold transition ${
                      tierFilter === tab
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab === 'ALL' ? 'All Leads' : tab}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading leads...</div>
            ) : filteredLeads.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
                <Sparkles className="w-7 h-7 text-rose-400 mx-auto" />
                <p className="text-sm font-bold text-white">No leads yet</p>
                <p className="text-xs text-slate-400">
                  Click <strong>Test Capture Widget</strong> above to submit a test lead and see LPMAMA scoring in action.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLeads.map((lead) => {
                  const isSelected = lead.id === activeLead?.id;
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => setSelectedLeadId(lead.id)}
                      className={`w-full p-4 rounded-2xl border text-left transition ${
                        isSelected
                          ? 'bg-slate-900 border-rose-500 shadow-lg'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-white">{lead.name}</span>
                            {renderTierBadge(lead.tier)}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {lead.intent} • {lead.location || 'Area TBD'} • {lead.price_range || 'Budget TBD'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-black text-white">{lead.score}</div>
                          <div className="text-[10px] text-slate-400 uppercase">Score</div>
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Status: <strong className="text-slate-200">{lead.status}</strong></span>
                        <span>{new Date(lead.created_at).toLocaleDateString()}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: LEAD DETAIL + LPMAMA + SMS HISTORY */}
          <div className="lg:col-span-7 space-y-6">
            {activeLead ? (
              <>
                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-bold text-white">{activeLead.name}</h2>
                        {renderTierBadge(activeLead.tier)}
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-bold">
                          {activeLead.intent}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 mt-1.5">
                        <span className="flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-emerald-400" />
                          {activeLead.phone}
                        </span>
                        {activeLead.email && (
                          <span className="flex items-center gap-1">
                            <Mail className="w-3.5 h-3.5 text-sky-400" />
                            {activeLead.email}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* SUBSCRIPTION-GATED SEND TO OPERDEAL BUTTON */}
                    <button
                      type="button"
                      onClick={() => handleSendToOperDeal(activeLead)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition ${
                        hasOperDealSubscription
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {hasOperDealSubscription ? (
                        <>
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Send to OperDeal</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Upgrade to Send to OperDeal</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* LPMAMA GRID */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800 text-xs">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-rose-400" /> Location
                      </span>
                      <div className="font-semibold text-white mt-1">{activeLead.location || 'Not provided'}</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <DollarSign className="w-3 h-3 text-emerald-400" /> Price / Budget
                      </span>
                      <div className="font-semibold text-white mt-1">{activeLead.price_range || 'Not provided'}</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-400" /> Timeline
                      </span>
                      <div className="font-semibold text-white mt-1">
                        {(activeLead.timeline || 'Unknown').replace(/_/g, ' ')}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-sky-400" /> Financing
                      </span>
                      <div className="font-semibold text-white mt-1">
                        {(activeLead.financing || 'Unknown').replace(/_/g, ' ')}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-purple-400" /> Agent Status
                      </span>
                      <div className="font-semibold text-white mt-1">
                        {activeLead.has_agent ? 'Already Represented' : 'Unrepresented'}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400">Motivation</span>
                      <div className="font-semibold text-white mt-1 truncate" title={activeLead.motivation || ''}>
                        {activeLead.motivation || 'Not provided'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* TWO-WAY SMS HISTORY */}
                <div className="bg-slate-900/85 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-sky-400" />
                      <span>Two-Way SMS Qualification History</span>
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      TCPA Opt-In:{' '}
                      <strong className={activeLead.tcpa_consent ? 'text-emerald-400' : 'text-rose-400'}>
                        {activeLead.tcpa_consent ? 'Active' : 'Opted Out'}
                      </strong>
                    </span>
                  </div>

                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-6">
                      No inbound/outbound SMS replies logged yet. When this lead texts your Twilio number back, the conversation appears here automatically.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {messages.map((msg) => {
                        const isInbound = msg.direction === 'INBOUND';
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${isInbound ? 'justify-start' : 'justify-end'}`}
                          >
                            <div
                              className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                                isInbound
                                  ? 'bg-slate-800 text-slate-100 rounded-bl-sm'
                                  : 'bg-rose-600 text-white rounded-br-sm'
                              }`}
                            >
                              <p>{msg.body}</p>
                              <span className="block text-[10px] opacity-70 mt-1">
                                {isInbound ? 'Lead' : 'OperReach AI'} •{' '}
                                {new Date(msg.created_at).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
                Select a lead on the left to inspect LPMAMA qualification details and SMS history.
              </div>
            )}
          </div>
        </div>
      </main>

      {/* TEST CAPTURE WIDGET MODAL */}
      {showCaptureModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCaptureModal(false);
          }}
        >
          <div className="w-full max-w-lg relative">
            <button
              type="button"
              onClick={() => {
                setShowCaptureModal(false);
                fetchLeads();
              }}
              className="absolute -top-3 -right-3 z-10 p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-white border border-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
            <LeadCaptureWidget source="operreach-dashboard-test" />
          </div>
        </div>
      )}
    </div>
  );
}