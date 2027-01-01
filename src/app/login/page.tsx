"use client";

import { Suspense, useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";
import { createClient } from "../../lib/supabase/client";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const initialMode =
    searchParams.get("mode") === "signup" ? "signup" : "login";
  const inviteEmail = searchParams.get("invite") || "";

  // Always default post-login destination to /dashboard (never "/")
  const rawNext = searchParams.get("next");
  const nextTarget =
    rawNext && rawNext.startsWith("/") && rawNext !== "/" && !rawNext.startsWith("//")
      ? rawNext
      : "/dashboard";

  const [mode, setMode] = useState<"login" | "signup">(
    inviteEmail ? "signup" : initialMode
  );
  const [email, setEmail] = useState(inviteEmail);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  // Branded Post-Login Transition Screen State
  const [isTransitioning, setIsTransitioning] = useState(
    searchParams.get("welcome") === "1"
  );
  const [transitionStep, setTransitionStep] = useState(0);
  const hasStartedTransition = useRef(false);

  const triggerWorkspaceTransition = (destination = "/dashboard") => {
    if (hasStartedTransition.current) return;
    hasStartedTransition.current = true;

    const target =
      destination &&
      destination.startsWith("/") &&
      destination !== "/" &&
      !destination.startsWith("//")
        ? destination
        : "/dashboard";

    setIsTransitioning(true);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/login?welcome=1&next=${encodeURIComponent(target)}`
      );
    }

    setTimeout(() => setTransitionStep(1), 500);
    setTimeout(() => setTransitionStep(2), 1050);
    setTimeout(() => {
      window.location.replace(target);
    }, 1650);
  };

  useEffect(() => {
    if (searchParams.get("welcome") === "1") {
      triggerWorkspaceTransition(nextTarget);
      return;
    }

    const authErr = searchParams.get("error");
    if (authErr === "auth_callback_failed") {
      setErrorMsg("Sign-in session could not be verified. Please try again.");
    } else if (authErr === "invite_only") {
      setErrorMsg("OperReach is currently in private invite-only beta. Only invited accounts can sign in.");
    }

    const modeParam = searchParams.get("mode");
    if (modeParam === "signup" || modeParam === "login") {
      setMode(modeParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);

    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          setLoading(false);
          return;
        }
        triggerWorkspaceTransition("/dashboard");
      } else {
        const invRes = await fetch("/api/auth/check-invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim() }),
        });
        const invData = await invRes.json().catch(() => ({ allowed: false }));
        if (!invData.allowed) {
          setErrorMsg(
            invData.reason ||
              "OperReach is currently invite-only. Ask the admin to add your email before signing up."
          );
          setLoading(false);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
          },
        });
        if (error) {
          setErrorMsg(error.message);
          setLoading(false);
          return;
        }
        if (data.session) {
          triggerWorkspaceTransition("/dashboard");
        } else {
          setInfoMsg(
            "Check your inbox to confirm your email and activate your 14-day OperReach trial!"
          );
          setLoading(false);
        }
      }
    } catch {
      setErrorMsg("Unable to connect right now. Please try again.");
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg("");
    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  // Full-Screen OperReach Workspace Transition Screen -> /dashboard
  if (isTransitioning) {
    const steps = [
      "Authenticating your OperReach session...",
      "Syncing live Leads Kanban, AI Voice Receptionist & Social Studio...",
      "Launching your OperReach Dashboard...",
    ];

    return (
      <div
        data-theme="dark"
        style={{ backgroundColor: "#050914", color: "#FFFFFF" }}
        className="min-h-screen flex flex-col items-center justify-center p-6"
      >
        <div
          style={{
            backgroundColor: "#0C1326",
            borderColor: "rgba(255,255,255,0.1)",
          }}
          className="w-full max-w-md border rounded-2xl p-8 text-center shadow-2xl space-y-6"
        >
          <div className="relative mx-auto w-fit">
            <OperReachLogo size="hero" forceWhiteText />
          </div>

          <div>
            <h1 style={{ color: "#FFFFFF" }} className="text-xl font-bold">
              Welcome to OperReach
            </h1>
            <p style={{ color: "#94A3B8" }} className="text-xs mt-1">
              Loading your leads, pipeline &amp; AI command center...
            </p>
          </div>

          <div
            style={{
              backgroundColor: "#070C18",
              borderColor: "rgba(255,255,255,0.08)",
            }}
            className="space-y-3 text-left border rounded-xl p-4"
          >
            {steps.map((label, idx) => {
              const done = transitionStep > idx;
              const active = transitionStep === idx;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-2.5 text-xs transition-opacity ${
                    done || active ? "opacity-100" : "opacity-40"
                  }`}
                >
                  {done ? (
                    <CheckCircle2
                      size={15}
                      style={{ color: "#22C55E" }}
                      className="shrink-0"
                    />
                  ) : (
                    <Loader2
                      size={15}
                      style={{ color: "#F43F5E" }}
                      className={`shrink-0 ${active ? "animate-spin" : ""}`}
                    />
                  )}
                  <span style={{ color: done ? "#CBD5E1" : "#FFFFFF" }}>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>

          <div
            style={{ backgroundColor: "#1E293B" }}
            className="w-full h-1.5 rounded-full overflow-hidden"
          >
            <div
              style={{
                width:
                  transitionStep === 0
                    ? "35%"
                    : transitionStep === 1
                    ? "72%"
                    : "100%",
                background:
                  "linear-gradient(90deg, #F43F5E 0%, #FB923C 100%)",
              }}
              className="h-full transition-all duration-500 rounded-full"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-theme="dark"
      style={{
        backgroundColor: "#050914",
        backgroundImage:
          "radial-gradient(circle at 50% 15%, rgba(244, 63, 94, 0.12), transparent 55%)",
        color: "#FFFFFF",
      }}
      className="min-h-screen flex items-center justify-center p-4"
    >
      <div
        style={{
          backgroundColor: "#0C1326",
          borderColor: "rgba(255,255,255,0.1)",
        }}
        className="w-full max-w-md border rounded-2xl p-7 shadow-2xl"
      >
        {/* OperReach Brand Header Matching OperDeal */}
        <div className="flex items-center justify-center mb-6">
          <OperReachLogo size="lg" showSubtext forceWhiteText />
        </div>

        {/* Mode Switcher */}
        <div
          style={{
            backgroundColor: "#070B16",
            borderColor: "rgba(255,255,255,0.08)",
          }}
          className="grid grid-cols-2 gap-1 border p-1 rounded-xl mb-6"
        >
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg("");
              setInfoMsg("");
            }}
            style={
              mode === "login"
                ? {
                    background:
                      "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
                    color: "#FFFFFF",
                  }
                : { color: "#94A3B8" }
            }
            className="py-2 rounded-lg text-xs font-bold transition-opacity cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setErrorMsg("");
              setInfoMsg("");
            }}
            style={
              mode === "signup"
                ? {
                    background:
                      "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
                    color: "#FFFFFF",
                  }
                : { color: "#94A3B8" }
            }
            className="py-2 rounded-lg text-xs font-bold transition-opacity cursor-pointer"
          >
            14-Day Free Trial
          </button>
        </div>

        <div className="text-center mb-5">
          <h1 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
            {mode === "login"
              ? "Sign in to your OperReach workspace"
              : "Start your 14-day free trial"}
          </h1>
          <p style={{ color: "#94A3B8" }} className="text-xs mt-1">
            {mode === "login"
              ? "Access your live leads pipeline, AI voice receptionist & social studio."
              : "Full workspace access for 14 days. Cancel anytime."}
          </p>
        </div>

        {/* Google OAuth */}
        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleAuth}
          style={{ backgroundColor: "#FFFFFF", color: "#0F172A" }}
          className="w-full hover:opacity-95 font-semibold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2.5 transition-opacity cursor-pointer disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 my-5">
          <div
            style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
            className="h-px flex-1"
          />
          <span
            style={{ color: "#64748B" }}
            className="text-[10px] uppercase tracking-wider"
          >
            Or continue with email
          </span>
          <div
            style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
            className="h-px flex-1"
          />
        </div>

        {errorMsg && (
          <div className="mb-4 bg-red-500/15 border border-red-500/35 text-red-300 text-xs px-3.5 py-2.5 rounded-xl">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs px-3.5 py-2.5 rounded-xl">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleEmailAuth} className="space-y-4">
          <div>
            <label
              style={{ color: "#CBD5E1" }}
              className="block text-xs mb-1.5"
            >
              Work Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="agent@brokerage.com"
              style={{
                backgroundColor: "#070B16",
                color: "#FFFFFF",
                borderColor: "rgba(255,255,255,0.14)",
              }}
              className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2.5 text-sm outline-none placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              style={{ color: "#CBD5E1" }}
              className="block text-xs mb-1.5"
            >
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{
                backgroundColor: "#070B16",
                color: "#FFFFFF",
                borderColor: "rgba(255,255,255,0.14)",
              }}
              className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2.5 text-sm outline-none placeholder:text-slate-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              background: "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
              color: "#FFFFFF",
            }}
            className="w-full hover:opacity-95 disabled:opacity-50 font-bold text-xs py-3 rounded-xl transition-opacity cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            <span>
              {mode === "login"
                ? "Sign In to OperReach"
                : "Start 14-Day Free Trial"}
            </span>
          </button>
        </form>

        {/* Back to Public Marketing Overview + Legal Links */}
        <div
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
          className="mt-6 pt-4 border-t flex flex-col items-center gap-3"
        >
          <Link
            href="/?home=1"
            style={{ color: "#94A3B8" }}
            className="inline-flex items-center gap-1.5 text-xs hover:opacity-100 transition-opacity"
          >
            <ArrowLeft size={13} />
            <span>Back to Overview</span>
          </Link>

          <div
            style={{ color: "#64748B" }}
            className="flex items-center gap-4 text-[11px]"
          >
            <Link href="/terms" className="hover:text-slate-300">
              Terms
            </Link>
            <span>•</span>
            <Link href="/privacy" className="hover:text-slate-300">
              Privacy
            </Link>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck size={11} style={{ color: "#F43F5E" }} />
              Guerrido Labs Security
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          style={{ backgroundColor: "#050914", color: "#94A3B8" }}
          className="min-h-screen flex items-center justify-center text-xs"
        >
          Loading OperReach...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}