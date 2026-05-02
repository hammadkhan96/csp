import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Mic } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import type { SupportAssistantContext } from "@/services/abdionClient";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ChatAgentPanel from "@/components/assistant/ChatAgentPanel";
import VoiceAgentPanel from "@/components/assistant/VoiceAgentPanel";

const getRequestIdFromPath = (pathname: string) => {
  const match = pathname.match(/^\/requests\/([^/]+)$/);
  return match?.[1] || null;
};

export default function AssistantLauncher() {
  const location = useLocation();
  const { profile, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("chat");

  const context = useMemo<SupportAssistantContext>(() => ({
    userId: user?.id || null,
    userName: profile?.name || null,
    email: profile?.email || null,
    clientName: profile?.org_id || null,
    currentRoute: location.pathname,
    requestId: getRequestIdFromPath(location.pathname),
  }), [location.pathname, profile?.email, profile?.name, profile?.org_id, user?.id]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex h-auto items-center gap-2 rounded-full bg-brand-purple px-5 py-3 text-sm font-semibold text-white shadow-[0_20px_45px_-18px_rgba(97,57,255,0.72)] hover:bg-brand-purple/90"
      >
        <MessageSquare className="h-4 w-4" />
        Need help?
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full border-l border-border bg-background p-0 sm:max-w-[460px]">
          <div className="flex h-full flex-col">
            <SheetHeader className="border-b border-border bg-muted/20 px-6 py-5 text-left">
              <div className="flex items-start gap-3">
                <div className="rounded-2xl bg-brand-purple/10 p-3 text-brand-purple">
                  <Mic className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <SheetTitle className="text-lg">Support Agent</SheetTitle>
                  <SheetDescription className="mt-1 text-sm">
                    Chat with support or start a call from one place.
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full flex-col">
              <div className="border-b border-border px-6 py-4">
                <TabsList className="grid h-auto w-full grid-cols-2 rounded-2xl bg-muted/60 p-1">
                  <TabsTrigger value="chat" className="rounded-xl py-2.5">
                    Chat with Support
                  </TabsTrigger>
                  <TabsTrigger value="voice" className="rounded-xl py-2.5">
                    Talk to Support
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="chat" forceMount className="mt-0 flex-1 data-[state=inactive]:hidden">
                <ChatAgentPanel context={context} isActive={open && activeTab === "chat"} />
              </TabsContent>

              <TabsContent value="voice" forceMount className="mt-0 flex-1 data-[state=inactive]:hidden">
                <VoiceAgentPanel context={context} isActive={open && activeTab === "voice"} />
              </TabsContent>
            </Tabs>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
