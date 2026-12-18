"use client";

import { Suspense, useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { createClient } from "../../lib/supabase/client";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const initialMode =
    searchParams.get("mode") === "signup" ? "signup" : "login";
  const inviteEmail = searchParams.get("invite") || "";
  const nextTarget = searchParams.get("next") || "/dashboard";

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

  const triggerWorkspaceTransition = (destination = nextTarget) => {
    if (hasStartedTransition.current) return;
    hasStartedTransition.current = true;

    const safeDestination =
      destination && destination.startsWith("/") && !destination.startsWith("//")
        ? destination
        : "/dashboard";

    setIsTransitioning(true);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/login?welcome=1&next=${encodeURIComponent(safeDestination)}`
      );
    }

    setTimeout(() => setTransitionStep(1), 450);
    setTimeout(() => setTransitionStep(2), 950);
    setTimeout(() => {
      router.replace(safeDestination);
      router.refresh();
    }, 1500);
  };

  useEffect(() => {
    if (searchParams.get("welcome") === "1") {
      triggerWorkspaceTransition(searchParams.get("next") || "/dashboard");
      return;
    }

    const authErr = searchParams.get("error");
    if (authErr === "auth_callback_failed") {
      setErrorMsg("Sign-in session could not be verified. Please try again.");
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
        triggerWorkspaceTransition();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              nextTarget
            )}`,
          },
        });
        if (error) {
          setErrorMsg(error.message);
          setLoading(false);
          return;
        }
        if (data.session) {
          triggerWorkspaceTransition();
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
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          nextTarget
        )}`,
      },
    });
    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
    }
  };

  // Full-Screen OperReach Workspace Transition Screen
  if (isTransitioning) {
    const steps = [
      "Authenticating OperReach workspace session...",
      "Syncing live Kanban pipeline & AI Voice Receptionist...",
      "Opening your OperReach Home Dashboard...",
    ];

    return (
      <div className="min-h-screen bg-[#0E1012] text-white flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm bg-[#16191D] border border-gray-800 rounded-2xl p-8 text-center shadow-2xl space-y-6">
          <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-emerald-500/30 animate-ping" />
            <div className="w-14 h-14 rounded-full bg-emerald-500 text-[#08120C] font-extrabold text-2xl flex items-center justify-center shadow-lg shadow-emerald-500/25">
              O
            </div>
          </div>

          <div>
            <h1 className="text-lg font-bold text-white">
              Welcome to OperReach
            </h1>
            <p className="text-xs text-gray-400 mt-1">
              Preparing your real estate command center
            </p>
          </div>

          <div className="space-y-2.5 text-left bg-[#111315] border border-gray-800/80 rounded-xl p-4">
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
                      size={14}
                      className="text-emerald-400 shrink-0"
                    />
                  ) : (
                    <Loader2
                      size={14}
                      className={`text-emerald-400 shrink-0 ${
                        active ? "animate-spin" : ""
                      }`}
                    />
                  )}
                  <span className={done ? "text-gray-300" : "text-white"}>
                    {label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
            <div
              style={{
                width:
                  transitionStep === 0
                    ? "35%"
                    : transitionStep === 1
                    ? "72%"
                    : "100%",
              }}
              className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0E1012] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#181B1F] border border-gray-800 rounded-2xl p-7 shadow-2xl">
        {/* OperReach Brand Header */}
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-full bg-white text-[#0E1012] font-extrabold text-base flex items-center justify-center">
            O
          </div>
          <span className="text-xl font-bold tracking-tight">OperReach</span>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 bg-[#111315] border border-gray-800 p-1 rounded-xl mb-6">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg("");
              setInfoMsg("");
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === "login"
                ? "bg-emerald-500 text-[#08120C]"
                : "text-gray-400 hover:text-white"
            }`}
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
            className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === "signup"
                ? "bg-emerald-500 text-[#08120C]"
                : "text-gray-400 hover:text-white"
            }`}
          >
            14-Day Free Trial
          </button>
        </div>

        <div className="text-center mb-5">
          <h1 className="text-base font-semibold">
            {mode === "login"
              ? "Sign in to your OperReach workspace"
              : "Start your 14-day free trial"}
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            {mode === "login"
              ? "Access your live pipeline, AI voice receptionist & social studio."
              : "Full workspace access for 14 days. Cancel anytime."}
          </p>
        </div>

        {/* Google OAuth */}
        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleAuth}
          className="w-full bg-white hover:bg-gray-100 text-gray-900 font-semibold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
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
          <div className="h-px bg-gray-800 flex-1" />
          <span className="text-[10px] uppercase tracking-wider text-gray-500">
            Or continue with email
          </span>
          <div className="h-px bg-gray-800 flex-1" />
        </div>

        {errorMsg && (
          <div className="mb-4 bg-red-500/10 border border-red-500/30 text-red-400 text-xs px-3.5 py-2.5 rounded-xl">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs px-3.5 py-2.5 rounded-xl">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleEmailAuth} className="space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1.5">
              Work Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="agent@brokerage.com"
              className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#08120C] font-bold text-xs py-3 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            <span>
              {mode === "login"
                ? "Sign In to OperReach"
                : "Start 14-Day Free Trial"}
            </span>
          </button>
        </form>

        {/* Working Back to Home Link + Legal Footer */}
        <div className="mt-6 pt-4 border-t border-gray-800/80 flex flex-col items-center gap-3">
          <Link
            href="/?home=1"
            className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={13} />
            <span>Back to Home</span>
          </Link>

          <div className="flex items-center gap-4 text-[11px] text-gray-500">
            <Link href="/terms" className="hover:text-gray-300">
              Terms
            </Link>
            <span>•</span>
            <Link href="/privacy" className="hover:text-gray-300">
              Privacy
            </Link>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck size={11} className="text-emerald-500" />
              OperReach Security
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
        <div className="min-h-screen bg-[#0E1012] flex items-center justify-center text-gray-400 text-xs">
          Loading OperReach...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}