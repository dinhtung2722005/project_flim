BEGIN;
ALTER TABLE movie.assistant_runs ADD COLUMN IF NOT EXISTS user_feedback jsonb;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='movie.assistant_runs'::regclass AND conname='assistant_user_feedback_check') THEN
  ALTER TABLE movie.assistant_runs ADD CONSTRAINT assistant_user_feedback_check CHECK(
   user_feedback IS NULL OR (
    jsonb_typeof(user_feedback)='object' AND octet_length(user_feedback::text)<=512
    AND user_feedback ?& ARRAY['rating','reason','updatedAt']
    AND jsonb_typeof(user_feedback->'rating')='string'
    AND user_feedback->>'rating' IN('UP','DOWN')
    AND (user_feedback->'reason'='null'::jsonb OR user_feedback->>'reason' IN('NOT_RELEVANT','WRONG_FILTER','MISSING_DATA','TOO_SLOW','OTHER'))
    AND jsonb_typeof(user_feedback->'updatedAt')='string'
   ));
 END IF;
END $$;
COMMIT;
