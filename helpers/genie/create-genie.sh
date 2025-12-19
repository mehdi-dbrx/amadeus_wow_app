#!/bin/bash
# Simple script to create a Genie space from genie-tables.yaml
# Requires: yq (brew install yq) and databricks CLI

set -e

CONFIG_FILE="genie-tables.yaml"

# Check if config file exists
if [ ! -f "$CONFIG_FILE" ]; then
    echo "Error: $CONFIG_FILE not found"
    exit 1
fi

# Check if yq is installed
if ! command -v yq &> /dev/null; then
    echo "Error: yq is not installed. Install with: brew install yq"
    exit 1
fi

# Check if databricks CLI is configured
if ! command -v databricks &> /dev/null; then
    echo "Error: databricks CLI is not installed"
    exit 1
fi

echo "📊 Creating Genie space from $CONFIG_FILE..."

# Read config
DISPLAY_NAME=$(yq '.genie_space.display_name' $CONFIG_FILE)
DESCRIPTION=$(yq '.genie_space.description' $CONFIG_FILE)
WAREHOUSE_ID=$(yq '.genie_space.warehouse_id' $CONFIG_FILE)
TABLES=$(yq '.genie_space.tables[]' $CONFIG_FILE | jq -R -s -c 'split("\n")[:-1]')

# Check if warehouse ID is set
if [ "$WAREHOUSE_ID" = "YOUR_WAREHOUSE_ID" ]; then
    echo "Error: Please set warehouse_id in $CONFIG_FILE"
    echo "Run: databricks warehouses list"
    exit 1
fi

# Create the space
echo "Creating space: $DISPLAY_NAME"
CREATE_PAYLOAD=$(cat <<EOF
{
  "display_name": "$DISPLAY_NAME",
  "description": "$DESCRIPTION",
  "warehouse_id": "$WAREHOUSE_ID",
  "table_identifiers": $TABLES,
  "run_as_type": "VIEWER"
}
EOF
)

# Get host and token from environment variables or databricks CLI config
if [ -z "$DATABRICKS_HOST" ]; then
    if command -v databricks &> /dev/null; then
        # Try to get from CLI config
        DATABRICKS_HOST=$(databricks auth env 2>/dev/null | grep -o '"DATABRICKS_HOST": "[^"]*"' | cut -d'"' -f4 || echo "")
    fi
    if [ -z "$DATABRICKS_HOST" ]; then
        echo "Error: DATABRICKS_HOST not set. Set it as environment variable or configure databricks CLI"
        exit 1
    fi
fi

if [ -z "$DATABRICKS_TOKEN" ]; then
    if command -v databricks &> /dev/null && [ -n "$DATABRICKS_HOST" ]; then
        # Try to get from CLI config
        DATABRICKS_TOKEN=$(databricks auth token --host "$DATABRICKS_HOST" 2>/dev/null || echo "")
    fi
    if [ -z "$DATABRICKS_TOKEN" ]; then
        echo "Error: DATABRICKS_TOKEN not set. Set it as environment variable or configure databricks CLI"
        exit 1
    fi
fi

RESPONSE=$(curl -s -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$CREATE_PAYLOAD")

SPACE_ID=$(echo "$RESPONSE" | jq -r '.id // .space_id')

if [ "$SPACE_ID" = "null" ] || [ -z "$SPACE_ID" ]; then
    echo "❌ Failed to create space:"
    echo "$RESPONSE" | jq '.'
    exit 1
fi

echo "✅ Space created: $SPACE_ID"

# Add sample questions
QUESTIONS=$(yq '.genie_space.sample_questions[]' $CONFIG_FILE | jq -R -s -c 'split("\n")[:-1]')
if [ "$QUESTIONS" != "[]" ]; then
    echo "Adding sample questions..."
    curl -s -X PATCH "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}" \
      -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
      -H "Content-Type: application/json" \
      -d "{\"sample_questions\": $QUESTIONS}" > /dev/null
    echo "✅ Added $(echo $QUESTIONS | jq 'length') sample questions"
fi

# Add SQL instructions
SQL_COUNT=$(yq '.genie_space.sql_instructions | length' $CONFIG_FILE)
if [ "$SQL_COUNT" != "null" ] && [ "$SQL_COUNT" -gt 0 ]; then
    echo "Adding SQL instructions..."
    for i in $(seq 0 $((SQL_COUNT - 1))); do
        TITLE=$(yq ".genie_space.sql_instructions[$i].title" $CONFIG_FILE)
        CONTENT=$(yq ".genie_space.sql_instructions[$i].content" $CONFIG_FILE)
        
        curl -s -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/instructions" \
          -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
          -H "Content-Type: application/json" \
          -d "{\"instruction_type\": \"SQL\", \"title\": \"$TITLE\", \"content\": $CONTENT}" > /dev/null
    done
    echo "✅ Added $SQL_COUNT SQL instructions"
fi

# Add text instructions
INSTRUCTIONS=$(yq '.genie_space.instructions' $CONFIG_FILE)
if [ "$INSTRUCTIONS" != "null" ] && [ -n "$INSTRUCTIONS" ]; then
    echo "Adding text instructions..."
    curl -s -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/instructions" \
      -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
      -H "Content-Type: application/json" \
      -d "{\"instruction_type\": \"TEXT\", \"content\": $(echo "$INSTRUCTIONS" | jq -R -s .)}" > /dev/null
    echo "✅ Added text instructions"
fi

echo ""
echo "🎉 Genie space created successfully!"
echo "Space ID: $SPACE_ID"
echo "URL: ${DATABRICKS_HOST}/genie/rooms/${SPACE_ID}"
echo ""
echo "Access it in Databricks UI: SQL → Genie Spaces → $DISPLAY_NAME"

