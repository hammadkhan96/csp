import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useRequests } from "@/hooks/useRequests";
import { TEAM_NAME } from "@/lib/branding";
import { normalizePortalStatus } from "@/lib/request-status";
import {
  Wrench, Bug, Lightbulb, MessageSquare, ArrowRight, AlertCircle, Loader2, CheckCircle2, OctagonAlert,
} from "lucide-react";

const CATEGORIES = [
  {
    type: "Support",
    queryType: "Support",
    label: "Service Support",
    description: "Get help with technical issues, configuration, or integration questions.",
    icon: Wrench,
    color: "text-blue-600",
    bg: "bg-blue-50",
    border: "border-blue-100",
    accent: "#2563EB",
  },
  {
    type: "Bug",
    queryType: "Bug",
    label: "Report an Issue",
    description: "Found something that isn't working as expected? Let us know.",
    icon: Bug,
    color: "text-red-600",
    bg: "bg-red-50",
    border: "border-red-100",
    accent: "#DC2626",
  },
  {
    type: "New Feature",
    queryType: "New Feature",
    label: "Request a Service",
    description: "Have an idea for a new feature or improvement? Share it with us.",
    icon: Lightbulb,
    color: "text-amber-600",
    bg: "bg-amber-50",
    border: "border-amber-100",
    accent: "#D97706",
  },
  {
    type: "Other",
    queryType: "Other",
    label: "General Inquiry",
    description: "Anything else you need help with that doesn't fit the above categories.",
    icon: MessageSquare,
    color: "text-purple-600",
    bg: "bg-purple-50",
    border: "border-purple-100",
    accent: "#7C3AED",
  },
];

const STATUS_CONFIG = [
  { label: "Open", key: "Open", icon: AlertCircle, colorClass: "text-blue-600", bgClass: "bg-blue-50", borderClass: "border-blue-100" },
  { label: "In Progress", key: "In Progress", icon: Loader2, colorClass: "text-amber-600", bgClass: "bg-amber-50", borderClass: "border-amber-100" },
  { label: "Resolved", key: "Resolved", icon: CheckCircle2, colorClass: "text-green-600", bgClass: "bg-green-50", borderClass: "border-green-100" },
  { label: "Blocked", key: "Blocked", icon: OctagonAlert, colorClass: "text-rose-600", bgClass: "bg-rose-50", borderClass: "border-rose-100" },
];

export default function HomePage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { data: requests } = useRequests();

  const stats = useMemo(() => {
    const counts = { Open: 0, "In Progress": 0, Resolved: 0, Blocked: 0 };

    for (const request of requests || []) {
      const normalizedStatus = normalizePortalStatus(request?.status);

      if (normalizedStatus === "Open") {
        counts.Open += 1;
      } else if (normalizedStatus === "In Progress") {
        counts["In Progress"] += 1;
      } else if (normalizedStatus === "Blocked") {
        counts.Blocked += 1;
      } else if (normalizedStatus === "Resolved") {
        counts.Resolved += 1;
      }
    }

    return counts;
  }, [requests]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  };

  const firstName = profile?.name?.split(" ")[0] || "there";

  return (
    <div className="animate-fade-in">
      <div className="text-center mb-12 pt-4">
        <p className="text-sm text-muted-foreground mb-2">
          {greeting()}, <span className="font-medium text-foreground">{firstName}</span> {"\u{1F44B}"}
        </p>
        <h1 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight mb-3">
          What can we help you with?
        </h1>
        <p className="text-muted-foreground text-base max-w-md mx-auto">
          Select a category below to submit a new service request to the {TEAM_NAME}.
        </p>
      </div>

      <div className="flex justify-center gap-4 mb-10 flex-wrap">
        {STATUS_CONFIG.map((statusConfig) => {
          const val = stats[statusConfig.key as keyof typeof stats] ?? 0;

          return (
            <div
              key={statusConfig.label}
              className={`flex items-center gap-3 px-5 py-3 rounded-xl border ${statusConfig.bgClass} ${statusConfig.borderClass}`}
            >
              <statusConfig.icon className={`h-4 w-4 ${statusConfig.colorClass}`} />
              <div className="flex items-baseline gap-1.5">
                <span className={`text-lg font-bold ${statusConfig.colorClass}`}>{val}</span>
                <span className="text-xs text-muted-foreground">{statusConfig.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 max-w-5xl mx-auto">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.type}
            onClick={() => navigate(`/requests/new?type=${encodeURIComponent(cat.queryType)}`)}
            className="group portal-card p-6 text-left flex flex-col gap-4 cursor-pointer hover:-translate-y-1 transition-all duration-200 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${cat.bg} border ${cat.border}`}>
              <cat.icon className={`h-6 w-6 ${cat.color}`} />
            </div>

            <div className="flex-1">
              <h3 className="font-semibold text-foreground text-sm mb-1.5">{cat.label}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{cat.description}</p>
            </div>

            <div className={`flex items-center gap-1 text-xs font-semibold ${cat.color} opacity-0 group-hover:opacity-100 transition-opacity duration-150`}>
              Get started <ArrowRight className="h-3.5 w-3.5" />
            </div>
          </button>
        ))}
      </div>

      <div className="mt-8 text-center">
        <p className="text-xs text-muted-foreground">Need service guidance?</p>
        <a
          href="https://docs.idenfo.com"
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-block text-sm font-medium text-primary hover:underline"
        >
          {"\u{1F4D8} Explore GITPAC Services"}
        </a>
      </div>

      <p className="text-center text-xs text-muted-foreground mt-8">
        Need to track an existing request?{" "}
        <button
          onClick={() => navigate("/requests")}
          className="text-brand-purple hover:underline font-medium"
        >
          View My Requests {"\u2192"}
        </button>
      </p>
    </div>
  );
}
