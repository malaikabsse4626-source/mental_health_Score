CREATE TABLE public.role_invites (
  email text NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (email, role),
  CHECK (email = lower(email))
);
GRANT ALL ON public.role_invites TO service_role;
ALTER TABLE public.role_invites ENABLE ROW LEVEL SECURITY;

INSERT INTO public.role_invites (email, role) VALUES ('malaika.bsse4626@student.iiu.edu.pk', 'admin');

-- Gives an email-verified account the roles its address was invited to. Called by the server only.
CREATE OR REPLACE FUNCTION public.grant_invited_roles(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  SELECT u.id, i.role
  FROM auth.users u
  JOIN public.role_invites i ON i.email = lower(u.email)
  WHERE u.id = _user_id AND u.email_confirmed_at IS NOT NULL
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.grant_invited_roles(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_invited_roles(uuid) TO service_role;