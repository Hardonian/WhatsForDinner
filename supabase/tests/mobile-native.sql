-- Run only against disposable PostgreSQL with the root schema and owner patch.
BEGIN;
INSERT INTO auth.users(id) VALUES
  ('a1000000-0000-4000-8000-000000000001'),
  ('b2000000-0000-4000-8000-000000000002');
INSERT INTO public.users(id,email) VALUES
  ('a1000000-0000-4000-8000-000000000001','mobile-a@example.invalid'),
  ('b2000000-0000-4000-8000-000000000002','mobile-b@example.invalid');
GRANT USAGE ON SCHEMA auth TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"a1000000-0000-4000-8000-000000000001"}',true);
INSERT INTO public.pantry_items(ingredient) VALUES ('rice');
INSERT INTO public.mobile_shopping_lists(name) VALUES ('rice');
INSERT INTO public.meal_prefs(diet) VALUES ('vegan');
INSERT INTO public.telemetry_events(event_type) VALUES ('opened');
SELECT set_config('request.jwt.claims','{"sub":"b2000000-0000-4000-8000-000000000002"}',true);
DO $$
DECLARE
  target text;
  affected int;
BEGIN
  FOREACH target IN ARRAY ARRAY['pantry_items','mobile_shopping_lists','meal_prefs','telemetry_events'] LOOP
    EXECUTE format('select count(*) from public.%I', target) INTO affected;
    IF affected <> 0 THEN RAISE EXCEPTION 'Cross-user SELECT on %', target; END IF;
    EXECUTE format('update public.%I set user_id=user_id', target);
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 0 THEN RAISE EXCEPTION 'Cross-user UPDATE on %', target; END IF;
    EXECUTE format('delete from public.%I', target);
    GET DIAGNOSTICS affected = ROW_COUNT;
    IF affected <> 0 THEN RAISE EXCEPTION 'Cross-user DELETE on %', target; END IF;
  END LOOP;
  BEGIN
    INSERT INTO public.pantry_items(user_id,ingredient) VALUES ('a1000000-0000-4000-8000-000000000001','rice');
    RAISE EXCEPTION 'Cross-user INSERT into pantry';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
INSERT INTO public.pantry_items(ingredient) VALUES ('beans');
INSERT INTO public.mobile_shopping_lists(name) VALUES ('beans');
INSERT INTO public.meal_prefs(diet) VALUES ('vegetarian');
INSERT INTO public.telemetry_events(event_type) VALUES ('opened');
RESET ROLE;
DELETE FROM auth.users WHERE id = 'a1000000-0000-4000-8000-000000000001';
DO $$
DECLARE
  target text;
  affected int;
BEGIN
  FOREACH target IN ARRAY ARRAY['pantry_items','mobile_shopping_lists','meal_prefs','telemetry_events'] LOOP
    EXECUTE format('select count(*) from public.%I where user_id = $1', target)
      INTO affected USING 'a1000000-0000-4000-8000-000000000001'::uuid;
    IF affected <> 0 THEN RAISE EXCEPTION 'Account delete left rows on %', target; END IF;
    EXECUTE format('select count(*) from public.%I where user_id = $1', target)
      INTO affected USING 'b2000000-0000-4000-8000-000000000002'::uuid;
    IF affected <> 1 THEN RAISE EXCEPTION 'Account delete affected another owner on %', target; END IF;
    RAISE NOTICE '% PASS', target;
  END LOOP;
END;
$$;
ROLLBACK;
