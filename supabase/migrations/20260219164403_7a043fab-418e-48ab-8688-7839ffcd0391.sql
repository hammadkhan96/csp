
-- Organizations policies
CREATE POLICY "Authenticated users can read organizations"
  ON public.organizations FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins can manage organizations"
  ON public.organizations FOR ALL TO authenticated
  USING (public.is_admin_or_internal(auth.uid()))
  WITH CHECK (public.is_admin_or_internal(auth.uid()));

-- Profiles policies
CREATE POLICY "Users can view profiles"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin_or_internal(auth.uid()));

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- User roles policies
CREATE POLICY "Admins can manage user_roles"
  ON public.user_roles FOR ALL TO authenticated
  USING (public.is_admin_or_internal(auth.uid()))
  WITH CHECK (public.is_admin_or_internal(auth.uid()));

CREATE POLICY "Users can view own roles"
  ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Requests policies
CREATE POLICY "Users can view accessible requests"
  ON public.requests FOR SELECT TO authenticated
  USING (
    public.is_admin_or_internal(auth.uid())
    OR org_id = public.get_user_org(auth.uid())
    OR created_by = auth.uid()
  );

CREATE POLICY "Authenticated users can create requests"
  ON public.requests FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "Authors and staff can update requests"
  ON public.requests FOR UPDATE TO authenticated
  USING (public.is_admin_or_internal(auth.uid()) OR created_by = auth.uid())
  WITH CHECK (public.is_admin_or_internal(auth.uid()) OR created_by = auth.uid());
