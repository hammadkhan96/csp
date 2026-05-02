-- Drop existing FKs that incorrectly point to auth.users
ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_created_by_fkey;
ALTER TABLE public.request_activity DROP CONSTRAINT IF EXISTS request_activity_created_by_fkey;
ALTER TABLE public.request_attachments DROP CONSTRAINT IF EXISTS request_attachments_uploaded_by_fkey;

-- Recreate FKs pointing to public.profiles (required for PostgREST joins to work)
ALTER TABLE public.requests
  ADD CONSTRAINT requests_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

ALTER TABLE public.request_activity
  ADD CONSTRAINT request_activity_created_by_fkey
  FOREIGN KEY (created_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;

ALTER TABLE public.request_attachments
  ADD CONSTRAINT request_attachments_uploaded_by_fkey
  FOREIGN KEY (uploaded_by)
  REFERENCES public.profiles(id)
  ON DELETE SET NULL;