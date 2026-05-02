import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AuthProfile, AuthSession, AuthUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { postJson } from "@/lib/api";
import { Eye, EyeOff, Loader2, ArrowLeft, CheckCircle2 } from "lucide-react";
import IdenfoLogo from "@/components/IdenfoLogo";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { StartupErrorScreen } from "@/components/StartupErrorScreen";
import { APP_PORTAL_NAME, TEAM_NAME } from "@/lib/branding";

type AuthMode = "login" | "signup" | "forgot" | "reset";

interface AuthPageProps {
  initialMode?: "login" | "signup";
}

const getSafeBrowserOrigin = () => {
  if (typeof window === "undefined") return undefined;

  try {
    const url = new URL(window.location.origin);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

export default function AuthPage({ initialMode = "login" }: AuthPageProps) {
  const { configError, initError, retryInit, session, applyAuthState } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const browserOrigin = getSafeBrowserOrigin();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [signupSent, setSignupSent] = useState(false);
  const [signupEmail, setSignupEmail] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const verifyToken = searchParams.get("verify_token");
  const resetToken = searchParams.get("reset_token");

  useEffect(() => {
    setMode(resetToken ? "reset" : initialMode);
  }, [initialMode, resetToken]);

  useEffect(() => {
    if (!verifyToken) return;

    let active = true;
    const verifyEmail = async () => {
      try {
        const result = await postJson<{ success: boolean; message: string }>("/auth/verify-email", {
          token: verifyToken,
        });
        if (!active) return;
        toast({ title: "Email verified", description: result.message });
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : "Unable to verify email.";
        toast({ variant: "destructive", title: "Verification failed", description: message });
      } finally {
        if (!active) return;
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("verify_token");
        setSearchParams(nextParams, { replace: true });
      }
    };

    void verifyEmail();
    return () => {
      active = false;
    };
  }, [searchParams, setSearchParams, toast, verifyToken]);

  if (configError) return <ConfigErrorScreen />;
  if (initError) return <StartupErrorScreen message={initError} onRetry={retryInit} />;
  if (session) return <Navigate to="/" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "login") {
        const result = await postJson<{ session: AuthSession; user: AuthUser; profile: AuthProfile }>("/auth/login", {
          email: form.email,
          password: form.password,
        });
        applyAuthState(result.session, result.profile);
        navigate("/", { replace: true });
      } else if (mode === "signup") {
        await postJson("/auth/signup", {
          name: form.name,
          email: form.email,
          password: form.password,
          redirectTo: browserOrigin,
        });
        setSignupEmail(form.email);
        setSignupSent(true);
      } else if (mode === "forgot") {
        await postJson("/auth/forgot-password", {
          email: form.email,
          redirectTo: browserOrigin ? `${browserOrigin}/login` : undefined,
        });
        setResetSent(true);
      } else if (mode === "reset") {
        await postJson("/auth/reset-password", {
          token: resetToken,
          password: form.password,
        });
        toast({ title: "Password updated", description: "You can now sign in with your new password." });
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("reset_token");
        setSearchParams(nextParams, { replace: true });
        switchMode("login");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      console.error("[AUTH] auth flow failure", err);
      toast({ variant: "destructive", title: "Error", description: message });
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setResetSent(false);
    setSignupSent(false);
    setSignupEmail("");
    setForm({ name: "", email: "", password: "" });
    setMode(next);
  };

  return (
    <div className="min-h-screen flex">
      <div
        className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12"
        style={{ background: "var(--gradient-hero)" }}
      >
        <div className="flex items-center gap-3">
          <IdenfoLogo variant="white" className="h-8 w-auto" />
        </div>
        <div>
          <h1 className="text-4xl font-bold text-white leading-tight mb-4">
            {APP_PORTAL_NAME}
          </h1>
          <p className="text-blue-200 text-lg leading-relaxed max-w-md">
            Submit and track your service requests with the {TEAM_NAME}.
          </p>
          <div className="mt-8 flex flex-col gap-3">
            {[
              "Submit requests",
              "Track request status",
              "Collaborate with support",
            ].map((feature) => (
              <div key={feature} className="flex items-center gap-3 text-blue-100 text-sm">
                <div className="h-1.5 w-1.5 rounded-full bg-blue-300 shrink-0" />
                {feature}
              </div>
            ))}
          </div>
        </div>
        <p className="text-blue-300/60 text-xs">© 2025 GITPAC. All rights reserved.</p>
      </div>

      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <IdenfoLogo variant="purple" className="h-7 w-auto" />
          </div>

          {mode === "forgot" ? (
            <>
              <button
                onClick={() => switchMode("login")}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Sign In
              </button>

              {resetSent ? (
                <div className="text-center py-6">
                  <div className="flex justify-center mb-4">
                    <CheckCircle2 className="h-12 w-12 text-primary" />
                  </div>
                  <h2 className="text-xl font-bold text-foreground mb-2">Check your email</h2>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    If an account exists for <span className="font-medium text-foreground">{form.email}</span>,
                    we've sent a password reset link.
                  </p>
                  <Button variant="outline" className="mt-6 w-full" onClick={() => switchMode("login")}>
                    Back to Sign In
                  </Button>
                </div>
              ) : (
                <>
                  <div className="mb-8">
                    <h2 className="text-2xl font-bold text-foreground mb-1">Reset password</h2>
                    <p className="text-muted-foreground text-sm">
                      Enter your email and we'll send you a reset link.
                    </p>
                  </div>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email Address</Label>
                      <Input
                        id="email"
                        type="email"
                        placeholder="you@company.com"
                        value={form.email}
                        onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                        required
                      />
                    </div>
                    <Button type="submit" disabled={loading} className="w-full font-semibold" style={{ background: "var(--gradient-blue)" }}>
                      {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      Send Reset Link
                    </Button>
                  </form>
                </>
              )}
            </>
          ) : mode === "reset" ? (
            <>
              <div className="mb-8">
                <h2 className="text-2xl font-bold text-foreground mb-1">Choose a new password</h2>
                <p className="text-muted-foreground text-sm">
                  Enter your new password to complete the reset.
                </p>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="password">New Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPass ? "text" : "password"}
                      placeholder="••••••••"
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      required
                      minLength={6}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((value) => !value)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" disabled={loading} className="w-full font-semibold" style={{ background: "var(--gradient-blue)" }}>
                  {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Update Password
                </Button>
              </form>
            </>
          ) : signupSent && mode === "signup" ? (
            <>
              <button
                onClick={() => switchMode("login")}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Sign In
              </button>

              <div className="text-center py-6">
                <div className="flex justify-center mb-4">
                  <CheckCircle2 className="h-12 w-12 text-primary" />
                </div>
                <h2 className="text-xl font-bold text-foreground mb-2">Check your email</h2>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  We&apos;ve sent a verification email to{" "}
                  <span className="font-medium text-foreground">{signupEmail || form.email}</span>.
                  {" "}Please verify your account to continue.
                </p>
                <Button variant="outline" className="mt-6 w-full" onClick={() => switchMode("login")}>
                  Back to Sign In
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-8">
                <h2 className="text-2xl font-bold text-foreground mb-1">
                  {mode === "login" ? "Welcome back" : "Create an account"}
                </h2>
                <p className="text-muted-foreground text-sm">
                  {mode === "login" ? "Sign in to access your portal" : "Get started with your client support portal"}
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                      id="name"
                      placeholder="John Smith"
                      value={form.name}
                      onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@company.com"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-xs text-brand-purple hover:underline font-medium"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPass ? "text" : "password"}
                      placeholder="••••••••"
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      required
                      minLength={6}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((value) => !value)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" disabled={loading} className="w-full font-semibold" style={{ background: "var(--gradient-blue)" }}>
                  {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {mode === "login" ? "Sign In" : "Create Account"}
                </Button>
              </form>

              <div className="mt-6 text-center">
                <button
                  onClick={() => switchMode(mode === "login" ? "signup" : "login")}
                  className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  {mode === "login" ? "Don't have an account? " : "Already have an account? "}
                  <span className="text-brand-purple font-medium">
                    {mode === "login" ? "Sign up" : "Sign in"}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
