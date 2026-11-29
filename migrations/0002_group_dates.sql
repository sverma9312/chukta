-- Add start_date and end_date to groups (YYYY-MM-DD or null)
ALTER TABLE groups ADD COLUMN start_date TEXT;
ALTER TABLE groups ADD COLUMN end_date TEXT;
