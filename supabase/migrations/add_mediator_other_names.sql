-- Other names for a saved mediator: the same person (same WhatsApp number)
-- sometimes asks for a different name on an order, e.g. "Vaishu" for
-- "Vaishnavi". The contact's `name` stays the primary name; `other_names`
-- holds the rest. Orders keep the exact name used and link to the contact via
-- mediator_id, so Follow-ups, Archive and WhatsApp treat them as one person.
-- Empty for every existing mediator; nothing is backfilled.
-- Safe to run more than once.

ALTER TABLE public.mediators
  ADD COLUMN IF NOT EXISTS other_names text[] NOT NULL DEFAULT '{}';

DO $$ BEGIN
  ALTER TABLE public.mediators
    ADD CONSTRAINT mediators_other_names_limit
    CHECK (cardinality(other_names) <= 20);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
