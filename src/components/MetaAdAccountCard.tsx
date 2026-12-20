"use client";

import { useState, useEffect, useCallback } from "react";
import { Link2, RefreshCw, CheckCircle2 } from "lucide-react";

interface MetaAdAccountOption {
  id: string;
  actId: string;
  name: string;
  status: number;
  currency: string;
}

interface MetaPageOption {
  id: string;
  name: string;
  instagram: { id: string; username: string } | null;
}

interface MetaInstagramOption {
  id: string;
  username: string;
  pageId: string;
}

export interface MetaSelectionState {
  connected: boolean;
  userName: string;
  adAccountId: string;
  pageId: string;
  pageName: string;
  instagramId: string;
  instagramUsername: string;
}

export default function MetaAdAccountCard({
  returnTo = "/ads",
  themeMode = "dark",
  initialTenant,
  onSelectionChange,
}: {
  returnTo?: "/ads" | "/settings";
  themeMode?: string;
  initialTenant?: any;
  onSelectionChange?: (state: MetaSelectionState) => void;
}) {
  const isLight = themeMode === "light";
  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-white";

  const [connected, setConnected] = useState<boolean>(
    Boolean(initialTenant?.meta_access_token)
  );
  const [userName, setUserName] = useState<string>(
    initialTenant?.meta_user_name || ""
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const [adAccounts, setAdAccounts] = useState<MetaAdAccountOption[]>([]);
  const [pages, setPages] = useState<MetaPageOption[]>([]);
  const [instagramAccounts, setInstagramAccounts] = useState<
    MetaInstagramOption[]
  >([]);

  const [adAccountId, setAdAccountId] = useState<string>(
    initialTenant?.meta_ad_account_id || ""
  );
  const [pageId, setPageId] = useState<string>(
    initialTenant?.meta_page_id || ""
  );
  const [pageName, setPageName] = useState<string>(
    initialTenant?.meta_page_name || ""
  );
  const [instagramId, setInstagramId] = useState<string>(
    initialTenant?.meta_instagram_id || ""
  );
  const [instagramUsername, setInstagramUsername] = useState<string>(
    initialTenant?.meta_instagram_username || ""
  );

  const emitChange = useCallback(
    (next: MetaSelectionState) => {
      onSelectionChange?.(next);
    },
    [onSelectionChange]
  );

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/social/meta/accounts");
      const data = await res.json();
      if (!res.ok) {
        if (data.error) setErrMsg(data.error);
        return;
      }
      if (data.tokenExpired) {
        setConnected(false);
        setErrMsg(data.error || "Facebook session expired. Please reconnect.");
        return;
      }

      const isConn = Boolean(data.connected);
      setConnected(isConn);
      if (isConn) {
        const nextUser = data.userName || "Connected Facebook Account";
        const nextAct =
          data.selected?.adAccountId || data.adAccounts?.[0]?.id || "";
        const nextPageId =
          data.selected?.pageId || data.pages?.[0]?.id || "";
        const nextPageName =
          data.selected?.pageName || data.pages?.[0]?.name || "";
        const nextIgId =
          data.selected?.instagramId ||
          data.pages?.[0]?.instagram?.id ||
          "";
        const nextIgUser =
          data.selected?.instagramUsername ||
          data.pages?.[0]?.instagram?.username ||
          "";

        setUserName(nextUser);
        setAdAccounts(data.adAccounts || []);
        setPages(data.pages || []);
        setInstagramAccounts(data.instagramAccounts || []);
        setAdAccountId(nextAct);
        setPageId(nextPageId);
        setPageName(nextPageName);
        setInstagramId(nextIgId);
        setInstagramUsername(nextIgUser);

        emitChange({
          connected: true,
          userName: nextUser,
          adAccountId: nextAct,
          pageId: nextPageId,
          pageName: nextPageName,
          instagramId: nextIgId,
          instagramUsername: nextIgUser,
        });
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [emitChange]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("meta") === "connected") {
        setNotice(
          "Facebook connected! Confirm your Ad Account, Facebook Page, and Instagram profile below."
        );
      }
      const metaErr = params.get("meta_error");
      if (metaErr) {
        setErrMsg(metaErr);
      }
    }
    loadAccounts();
  }, [loadAccounts]);

  const handlePageSelect = (newPageId: string) => {
    setPageId(newPageId);
    const found = pages.find((p) => p.id === newPageId);
    const nextPName = found?.name || "";
    const nextIgId = found?.instagram?.id || "";
    const nextIgUser = found?.instagram?.username || "";
    setPageName(nextPName);
    setInstagramId(nextIgId);
    setInstagramUsername(nextIgUser);

    emitChange({
      connected,
      userName,
      adAccountId,
      pageId: newPageId,
      pageName: nextPName,
      instagramId: nextIgId,
      instagramUsername: nextIgUser,
    });
  };

  const handleSaveDefaults = async () => {
    setSaving(true);
    setErrMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/social/meta/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adAccountId,
          pageId,
          pageName,
          instagramId,
          instagramUsername,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save defaults.");
      setNotice("Saved Facebook Ad Account, Default Page & Instagram!");
      emitChange({
        connected,
        userName,
        adAccountId,
        pageId,
        pageName,
        instagramId,
        instagramUsername,
      });
    } catch (e: any) {
      setErrMsg(e.message || "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect your Facebook Ad Account from OperReach?")) return;
    setDisconnecting(true);
    setErrMsg("");
    setNotice("");
    try {
      const res = await fetch("/api/social/meta/accounts", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Disconnect failed.");
      setConnected(false);
      setUserName("");
      setAdAccounts([]);
      setPages([]);
      setInstagramAccounts([]);
      setAdAccountId("");
      setPageId("");
      setPageName("");
      setInstagramId("");
      setInstagramUsername("");
      setNotice("Facebook Ad Account disconnected.");
      emitChange({
        connected: false,
        userName: "",
        adAccountId: "",
        pageId: "",
        pageName: "",
        instagramId: "",
        instagramUsername: "",
      });
    } catch (e: any) {
      setErrMsg(e.message || "Disconnect failed.");
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className={`border rounded-xl p-5 space-y-4 ${cardSurface}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-500/20 pb-3.5">
        <div>
          <div className="text-xs text-gray-400 uppercase tracking-wider font-semibold">
            Facebook Ad Account &amp; Default Pages
          </div>
          <p className="text-xs text-gray-400 mt-0.5">
            Connect once from Settings or Ad Studio — every ad automatically uses Meta&apos;s{" "}
            <strong className={isLight ? "text-slate-700" : "text-gray-200"}>
              Housing Special Ad Category
            </strong>{" "}
            &amp; 15-mile Fair Housing compliance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {connected ? (
            <>
              <span className="px-3.5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold inline-flex items-center gap-2">
                <Link2 size={14} />
                <span>Connected as {userName || "Facebook Account"}</span>
              </span>
              <button
                type="button"
                onClick={loadAccounts}
                disabled={loading}
                title="Refresh Ad Accounts & Pages from Facebook"
                className={`p-2 rounded-lg border cursor-pointer disabled:opacity-50 ${inputSurface}`}
              >
                <RefreshCw
                  size={14}
                  className={loading ? "animate-spin" : ""}
                />
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="text-xs text-gray-400 hover:text-rose-400 underline cursor-pointer disabled:opacity-50"
              >
                {disconnecting ? "Disconnecting..." : "Disconnect"}
              </button>
            </>
          ) : (
            <a
              href={`/api/social/meta/connect?returnTo=${encodeURIComponent(
                returnTo
              )}`}
              className="px-4 py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold inline-flex items-center gap-2 transition"
            >
              <Link2 size={14} />
              <span>Connect Facebook Ad Account</span>
            </a>
          )}
        </div>
      </div>

      {errMsg && (
        <div className="bg-red-500/15 border border-red-500/40 text-red-400 text-xs px-3.5 py-2.5 rounded-lg">
          {errMsg}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs px-3.5 py-2.5 rounded-lg flex items-center gap-2">
          <CheckCircle2 size={14} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {connected && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs">
          <div>
            <label className="block text-gray-400 mb-1">
              Select Ad Account
            </label>
            <select
              value={adAccountId}
              onChange={(e) => {
                setAdAccountId(e.target.value);
                emitChange({
                  connected,
                  userName,
                  adAccountId: e.target.value,
                  pageId,
                  pageName,
                  instagramId,
                  instagramUsername,
                });
              }}
              className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
            >
              {adAccounts.length === 0 && (
                <option value={adAccountId}>
                  {adAccountId || "No Ad Accounts found"}
                </option>
              )}
              {adAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">
              Default Facebook Page
            </label>
            <select
              value={pageId}
              onChange={(e) => handlePageSelect(e.target.value)}
              className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
            >
              {pages.length === 0 && (
                <option value={pageId}>
                  {pageName || "Select Facebook Page"}
                </option>
              )}
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">
              Default Instagram
            </label>
            <select
              value={instagramId}
              onChange={(e) => {
                const nextIg = e.target.value;
                const matched = instagramAccounts.find(
                  (ig) => ig.id === nextIg
                );
                setInstagramId(nextIg);
                setInstagramUsername(matched?.username || "");
                emitChange({
                  connected,
                  userName,
                  adAccountId,
                  pageId,
                  pageName,
                  instagramId: nextIg,
                  instagramUsername: matched?.username || "",
                });
              }}
              className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
            >
              <option value="">
                {instagramUsername
                  ? `@${instagramUsername}`
                  : "Please select / Automatic"}
              </option>
              {instagramAccounts.map((ig) => (
                <option key={ig.id} value={ig.id}>
                  @{ig.username}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={handleSaveDefaults}
              disabled={saving}
              className="w-full py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer transition"
            >
              {saving ? "Saving..." : "Save Global Defaults"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}