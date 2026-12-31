-- Una instalación activa por sesión. El usuario se deriva de la sesión vigente.
CREATE TABLE push_subscriptions (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  endpoint TEXT NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 25 AND 2048),
  p256dh TEXT NOT NULL CHECK (length(p256dh)=87),
  auth TEXT NOT NULL CHECK (length(auth)=22),
  app_key TEXT NOT NULL CHECK (length(app_key)=87),
  expires_at TEXT NOT NULL CHECK (length(expires_at)=24),
  created_at TEXT NOT NULL CHECK (length(created_at)=24 AND created_at<expires_at)
);
CREATE INDEX jobs_open_local ON jobs(service,lat,personal_provider_id,created_at DESC) WHERE status='open';
CREATE INDEX exemptions_active_driver ON exemptions(driver_id,provider_id,created_at) WHERE approved=1;
