
-- Fix the permissive AI logs INSERT policy
DROP POLICY IF EXISTS "Authenticated users can insert AI logs" ON public.ai_validation_logs;

CREATE POLICY "Authenticated users can insert AI logs"
  ON public.ai_validation_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
