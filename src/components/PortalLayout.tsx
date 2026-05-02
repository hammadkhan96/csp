import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { User, Settings, LogOut, PlusCircle, ClipboardList, ChevronDown } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import AssistantLauncher from "@/components/assistant/AssistantLauncher";
import IdenfoLogo from "@/components/IdenfoLogo";
import { APP_PORTAL_NAME } from "@/lib/branding";

export default function PortalLayout() {
  const { profile, profileWarning, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const initials = profile?.name
    ? profile.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()
    : "U";
  const showAssistant = !location.pathname.startsWith("/admin");

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-50 bg-white border-b border-border/70 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-14 flex items-center justify-between">
          {/* Left: Logo + Portal Name */}
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-3 group"
          >
            <IdenfoLogo variant="purple" className="h-12 w-auto" />
            <div className="hidden sm:block h-4 w-px bg-border" />
            <span className="hidden sm:block text-sm font-medium text-muted-foreground group-hover:text-foreground transition-colors">
              {APP_PORTAL_NAME}
            </span>
          </button>

          {/* Right: Profile dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-muted/60 transition-colors group">
                <Avatar className="h-7 w-7">
                  <AvatarFallback className="text-xs font-bold bg-brand-purple/10 text-brand-purple">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden sm:flex flex-col items-start">
                  <span className="text-xs font-semibold text-foreground leading-tight">{profile?.name || "User"}</span>
                  <span className="text-[10px] text-muted-foreground capitalize leading-tight">{profile?.role?.replace("_", " ") || ""}</span>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <div className="px-3 py-2 border-b border-border mb-1">
                <p className="text-xs font-semibold text-foreground">{profile?.name || "User"}</p>
                <p className="text-[11px] text-muted-foreground truncate">{profile?.email || ""}</p>
              </div>
              <DropdownMenuItem onClick={() => navigate("/requests/new")}>
                <PlusCircle className="h-4 w-4 mr-2 text-brand-purple" /> Create Request
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/requests")}>
                <ClipboardList className="h-4 w-4 mr-2 text-muted-foreground" /> My Requests
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/profile")}>
                <User className="h-4 w-4 mr-2 text-muted-foreground" /> Profile
              </DropdownMenuItem>
              {profile?.role === "admin" && (
                <DropdownMenuItem onClick={() => navigate("/admin")}>
                  <Settings className="h-4 w-4 mr-2 text-muted-foreground" /> Admin Settings
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleSignOut}
                className="text-destructive focus:text-destructive focus:bg-destructive/10"
              >
                <LogOut className="h-4 w-4 mr-2" /> Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-8">
          {profileWarning && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
              {profileWarning}
            </div>
          )}
          <Outlet />
        </div>
      </main>
      {showAssistant ? <AssistantLauncher /> : null}
    </div>
  );
}
