-- An upload request may have authenticated before account deletion began.
-- Serialize new ownership with the user row and recheck its current state.
CREATE FUNCTION public.guard_media_owner_active() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner_status text;
BEGIN
  SELECT lifecycle_status INTO owner_status
    FROM public.users WHERE id = NEW.owner_id FOR UPDATE;
  IF FOUND AND owner_status <> 'active' THEN
    RAISE EXCEPTION 'media owner is not active'
      USING ERRCODE = '23514', CONSTRAINT = 'media_owner_active';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER media_owner_active
  BEFORE INSERT OR UPDATE OF owner_id ON public.media_assets
  FOR EACH ROW EXECUTE FUNCTION public.guard_media_owner_active();
