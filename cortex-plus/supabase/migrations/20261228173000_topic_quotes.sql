-- Private, immutable source citations. Only the target notebook page can move.
BEGIN;
CREATE TABLE IF NOT EXISTS public.topic_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_prep_id uuid NOT NULL REFERENCES public.exam_preps(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES public.exam_prep_topics(id) ON DELETE SET NULL,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  source_page integer NOT NULL CHECK (source_page > 0),
  start_char integer NOT NULL CHECK (start_char >= 0),
  end_char integer NOT NULL CHECK (end_char > start_char AND end_char - start_char <= 2000),
  quote text NOT NULL CHECK (length(quote) BETWEEN 1 AND 2000),
  notebook_page integer NOT NULL DEFAULT 1 CHECK (notebook_page BETWEEN 1 AND 999),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id,exam_prep_id,topic_id,document_id,source_page,start_char,end_char)
);
CREATE INDEX IF NOT EXISTS topic_quotes_user_recent ON public.topic_quotes(user_id,created_at DESC);
ALTER TABLE public.topic_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.topic_quotes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.topic_quotes TO service_role;
GRANT UPDATE(notebook_page) ON TABLE public.topic_quotes TO service_role;
COMMIT;
