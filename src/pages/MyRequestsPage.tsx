import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Filter, PlusCircle, Search } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { RequestRecord, useRequests } from "@/hooks/useRequests";
import { getRequestTypeLabel } from "@/lib/branding";
import { normalizePortalStatus, PORTAL_REQUEST_STATUSES, STATUS_COLORS } from "@/lib/request-status";
import { cn } from "@/lib/utils";

const PRIORITY_COLORS: Record<string, string> = {
  Low: "bg-green-50 text-green-700",
  Medium: "bg-amber-50 text-amber-700",
  High: "bg-orange-50 text-orange-700",
  Critical: "bg-red-50 text-red-700",
};

export default function MyRequestsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterPriority, setFilterPriority] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  const { data, isLoading, isError, error, refetch } = useRequests();

  const filtered = useMemo(() => {
    const requests = data || [];
    return requests.filter((request: RequestRecord) => {
      const q = search.toLowerCase();
      const searchMatch =
        !search ||
        String(request.id || "").toLowerCase().includes(q) ||
        String(request.title || "").toLowerCase().includes(q) ||
        String(request.request_id || "").toLowerCase().includes(q);

      const typeMatch = filterType === "all" || request.request_type === filterType;
      const priorityMatch = filterPriority === "all" || request.priority === filterPriority;
      const normalizedStatus = normalizePortalStatus(request.status);
      const statusMatch = filterStatus === "all" || normalizedStatus === filterStatus;

      return searchMatch && typeMatch && priorityMatch && statusMatch;
    });
  }, [data, search, filterPriority, filterStatus, filterType]);

  return (
    <div className="animate-fade-in">
      <div className="mb-5">
        <Breadcrumb crumbs={[{ label: "Help Center", to: "/" }, { label: "My Requests" }]} />
      </div>

      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My Requests</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Your service requests</p>
        </div>
        <Button onClick={() => navigate("/requests/new")} className="bg-brand-purple text-white hover:bg-brand-purple/90">
          <PlusCircle className="mr-2 h-4 w-4" /> New Request
        </Button>
      </div>

      <div className="portal-card mb-4 p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by ID or title..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {["Support", "Bug", "New Feature", "Other"].map((type) => (
                <SelectItem key={type} value={type}>
                  {getRequestTypeLabel(type)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterPriority} onValueChange={setFilterPriority}>
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              {["Low", "Medium", "High", "Critical"].map((priority) => (
                <SelectItem key={priority} value={priority}>
                  {priority}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-full sm:w-36">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {PORTAL_REQUEST_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="portal-card overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="flex flex-col items-center gap-3">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-purple border-t-transparent" />
              <p className="text-sm text-muted-foreground">Loading requests...</p>
            </div>
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="mb-1 font-medium text-foreground">Could not load requests</p>
            <p className="mb-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Please try again."}</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted">
              <Filter className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="mb-1 font-medium text-foreground">No requests found</p>
            <p className="mb-4 text-sm text-muted-foreground">Create a request to get started.</p>
            <Button variant="outline" size="sm" onClick={() => navigate("/requests/new")}>
              <PlusCircle className="mr-2 h-4 w-4" /> Create Request
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  {["Reference", "Title", "Type", "Priority", "Status", "Created", ""].map((header) => (
                    <th
                      key={header}
                      className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((request: RequestRecord) => {
                  const normalizedStatus = normalizePortalStatus(request.status);

                  return (
                  <tr
                    key={String(request.id)}
                    className="cursor-pointer transition-colors hover:bg-muted/20"
                    onClick={() => navigate(`/requests/${String(request.id)}`)}
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs font-mono text-muted-foreground">
                      {String(request.request_id || request.id || "")}
                    </td>
                    <td className="max-w-[260px] px-4 py-3.5">
                      <p className="truncate text-sm font-medium text-foreground">{String(request.title || "")}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground">
                      {getRequestTypeLabel(String(request.request_type || ""))}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={cn("priority-badge", PRIORITY_COLORS[String(request.priority || "")])}>{String(request.priority || "")}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={cn(
                          "status-badge border",
                          STATUS_COLORS[normalizedStatus] || "bg-muted text-muted-foreground"
                        )}
                      >
                        {normalizedStatus}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground">
                      {new Date(String(request.created_at || "")).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5">
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
