import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, MailCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/auth")({
  head: () => pageHead("Sign in — TeamFinder", "Sign in or create your TeamFinder account to find teammates."),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

function GoogleLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="size-[18px] shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/discover", replace: true });
    });
  }, [navigate]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          toast.error(
            error.message.toLowerCase().includes("confirm")
              ? "Please confirm your email first — check your inbox."
              : "Wrong email or password.",
          );
          return;
        }
        await navigate({ to: "/discover", replace: true });
      } else if (mode === "signup") {
        if (password.length < 8) {
          toast.error("Use a password with at least 8 characters.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth` },
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        if (data.session) await navigate({ to: "/discover", replace: true });
        else setNotice(`We sent a confirmation link to ${email}. Open it to finish creating your account.`);
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        setNotice(`If an account exists for ${email}, a password reset link is on its way.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const signInWithProvider = async (provider: "google" | "lovable") => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: `${window.location.origin}/auth`,
      });
      if ("error" in result && result.error) {
        toast.error(`${provider === "google" ? "Google" : "Lovable"} sign-in didn't work. Please try again.`);
        return;
      }
      if (!("redirected" in result && result.redirected)) {
        await navigate({ to: "/discover", replace: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password";

  return (
    <main className="min-h-dvh bg-arena">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
        <Link to="/" aria-label="TeamFinder home">
          <Logo />
        </Link>
        <h1 className="mt-8 text-3xl font-bold">{title}</h1>

        {notice ? (
          <div className="mt-6 rounded-2xl border border-primary/40 bg-primary/10 p-5">
            <MailCheck className="size-7 text-primary" />
            <p className="mt-3 text-sm">{notice}</p>
            <Button
              variant="outline"
              className="mt-4 h-11 w-full"
              onClick={() => {
                setNotice(null);
                setMode("signin");
              }}
            >
              Back to sign in
            </Button>
          </div>
        ) : (
          <>
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" required className="h-12" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {mode !== "forgot" && (
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    className="h-12"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}
              <Button type="submit" disabled={busy} className="h-12 w-full bg-neon text-base font-bold text-primary-foreground shadow-glow">
                {busy && <Loader2 className="animate-spin" />}
                {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
              </Button>
            </form>

            {mode !== "forgot" && (
              <>
                <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
                </div>
                <div className="space-y-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void signInWithProvider("google")}
                    className="h-12 w-full gap-[10px] border-[#8E918F] bg-[#131314] px-3 text-sm font-medium text-[#E3E3E3] hover:bg-[#1e1e20] hover:text-[#E3E3E3]"
                  >
                    <GoogleLogo />
                    Continue with Google
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void signInWithProvider("lovable")}
                    className="h-12 w-full gap-[10px] px-3 text-sm font-medium"
                  >
                    <LovableMark className="size-[18px]" />
                    Continue with Lovable
                  </Button>
                </div>
              </>
            )}

            <div className="mt-6 space-y-2 text-center text-sm text-muted-foreground">
              {mode === "signin" && (
                <>
                  <p>
                    New here?{" "}
                    <button type="button" className="font-semibold text-primary" onClick={() => setMode("signup")}>
                      Create an account
                    </button>
                  </p>
                  <p>
                    <button type="button" className="font-semibold text-primary" onClick={() => setMode("forgot")}>
                      Forgot password?
                    </button>
                  </p>
                </>
              )}
              {mode !== "signin" && (
                <p>
                  Already have an account?{" "}
                  <button type="button" className="font-semibold text-primary" onClick={() => setMode("signin")}>
                    Sign in
                  </button>
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}