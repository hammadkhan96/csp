import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Paperclip, X } from "lucide-react";
import Breadcrumb from "@/components/Breadcrumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getProductModuleLabel, getRequestTypeLabel } from "@/lib/branding";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { RequestRecord } from "@/hooks/useRequests";
import { postFormData } from "@/lib/api";

const PRODUCT_MODULES = ["Idenfo Direct", "IDV", "Name Screening", "Risk Rating", "SDK", "Other"];
const ENVIRONMENTS = ["Production", "UAT"];
const REGIONS = [
  "Bahrain",
  "Belgium",
  "France",
  "Greece",
  "India",
  "Ireland",
  "Kazakhstan",
  "Lithuania",
  "Nepal",
  "Netherlands",
  "Nigeria",
  "Oman",
  "Switzerland",
  "United Kingdom",
  "Uzbekistan",
];
const REQUEST_TYPES = ["Support", "Bug", "New Feature", "Other"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

const normalizeRequestTypeParam = (value: string | null): string | null => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");

  if (normalized === "bug") return "Bug";
  if (normalized === "support" || normalized === "technicalsupport") return "Support";
  if (normalized === "feature" || normalized === "newfeature") return "New Feature";
  if (normalized === "other" || normalized === "otherquestions") return "Other";
  return null;
};

type CreateRequestResponse = {
  ok: boolean;
  request: RequestRecord;
  jira?: {
    ok: boolean;
    issueKey?: string;
    issueUrl?: string;
    warning?: string;
  };
};

type RequestFormState = {
  title: string;
  requestType: string;
  priority: string;
  productModule: string;
  platform: string;
  environment: string;
  regions: string[];
  description: string;
};

interface FieldErrors {
  title?: string;
  requestType?: string;
  priority?: string;
  productModule?: string;
  platform?: string;
  environment?: string;
  description?: string;
}

const formatFileSize = (sizeBytes: number) => {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return "0 B";
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
};

