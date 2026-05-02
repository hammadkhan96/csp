import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getJson, patchJson } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Loader2, Save, User } from "lucide-react";

export default function ProfilePage() {
  const { profile, user, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: profile?.name || "",
    org_id: profile?.org_id || "",
  });

  const { data: orgs } = useQuery({
    queryKey: ["organizations"],
    queryFn: async () => {
      return getJson<Array<{ id: string; name: string; code: string }>>("/auth/organizations");
    },
  });

  const initials = (form.name || profile?.name || "U")
    .split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();

  const handleSave = async () => {
    setSaving(true);
    try {
      await patchJson("/auth/profile", { name: form.name, org_id: form.org_id || null });
      await refreshProfile();
      toast({ title: "Profile updated" });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to update profile.";
      toast({ variant: "destructive", title: "Error", description: message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">My Profile</h1>
        <p className="page-subtitle">Manage your account information.</p>
      </div>

      <div className="portal-card p-6 space-y-6">
        {/* Avatar */}
        <div className="flex items-center gap-4">
          <Avatar className="h-16 w-16">
            <AvatarFallback className="text-xl font-bold bg-accent-blue/10 text-accent-blue">{initials}</AvatarFallback>
          </Avatar>
          <div>
            <p className="font-semibold text-foreground">{profile?.name || "—"}</p>
            <p className="text-sm text-muted-foreground">{profile?.email}</p>
            <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-accent text-xs font-medium capitalize text-muted-foreground">
              {profile?.role?.replace("_", " ")}
            </span>
          </div>
        </div>

        <div className="border-t border-border" />

        {/* Form */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Full Name</Label>
            <Input
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              placeholder="Your full name"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input value={profile?.email || ""} disabled className="bg-muted/50" />
            <p className="text-xs text-muted-foreground">Email cannot be changed.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Organization</Label>
            <Select
              value={form.org_id}
              onValueChange={v => setForm(p => ({ ...p, org_id: v }))}
              disabled={profile?.role === "client_user"}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select organization" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {orgs?.map(o => <SelectItem key={o.id} value={o.id}>{o.name} ({o.code})</SelectItem>)}
              </SelectContent>
            </Select>
            {profile?.role === "client_user" && (
              <p className="text-xs text-muted-foreground">Contact an admin to change your organization.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <Input value={profile?.role?.replace("_", " ") || ""} disabled className="bg-muted/50 capitalize" />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-border">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Save Changes
          </Button>
        </div>
      </div>
    </div>
  );
}
