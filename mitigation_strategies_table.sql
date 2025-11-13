-- Create table for persisting mitigation strategies
-- Schema: mc.amadeus
-- Table: mitigation

CREATE TABLE IF NOT EXISTS mc.amadeus.mitigation (
  -- Primary key
  id STRING NOT NULL,
  
  -- Event and Flight Information
  event_date TIMESTAMP NOT NULL,
  event_timezone STRING,
  event_notification_type STRING,
  event_impacted_area STRING,
  event_expected_duration STRING,
  event_description STRING,
  
  -- Flight Information
  flight_number STRING NOT NULL,
  airport STRING,
  city STRING,
  movement STRING, -- 'Departure' or 'Arrival'
  passengers INT,
  bags INT,
  
  -- Strategy Information
  strategy STRING NOT NULL,
  recommended BOOLEAN NOT NULL,
  reasoning STRING,
  confidence_score DOUBLE, -- AI confidence score (0-100)
  
  -- Source Documents (stored as JSON array)
  source_documents STRING, -- JSON array of {document_name, excerpt}
  
  -- Metadata
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP(),
  created_by STRING,
  status STRING, -- 'pending', 'accepted', 'rejected', 'executed'
  
  -- Additional fields for tracking
  accepted_at TIMESTAMP,
  executed_at TIMESTAMP,
  notes STRING
)
USING DELTA
TBLPROPERTIES (
  'delta.autoOptimize.optimizeWrite' = 'true',
  'delta.autoOptimize.autoCompact' = 'true'
);

-- Create index on flight_number and event_date for faster queries
CREATE INDEX IF NOT EXISTS idx_mitigation_flight_date 
ON mc.amadeus.mitigation (flight_number, event_date);

-- Create index on recommended strategies
CREATE INDEX IF NOT EXISTS idx_mitigation_recommended 
ON mc.amadeus.mitigation (recommended, status);

-- Comments for documentation
COMMENT ON TABLE mc.amadeus.mitigation IS 'Stores AI-generated mitigation strategies for affected flights during operational disruptions';
COMMENT ON COLUMN mc.amadeus.mitigation.id IS 'Unique identifier for each mitigation strategy record (UUID recommended)';
COMMENT ON COLUMN mc.amadeus.mitigation.strategy IS 'Name of the mitigation strategy (e.g., "Smart Re-routing", "Mass Rebooking")';
COMMENT ON COLUMN mc.amadeus.mitigation.recommended IS 'Whether this strategy is recommended by the AI agent';
COMMENT ON COLUMN mc.amadeus.mitigation.reasoning IS 'AI-generated reasoning for why this strategy is recommended or not';
COMMENT ON COLUMN mc.amadeus.mitigation.source_documents IS 'JSON array containing regulatory documents and excerpts that support this strategy';
COMMENT ON COLUMN mc.amadeus.mitigation.status IS 'Current status: pending, accepted, rejected, or executed';

