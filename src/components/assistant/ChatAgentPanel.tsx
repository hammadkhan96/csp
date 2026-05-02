import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, SendHorizonal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { SupportAssistantContext } from "@/services/abdionClient";
import { useAbdionChat } from "@/hooks/useAbdionChat";

type ChatAgentPanelProps = {
  context: SupportAssistantContext;
  isActive: boolean;
};

export default function ChatAgentPanel({ context, isActive }: ChatAgentPanelProps) {
  const [input, setInput] = useState("");
  const { messages, isConnected, isStreaming, error, kbChunks, connect, sendMessage } = useAbdionChat(context);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isActive) {
      void connect().catch(() => undefined);
    }
  }, [connect, isActive]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isStreaming]);

  const helpfulSources = useMemo(() => kbChunks.filter((chunk) => chunk.text?.trim()).slice(0, 3), [kbChunks]);

  const handleSend = async () => {
    const message = input.trim();
    if (!message || isStreaming) return;

    setInput("");
    await sendMessage(message);
  };

  return (
    <div className="flex h-full flex-col">
      <ScrollArea className="flex-1 px-5 py-5">
        <div className="space-y-4">
          {messages.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-white/80 px-5 py-6 text-sm text-muted-foreground shadow-sm">
              Hi, how can we help you today?
            </div>
          ) : (
            messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-3xl px-4 py-3 text-sm leading-6 shadow-sm",
                    message.role === "user"
                      ? "bg-brand-purple text-white"
                      : "border border-border/70 bg-white text-foreground",
                  )}
                >
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] opacity-70">
                    {message.role === "user" ? "You" : "Support"}
                  </div>
                  <p>{message.content || (isStreaming ? "..." : "")}</p>
                </div>
              </div>
            ))
          )}

          {helpfulSources.length > 0 ? (
            <div className="rounded-3xl border border-border bg-muted/20 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Helpful References
              </p>
              <div className="mt-3 space-y-3">
                {helpfulSources.map((chunk, index) => (
                  <div key={`${chunk.sourceName || "reference"}-${index}`} className="rounded-2xl bg-white px-3 py-3 shadow-sm">
                    <p className="text-xs font-semibold text-foreground">{chunk.sourceName || "Reference"}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{chunk.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {!error && isActive && !isConnected ? (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-border/70 bg-white px-4 py-3 text-sm text-muted-foreground shadow-sm">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-brand-purple" />
                  Connecting to support...
                </div>
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <div ref={endRef} />
        </div>
      </ScrollArea>

      <div className="border-t border-border bg-background px-5 py-4">
        <div className="flex items-center gap-2">
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Type your message"
            disabled={isStreaming}
          />
          <Button
            type="button"
            onClick={() => void handleSend()}
            disabled={!input.trim() || isStreaming}
            className="bg-brand-purple text-white hover:bg-brand-purple/90"
          >
            {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
