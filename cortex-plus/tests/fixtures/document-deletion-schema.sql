-- Synthetic application tables used by both isolated recovery tests.
CREATE TABLE profiles(id uuid PRIMARY KEY);
CREATE TABLE documents(id uuid PRIMARY KEY,user_id uuid,storage_path text,deleted_at timestamptz,updated_at timestamptz,part_of uuid REFERENCES documents ON DELETE CASCADE,file_name text DEFAULT 'örnek.pdf');
CREATE TABLE document_chunks(id int,document_id uuid REFERENCES documents(id) ON DELETE CASCADE);
CREATE TABLE document_pages(id int,document_id uuid REFERENCES documents(id) ON DELETE CASCADE);
CREATE TABLE exam_preps(id uuid PRIMARY KEY,document_id uuid REFERENCES documents(id) ON DELETE SET NULL,user_id uuid,
  title text,source_document_ids uuid[] DEFAULT '{}',visibility text DEFAULT 'private',is_public_cloneable boolean DEFAULT false,
  share_code text, forked_from uuid, cloned_from_prep_id uuid);
CREATE TABLE exam_prep_pending_materials(prep_id uuid,document_id uuid);
CREATE TABLE flashcard_reviews(exam_prep_id uuid);
CREATE TABLE practice_exams(exam_prep_id uuid REFERENCES exam_preps ON DELETE SET NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE practice_exam_attempts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_id uuid REFERENCES practice_exams ON DELETE CASCADE, score integer);
CREATE TABLE exam_prep_nodes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE, status text);
CREATE TABLE exam_prep_node_attempts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE, payload jsonb);
CREATE TABLE exam_prep_topics(id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE);
CREATE TABLE exam_prep_sessions(id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE);
CREATE TABLE exam_prep_review_items(id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE);
CREATE TABLE exam_prep_podcasts(id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE);
CREATE TABLE board_lessons(id uuid PRIMARY KEY, exam_prep_id uuid REFERENCES exam_preps ON DELETE CASCADE);
