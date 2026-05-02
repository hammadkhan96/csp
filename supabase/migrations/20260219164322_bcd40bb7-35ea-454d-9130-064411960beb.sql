
-- Fix is_admin_or_internal function with proper enum cast
CREATE OR REPLACE FUNCTION public.is_admin_or_internal(_user_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id 
    AND (role = 'admin'::public.app_role OR role = 'internal_user'::public.app_role)
  )
$$;