function RegionMultiSelect({ selected, onChange }: { selected: string[]; onChange: (vals: string[]) => void }) {
  const [open, setOpen] = useState(false);

  const toggle = (region: string) => {
    if (selected.includes(region)) {
      onChange(selected.filter((item) => item !== region));
      return;
    }
    onChange([...selected, region]);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm"
      >
        <span className={selected.length === 0 ? "text-muted-foreground" : "text-foreground"}>
          {selected.length === 0 ? "Select regions" : `${selected.length} selected`}
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-lg">
          {REGIONS.map((region) => (
            <button
              key={region}
              type="button"
              onClick={() => toggle(region)}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted"
            >
              <div
                className={cn(
                  "h-4 w-4 flex-shrink-0 rounded border-2",
                  selected.includes(region) ? "border-primary bg-primary" : "border-input"
                )}
              />
              {region}
            </button>
          ))}
          {selected.length > 0 && (
            <div className="border-t border-border px-3 py-2">
              <button type="button" onClick={() => onChange([])} className="text-xs text-muted-foreground">
                Clear all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CreateRequestPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { user, profile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<RequestFormState>({
    title: "",
    requestType: "",
    priority: "Medium",
    productModule: "",
    platform: "",
    environment: "",
    regions: [],
    description: "",
  });

  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    const prefillType = normalizeRequestTypeParam(searchParams.get("type"));
    if (!prefillType) return;

    setForm((prev) => {
      if (prev.requestType) return prev;
      return { ...prev, requestType: prefillType };
    });
  }, [searchParams]);

  const setField = (key: keyof RequestFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    setSubmitError(null);
  };

  const validateForm = () => {
    const errors: FieldErrors = {};
    if (form.title.trim().length < 3) errors.title = "Title must be at least 3 characters.";
    if (!form.requestType) errors.requestType = "Request Type is required.";
    if (!form.priority) errors.priority = "Priority is required.";
    if (!form.productModule) errors.productModule = "Product / Module is required.";
    if (!form.platform) errors.platform = "Platform is required.";
    if (!form.environment) errors.environment = "Environment is required.";
    if (form.description.trim().length < 3) errors.description = "Description must be at least 3 characters.";

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const isFormValid =
    form.title.trim().length >= 3 &&
    Boolean(form.requestType) &&
    Boolean(form.priority) &&
    Boolean(form.productModule) &&
    Boolean(form.platform) &&
    Boolean(form.environment) &&
    form.description.trim().length >= 3;

  const submit = async () => {
    if (!validateForm()) {
      setSubmitError("Please fix the highlighted fields and try again.");
      return;
    }

    setBusy(true);
    setSubmitError(null);

    try {
      if (!user) {
        throw new Error("You must be signed in to submit a request.");
      }

      const requestPayload = {
        title: form.title.trim(),
        requestType: form.requestType,
        priority: form.priority,
        productModule: form.productModule,
        platform: form.platform,
        environment: form.environment,
        description: form.description.trim(),
        regions: form.regions,
        status: "Open",
        createdByName: profile?.name || user.user_metadata?.full_name || user.user_metadata?.name || null,
      };

      const requestFormData = new FormData();
      requestFormData.set("title", requestPayload.title);
      requestFormData.set("requestType", requestPayload.requestType);
      requestFormData.set("priority", requestPayload.priority);
      requestFormData.set("productModule", requestPayload.productModule);
      requestFormData.set("platform", requestPayload.platform);
      requestFormData.set("environment", requestPayload.environment);
      requestFormData.set("description", requestPayload.description);
      requestFormData.set("status", requestPayload.status);
      requestFormData.set("createdByName", String(requestPayload.createdByName || ""));

      for (const region of requestPayload.regions) {
        requestFormData.append("regions", region);
      }

      for (const file of files) {
        if (file.size > 0) {
          requestFormData.append("attachments", file, file.name);
        }
      }

      const created = await postFormData<CreateRequestResponse>("/requests", requestFormData, 30000, {
        "x-user-id": user.id,
        "x-user-email": user.email || "",
      });

      const request = created?.request;
      if (!request?.id) {
        throw new Error("Failed to create request");
      }

      const requestLabel = request.request_id || request.id;
      if (created?.jira?.ok && created?.jira?.issueKey) {
        toast({
          title: "Request submitted",
          description: `${requestLabel} submitted (${created.jira.issueKey} created).`,
        });
      } else {
        toast({ title: "Request submitted", description: "Saved in portal. Jira not connected yet." });
      }

      await queryClient.invalidateQueries({ queryKey: ["requests", user.id] });

      navigate(`/requests/${request.id}`, {
        state: {
          jiraWarning: created?.jira?.ok ? null : created?.jira?.warning || "Jira not connected yet for this request.",
        },
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to create request";
      setSubmitError(message);
      toast({ variant: "destructive", title: "Request creation failed", description: message });
    } finally {
      setBusy(false);
    }
  };

  const handleFileSelection = (nextFiles: FileList | null) => {
    const selectedFiles = Array.from(nextFiles || []);
    if (selectedFiles.length === 0) return;

    setFiles((prev) => {
      const combined = [...prev];

      for (const file of selectedFiles) {
        const alreadyAdded = combined.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

        if (!alreadyAdded) {
          combined.push(file);
        }
      }

      return combined;
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeFile = (targetFile: File) => {
    setFiles((prev) =>
      prev.filter(
        (file) =>
          !(
            file.name === targetFile.name &&
            file.size === targetFile.size &&
            file.lastModified === targetFile.lastModified
          )
      )
    );

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRegionChange = (regions: string[]) => {
    setForm((prev) => ({ ...prev, regions }));
    setSubmitError(null);
  };

  return (
    <div className="max-w-3xl animate-fade-in">
      <div className="mb-6">
        <Breadcrumb crumbs={[{ label: "Help Center", to: "/" }, { label: "New Request" }]} />
        <h1 className="mt-3 text-2xl font-bold text-foreground">New Request</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Fill in the details below and submit your request.</p>
      </div>

      <div className="portal-card space-y-5 p-6">
        {submitError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {submitError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label>
            Title <span className="text-destructive">*</span>
          </Label>
          <Input value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder="Brief summary" />
          {fieldErrors.title && <p className="text-xs text-destructive">{fieldErrors.title}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>
              Request Type <span className="text-destructive">*</span>
            </Label>
            <Select value={form.requestType} onValueChange={(value) => setField("requestType", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {REQUEST_TYPES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {getRequestTypeLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.requestType && <p className="text-xs text-destructive">{fieldErrors.requestType}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>
              Priority <span className="text-destructive">*</span>
            </Label>
            <Select value={form.priority} onValueChange={(value) => setField("priority", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select priority" />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.priority && <p className="text-xs text-destructive">{fieldErrors.priority}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>
              Product / Module <span className="text-destructive">*</span>
            </Label>
            <Select value={form.productModule} onValueChange={(value) => setField("productModule", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select module" />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_MODULES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {getProductModuleLabel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.productModule && <p className="text-xs text-destructive">{fieldErrors.productModule}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>
              Platform <span className="text-destructive">*</span>
            </Label>
            <Select value={form.platform} onValueChange={(value) => setField("platform", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select platform" />
              </SelectTrigger>
              <SelectContent>
                {["Web", "Android", "iOS", "Backend/API", "Other"].map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.platform && <p className="text-xs text-destructive">{fieldErrors.platform}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>
              Environment <span className="text-destructive">*</span>
            </Label>
            <Select value={form.environment} onValueChange={(value) => setField("environment", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Select environment" />
              </SelectTrigger>
              <SelectContent>
                {ENVIRONMENTS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.environment && <p className="text-xs text-destructive">{fieldErrors.environment}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>
              Region <span className="text-xs text-muted-foreground">(optional)</span>
            </Label>
            <RegionMultiSelect selected={form.regions} onChange={handleRegionChange} />
          </div>
        </div>

        {form.regions.length > 0 ? (
          <div className="-mt-2 flex flex-wrap gap-1.5">
            {form.regions.map((item) => (
              <span key={item} className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs text-primary">
                {item}
                <button
                  type="button"
                  onClick={() => handleRegionChange(form.regions.filter((region) => region !== item))}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label>
            Description <span className="text-destructive">*</span>
          </Label>
          <Textarea
            rows={5}
            className="resize-none"
            value={form.description}
            onChange={(e) => setField("description", e.target.value)}
            placeholder="Describe your request in detail"
          />
          <p className="text-xs text-muted-foreground">
            {form.description.length}/3 characters minimum
            {form.description.length < 3 ? " (Minimum 3 characters)" : ""}
          </p>
          {fieldErrors.description && <p className="text-xs text-destructive">{fieldErrors.description}</p>}
        </div>

        <div className="space-y-1.5">
          <Label>
            Attachments <span className="text-xs text-muted-foreground">(optional)</span>
          </Label>
          <label className="w-fit cursor-pointer rounded-md border border-input px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted/40">
            <span className="inline-flex items-center gap-2">
              <Paperclip className="h-4 w-4" />
              <span>Attach files</span>
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleFileSelection(e.target.files)}
            />
          </label>
          {files.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{files.length} file(s) selected</p>
              <div className="space-y-2">
                {files.map((file) => {
                  const fileKey = `${file.name}-${file.size}-${file.lastModified}`;

                  return (
                    <div
                      key={fileKey}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                        <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(file)}
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-2">
          <button onClick={() => navigate(-1)} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            Cancel
          </button>

          <Button onClick={submit} disabled={busy || !isFormValid} className="min-w-[160px] bg-brand-purple text-white hover:bg-brand-purple/90">
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Submitting...
              </>
            ) : (
              "Submit Request"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
