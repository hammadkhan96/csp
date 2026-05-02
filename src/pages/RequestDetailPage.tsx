import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Download, FileText, Loader2, MessageSquare, RefreshCw, Send, XCircle } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { getJson, postJson } from "@/lib/api";
import { APP_BRAND_NAME, SUPPORT_NAME, getProductModuleLabel, getRequestTypeLabel } from "@/lib/branding";
import { normalizePortalStatus, STATUS_COLORS } from "@/lib/request-status";
import { cn } from "@/lib/utils";

type RequestRow = Record<string, unknown>;
type ActivityRow = Record<string, unknown>;
type AttachmentRow = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  downloadUrl: string;
};

const PRIORITY_COLORS: Record<string, string> = {
  Low: "bg-green-50 text-green-600",
  Medium: "bg-amber-50 text-amber-600",
  High: "bg-orange-50 text-orange-600",
  Critical: "bg-red-50 text-red-600",
};

const parseRegions = (regionValue: unknown) => {
  if (!regionValue) return "-";
  if (Array.isArray(regionValue)) return regionValue.join(" | ");
  if (typeof regionValue === "string") return regionValue.split(",").map((x) => x.trim()).filter(Boolean).join(" | ");
  return "-";
};

const formatFileSize = (sizeBytes: number) => {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "0 B";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
};

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user, profile } = useAuth();
  const [comment, setComment] = useState("");
  const locationState = (location.state as { jiraWarning?: string } | null) || null;
  const [jiraWarning, setJiraWarning] = useState<string | null>(locationState?.jiraWarning || null);

  const actorHeaders = useMemo(
    () => ({
      "x-user-id": user?.id || "",
      "x-user-email": user?.email || "",
    }),
    [user?.email, user?.id]
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["request-detail", id, user?.id],
    enabled: Boolean(id && user?.id),
    queryFn: async () => {
      if (!id || !user) throw new Error("Not authenticated");

      const [request, comments] = await Promise.all([
        getJson<RequestRow>(`/requests/${id}`, 12000, actorHeaders),
        getJson<ActivityRow[]>(`/requests/${id}/comments`, 12000, actorHeaders).catch(() => []),
      ]);

      return { request, comments: comments || [] };
    },
  });

  const request = data?.request as RequestRow | undefined;
  const comments = (data?.comments || []) as ActivityRow[];
  const attachments = ((request?.attachments as AttachmentRow[] | undefined) || []) as AttachmentRow[];
  const normalizedStatus = normalizePortalStatus(request?.status);

  useEffect(() => {
    if (!request) return;
    const label = request.request_id || request.id;
    document.title = `${APP_BRAND_NAME} | Request ${label}`;
  }, [request]);

  useEffect(() => {
    if (!request) return;
    if (request.jira_sync_status === "failed" && request.jira_last_error) {
      setJiraWarning(request.jira_last_error);
    }
  }, [request]);

  const regionsText = useMemo(() => parseRegions(request?.region), [request?.region]);

  const retryJiraCreate = useMutation({
    mutationFn: async () => {
      if (!request?.id) throw new Error("Request not loaded");
      return postJson<{ ok: boolean; request: RequestRow; jira?: { ok: boolean; warning?: string } }>(
        `/jira/retry/${request.id}`,
        {},
        15000,
        actorHeaders
      );
    },
    onSuccess: (result) => {
      const nextWarning = result?.jira?.ok ? null : result?.jira?.warning || "Jira not connected yet for this request.";
      setJiraWarning(nextWarning);
      toast({
        title: result?.jira?.ok ? "Jira connected" : "Jira not connected",
        description: result?.jira?.ok ? "Request linked successfully." : "Request is saved. You can retry later.",
      });
      queryClient.invalidateQueries({ queryKey: ["request-detail", id, user?.id] });
      queryClient.invalidateQueries({ queryKey: ["requests", user?.id] });
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : "Retry failed";
      setJiraWarning(message);
      toast({ variant: "destructive", title: "Retry failed", description: message });
    },
  });

  const addComment = useMutation({
    mutationFn: async () => {
      if (!request?.id) throw new Error("Request not loaded");
      const message = comment.trim();
      if (!message) return;

      await postJson(`/requests/${request.id}/comments`, { message }, 12000, actorHeaders);
    },
    onSuccess: () => {
      setComment("");
      toast({ title: "Comment added" });
      queryClient.invalidateQueries({ queryKey: ["request-detail", id, user?.id] });
    },
    onError: (err: unknown) => {
      toast({
        variant: "destructive",
        title: "Could not add comment",
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2 className="h-6 w-6 animate-spin text-brand-purple" />
        <p className="text-sm text-muted-foreground">Loading request...</p>
      </div>
    );
  }

  if (isError || !request) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <XCircle className="h-6 w-6 text-muted-foreground" />
        </div>
        <h2 className="mb-1 text-base font-semibold text-foreground">Request not found</h2>
        <p className="mb-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Unable to load request."}</p>
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </Button>
          <Button size="sm" onClick={() => navigate("/requests")}>
            Back to My Requests
          </Button>
        </div>
      </div>
    );
  }

  const showJiraBanner = !request.jira_key || request.jira_sync_status === "failed";

  return (
    <div className="max-w-5xl animate-fade-in">
      <div className="mb-6">
        <Breadcrumb
          crumbs={[
            { label: "Help Center", to: "/" },
            { label: "My Requests", to: "/requests" },
            { label: request.request_id || "Request" },
          ]}
        />
      </div>

      {showJiraBanner && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="flex items-center justify-between gap-3">
            <span>{jiraWarning || "Jira not connected yet for this request."}</span>
            <Button size="sm" variant="outline" disabled={retryJiraCreate.isPending} onClick={() => retryJiraCreate.mutate()}>
              {retryJiraCreate.isPending ? "Retrying..." : "Retry Jira Create"}
            </Button>
          </div>
        </div>
      )}

      <div className="portal-card mb-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="rounded bg-muted px-2 py-0.5 text-xs font-mono text-muted-foreground">
                {request.request_id || request.id}
              </span>
              <span className={cn("status-badge border text-xs", STATUS_COLORS[normalizedStatus] || "bg-muted text-muted-foreground")}>
                {normalizedStatus}
              </span>
              <span className={cn("priority-badge text-xs", PRIORITY_COLORS[request.priority] || "bg-muted text-muted-foreground")}>
                {request.priority}
              </span>
            </div>
            <h1 className="text-xl font-bold text-foreground">{request.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {getRequestTypeLabel(String(request.request_type || ""))} | {getProductModuleLabel(String(request.product_module || ""))} | {request.environment}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="portal-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Description</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{request.description}</p>
          </div>

          <div className="portal-card p-5">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Attachments</h2>
            {attachments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No attachments uploaded.</p>
            ) : (
              <div className="space-y-3">
                {attachments.map((attachment) => (
                  <div
                    key={attachment.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-background border border-border/60">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{attachment.fileName}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatFileSize(attachment.sizeBytes)} | {new Date(attachment.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <a
                      href={attachment.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Open
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="portal-card">
            <div className="border-b border-border px-5 py-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <MessageSquare className="h-4 w-4 text-muted-foreground" /> Activity & Comments
              </h2>
            </div>
            <div className="divide-y divide-border">
              {comments.length === 0 && <div className="px-5 py-8 text-center text-sm text-muted-foreground">No comments yet.</div>}
              {comments.map((entry) => (
                <div key={entry.id} className="flex gap-3 px-5 py-4">
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-brand-purple/10 text-xs font-bold text-brand-purple">
                    {(profile?.name || "U")[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">{entry.created_by === user?.id ? "You" : SUPPORT_NAME}</span>
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">{new Date(entry.created_at).toLocaleString()}</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/80">{entry.message}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-border bg-muted/20 px-5 py-4">
              <Textarea
                placeholder="Add a comment..."
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={3}
                className="mb-3 resize-none bg-background"
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  className="bg-brand-purple text-white hover:bg-brand-purple/90"
                  onClick={() => addComment.mutate()}
                  disabled={!comment.trim() || addComment.isPending}
                >
                  {addComment.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                  Send
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="portal-card p-5">
            <h2 className="mb-4 text-sm font-semibold text-foreground">Details</h2>
            <dl className="space-y-3">
              {[
                { label: "Type", value: getRequestTypeLabel(String(request.request_type || "")) },
                { label: "Module", value: getProductModuleLabel(String(request.product_module || "")) },
                { label: "Platform", value: request.platform },
                { label: "Environment", value: request.environment },
                { label: "Region", value: regionsText },
                { label: "Created", value: new Date(request.created_at).toLocaleDateString() },
              ].map(({ label, value }) => (
                <div key={label} className="flex items-start justify-between gap-2 border-b border-border/40 py-1 last:border-0">
                  <dt className="flex-shrink-0 text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-right text-xs font-medium text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
