-- Used for uploads when no S3 bucket is configured in production (the server disk is wiped on every deploy).
CREATE TABLE file_blobs (
  storage_key TEXT PRIMARY KEY,
  body BYTEA NOT NULL
);
