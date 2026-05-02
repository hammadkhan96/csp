import { Button } from "@/components/ui/button";

interface StartupErrorScreenProps {
  message: string;
  onRetry: () => void;
}

export function StartupErrorScreen({ message, onRetry }: StartupErrorScreenProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-xl rounded-xl border border-border bg-card p-6">
        <h1 className="text-xl font-semibold text-foreground">Unable to load portal</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <div className="mt-4">
          <Button onClick={onRetry}>Retry</Button>
        </div>
      </div>
    </div>
  );
}

