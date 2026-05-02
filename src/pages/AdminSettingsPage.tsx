import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { getJson } from "@/lib/api";
import { APP_PORTAL_NAME, getRequestTypeLabel } from "@/lib/branding";
import { Shield, CheckCircle2, Tag, ArrowRight, AlertCircle } from "lucide-react";

const FIELD_MAPPINGS = [
  { requestType: "Support", jiraType: "Task", description: "Customer support & technical assistance" },
  { requestType: "Bug", jiraType: "Bug", description: "Defects and issues in existing functionality" },
  { requestType: "New Feature", jiraType: "Story", description: "New feature requests and enhancements" },
  { requestType: "Other", jiraType: "Task", description: "General questions and miscellaneous requests" },
];

const PRIORITY_MAPPINGS = [
  { portal: "Low", jira: "Low" },
  { portal: "Medium", jira: "Medium" },
  { portal: "High", jira: "High" },
  { portal: "Critical", jira: "Critical" },
];

const DEFAULT_LABELS = ["source=customer-portal", "portal=true", "request_type=<type>", "client=<client_code>", "env=<environment>", "region=<region>"];

export default function AdminSettingsPage() {
  const { profile } = useAuth();

  if (profile?.role !== "admin") return <Navigate to="/" replace />;

  const { data: stats } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => getJson<{ totalReqs: number; totalUsers: number; totalOrgs: number }>("/admin/stats"),
  });

  return (
    <div className="max-w-4xl animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Portal Settings</h1>
        <p className="page-subtitle">Admin configuration for the {APP_PORTAL_NAME}.</p>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: "Total Requests", value: stats?.totalReqs ?? "—" },
          { label: "Registered Users", value: stats?.totalUsers ?? "—" },
          { label: "Organizations", value: stats?.totalOrgs ?? "—" },
        ].map(s => (
          <div key={s.label} className="portal-card p-4 text-center">
            <p className="text-2xl font-bold text-foreground">{s.value}</p>
            <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Issue Tracker Integration */}
      <div className="portal-card p-6 mb-4">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 border border-blue-200">
              <Shield className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Issue Tracker Integration</h2>
              <p className="text-xs text-muted-foreground">Project: ICAO</p>
            </div>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-green-50 border border-green-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
            <span className="text-xs font-medium text-green-700">Connected</span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground mb-1">Project Key</dt>
            <dd className="font-mono font-bold text-foreground bg-muted px-2 py-1 rounded w-fit">ICAO</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground mb-1">Routing</dt>
            <dd className="text-sm text-foreground">Single-project (hardcoded)</dd>
          </div>
        </dl>

        <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700">
            The tracker project key is hardcoded to <strong>ICAO</strong>. All tickets are routed to this single project. Contact your administrator to change this configuration.
          </p>
        </div>
      </div>

      {/* Field Mappings */}
      <div className="portal-card p-6 mb-4">
        <h2 className="font-semibold text-foreground mb-4">Request Type → Issue Type</h2>
        <div className="space-y-2">
          {FIELD_MAPPINGS.map(m => (
            <div key={m.requestType} className="flex items-center gap-3 py-3 border-b border-border last:border-0">
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">{getRequestTypeLabel(m.requestType)}</p>
                <p className="text-xs text-muted-foreground">{m.description}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <div className="w-24 text-right">
                <span className="text-sm font-medium text-accent-blue">{m.jiraType}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Priority mappings */}
      <div className="portal-card p-6 mb-4">
        <h2 className="font-semibold text-foreground mb-4">Priority Mapping</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {PRIORITY_MAPPINGS.map(m => (
            <div key={m.portal} className="rounded-lg border border-border p-3 text-center">
              <p className="text-xs text-muted-foreground mb-1">Portal</p>
              <p className="font-semibold text-foreground text-sm">{m.portal}</p>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground mx-auto my-1.5" />
              <p className="text-xs text-muted-foreground mb-1">Tracker</p>
              <p className="font-semibold text-accent-blue text-sm">{m.jira}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Default Labels */}
      <div className="portal-card p-6">
        <h2 className="font-semibold text-foreground mb-3 flex items-center gap-2">
          <Tag className="h-4 w-4 text-muted-foreground" /> Default Tracker Labels
        </h2>
        <p className="text-sm text-muted-foreground mb-3">These labels are automatically applied to all tickets created from this portal.</p>
        <div className="flex flex-wrap gap-2">
          {DEFAULT_LABELS.map(l => (
            <span key={l} className="px-2.5 py-1 rounded-md bg-muted border border-border text-xs font-mono text-foreground">
              {l}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
