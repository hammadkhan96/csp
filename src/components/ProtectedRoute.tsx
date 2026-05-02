import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { StartupErrorScreen } from "@/components/StartupErrorScreen";

export function ProtectedRoute() {
  const { session, user, configError, initError, loading, retryInit } = useAuth();

  if (configError) {
    return <ConfigErrorScreen />;
  }

  if (initError) {
    return <StartupErrorScreen message={initError} onRetry={retryInit} />;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-accent-blue border-t-transparent animate-spin" />
          <p className="text-sm text-muted-foreground">Loading portal...</p>
        </div>
      </div>
    );
  }

  if (!session || !user) {
    console.log("[AUTH] protected route redirect", { hasSession: Boolean(session), hasUser: Boolean(user) });
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
