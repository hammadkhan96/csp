
-- Simple policies avoiding complex subqueries

-- Request activity - simple open policy for authenticated
CREATE POLICY "Authenticated users can view activity"
  ON public.request_activity FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can add comments"
  ON public.request_activity FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

-- Request attachments
CREATE POLICY "Authenticated users can view attachments"
  ON public.request_attachments FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can add attachments"
  ON public.request_attachments FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid());

-- AI validation logs
CREATE POLICY "Staff can view AI logs"
  ON public.ai_validation_logs FOR SELECT TO authenticated
  USING (public.is_admin_or_internal(auth.uid()));

CREATE POLICY "Authenticated users can insert AI logs"
  ON public.ai_validation_logs FOR INSERT TO authenticated
  WITH CHECK (true);

-- Storage policies
CREATE POLICY "Authenticated users can upload attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'request-attachments');

CREATE POLICY "Users can view attachments in bucket"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'request-attachments');
