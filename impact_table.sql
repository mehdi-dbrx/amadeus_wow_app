-- Create table to persist GARV notification impact analysis results
-- This table stores aggregated impact results per event

CREATE TABLE IF NOT EXISTS mc.amadeus.impact (
  id STRING NOT NULL,
  -- Event identification fields (to match with events table)
  event_date TIMESTAMP NOT NULL,
  event_timezone STRING NOT NULL,
  event_notification_type STRING NOT NULL,
  event_impacted_area STRING NOT NULL,
  event_expected_duration STRING NOT NULL,
  event_description STRING,
  -- Aggregated impact metrics
  flights_at_risk INTEGER NOT NULL,
  passengers_at_risk INTEGER NOT NULL,
  bags_at_risk INTEGER NOT NULL,
  -- Affected flights list (stored as JSON string)
  affected_flights STRING,
  -- Metadata
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
)
USING DELTA
TBLPROPERTIES (
  'delta.autoOptimize.optimizeWrite' = 'true',
  'delta.autoOptimize.autoCompact' = 'true'
);

-- Note: Delta Lake doesn't support UNIQUE constraints
-- Duplicate prevention is handled at the application level by checking for existing records before insertion

