
-- Step 1: Core tables without RLS policies
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Organizations
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  allowed_domains TEXT[],
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- App role enum
CREATE TYPE public.app_role AS ENUM ('client_user', 'internal_user', 'admin');

-- Profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  role public.app_role NOT NULL DEFAULT 'client_user',
  org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- User roles (separate from profile role for security)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Helper functions
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id UUID)
RETURNS public.app_role LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.profiles WHERE id = _user_id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.get_user_org(_user_id UUID)
RETURNS UUID LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT org_id FROM public.profiles WHERE id = _user_id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_internal(_user_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id AND role IN ('admin', 'internal_user')
  )
$$;

-- Request enums
CREATE TYPE public.request_type AS ENUM ('Support', 'Bug', 'New Feature', 'Other');
CREATE TYPE public.request_priority AS ENUM ('Low', 'Medium', 'High', 'Critical');
CREATE TYPE public.request_status AS ENUM ('Open', 'In Progress', 'Pending', 'Resolved', 'Closed');
CREATE TYPE public.product_module AS ENUM ('IDV', 'AML', 'Name Screening', 'Risk Rating', 'Ops Hub', 'SDK', 'Other');
CREATE TYPE public.request_platform AS ENUM ('Web', 'Android', 'iOS', 'Backend/API', 'Other');
CREATE TYPE public.request_environment AS ENUM ('Production', 'UAT', 'Dev');
CREATE TYPE public.request_region AS ENUM ('UK', 'UAE', 'PK', 'Other');
CREATE TYPE public.ai_decision AS ENUM ('Approved', 'Needs More Info', 'Not a Valid Request', 'Possible Duplicate');

CREATE SEQUENCE public.request_id_seq START 1;

-- Requests
CREATE TABLE public.requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  request_type public.request_type NOT NULL,
  priority public.request_priority NOT NULL DEFAULT 'Medium',
  product_module public.product_module NOT NULL,
  platform public.request_platform NOT NULL,
  environment public.request_environment NOT NULL,
  region public.request_region,
  status public.request_status NOT NULL DEFAULT 'Open',
  org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL NOT NULL,
  due_date DATE,
  jira_key TEXT,
  jira_url TEXT,
  ai_decision public.ai_decision,
  ai_confidence INTEGER,
  ai_missing_info JSONB,
  ai_suggested_edits JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.generate_request_id()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.request_id := 'CSP-' || LPAD(nextval('public.request_id_seq')::TEXT, 4, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_request_id
  BEFORE INSERT ON public.requests
  FOR EACH ROW WHEN (NEW.request_id IS NULL OR NEW.request_id = '')
  EXECUTE FUNCTION public.generate_request_id();

-- Request attachments
CREATE TABLE public.request_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.requests(id) ON DELETE CASCADE NOT NULL,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_size INTEGER,
  mime_type TEXT,
  uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.request_attachments ENABLE ROW LEVEL SECURITY;

-- Request activity
CREATE TABLE public.request_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.requests(id) ON DELETE CASCADE NOT NULL,
  message TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL NOT NULL,
  is_internal BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.request_activity ENABLE ROW LEVEL SECURITY;

-- AI validation logs
CREATE TABLE public.ai_validation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.requests(id) ON DELETE CASCADE,
  input_payload JSONB NOT NULL,
  ai_response JSONB,
  decision public.ai_decision,
  confidence INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_validation_logs ENABLE ROW LEVEL SECURITY;

-- Timestamps trigger
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_requests_updated_at BEFORE UPDATE ON public.requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, role)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'name', NEW.email), NEW.email, 'client_user');
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Seed organizations
INSERT INTO public.organizations (name, code) VALUES
  ('Idenfo', 'IDENFO'), ('Acme Corp', 'ACME'), ('Global Bank', 'GBANK'), ('FinTech Ltd', 'FINTECH');

-- Storage bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('request-attachments', 'request-attachments', false);
