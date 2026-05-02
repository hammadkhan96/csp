export function ConfigErrorScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-xl rounded-xl border border-destructive/30 bg-destructive/5 p-6">
        <h1 className="text-xl font-semibold text-foreground">
          Configuration missing: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Create a .env file and restart dev server.
        </p>
      </div>
    </div>
  );
}

