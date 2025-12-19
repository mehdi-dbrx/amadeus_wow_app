# Creating a Genie Space

This guide shows you how to create a Databricks Genie (AI/BI) space using simple API calls.

## Prerequisites

1. Databricks workspace access
2. Databricks CLI installed and configured
3. A SQL warehouse ID
4. Tables in Unity Catalog

## Configuration

### Step 1: Configure Databricks CLI

The `create-genie.sh` script uses Databricks CLI to get credentials. Configure it with your workspace:

**Option A: Configure from app.azure.yaml (Recommended)**

```bash
# Extract credentials from app.azure.yaml and configure CLI
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_TOKEN="your-databricks-token"
databricks configure --token --host $DATABRICKS_HOST
# Enter token when prompted: $DATABRICKS_TOKEN
```

**Option B: Configure manually**

```bash
databricks configure --token
# Enter host and token when prompted
```

### Step 2: Edit genie-tables.yaml

Edit `genie-tables.yaml` with your:
- Warehouse ID (from `app.azure.yaml` or `databricks warehouses list`)
- Catalog and schema names
- Table names you want to include
- Sample questions for your use case
- SQL examples relevant to your data

## Method 1: Using create-genie.sh Script (Recommended)

```bash
# Navigate to genie directory
cd helpers/genie

# Ensure genie-tables.yaml is configured
# Then run the script
./create-genie.sh
```

**Note:** The script automatically reads credentials from Databricks CLI configuration (set in Step 1 above).

## Method 2: Using curl (Direct API)

### Step 1: Set environment variables

```bash
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_TOKEN="dapi..."
export WAREHOUSE_ID="your-warehouse-id"
```

### Step 2: Create the Genie space

```bash
curl -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "My Genie Space",
    "warehouse_id": "'${WAREHOUSE_ID}'",
    "table_identifiers": [
      "catalog.schema.table1",
      "catalog.schema.table2"
    ],
    "run_as_type": "VIEWER",
    "description": "AI-powered data analysis"
  }'
```

This returns a JSON response with the `space_id` (or `id` field).

### Step 3: Add sample questions (optional)

```bash
SPACE_ID="your-space-id-from-step-2"

curl -X PATCH "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "sample_questions": [
      "What is the total revenue?",
      "Show me top 10 customers"
    ]
  }'
```

### Step 4: Add SQL instructions (optional)

```bash
curl -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/instructions" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "instruction_type": "SQL",
    "title": "Calculate Total Revenue",
    "content": "SELECT SUM(revenue) FROM catalog.schema.sales"
  }'
```

### Step 5: Add text instructions (optional)

```bash
curl -X POST "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/instructions" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "instruction_type": "TEXT",
    "content": "Revenue data is updated daily. All amounts are in USD."
  }'
```

## Method 3: Using Python (if you need automation)

```python
import requests
import os

DATABRICKS_HOST = os.environ["DATABRICKS_HOST"]
DATABRICKS_TOKEN = os.environ["DATABRICKS_TOKEN"]

headers = {
    "Authorization": f"Bearer {DATABRICKS_TOKEN}",
    "Content-Type": "application/json"
}

# Create space
response = requests.post(
    f"{DATABRICKS_HOST}/api/2.0/data-rooms/",
    headers=headers,
    json={
        "display_name": "My Genie Space",
        "warehouse_id": "your-warehouse-id",
        "table_identifiers": ["catalog.schema.table1"],
        "run_as_type": "VIEWER"
    }
)

space_id = response.json()["id"]
print(f"Created Genie space: {space_id}")

# Update with questions
requests.patch(
    f"{DATABRICKS_HOST}/api/2.0/data-rooms/{space_id}",
    headers=headers,
    json={
        "sample_questions": ["What is the revenue?"]
    }
)
```

## API Reference

### Core Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/2.0/data-rooms/` | POST | Create Genie space |
| `/api/2.0/data-rooms/{id}` | GET | Get space details |
| `/api/2.0/data-rooms/{id}` | PATCH | Update space |
| `/api/2.0/data-rooms/{id}` | DELETE | Delete space |
| `/api/2.0/data-rooms/{id}/instructions` | POST | Add instruction |

### Required Fields for Creation

```json
{
  "display_name": "string",      // Required
  "warehouse_id": "string",      // Required
  "table_identifiers": ["string"], // Required (list of full table names)
  "run_as_type": "VIEWER"        // Required: "VIEWER" or "OWNER"
}
```

### Optional Fields

```json
{
  "description": "string",
  "parent_folder": "folders/12345",  // Workspace folder ID
  "sample_questions": ["string"]
}
```

## Accessing Your Genie Space

Once created, access it at:
```
https://your-workspace.cloud.databricks.com/genie/rooms/{space_id}
```

Or find it in the Databricks UI under **SQL** → **Genie Spaces**.

## Troubleshooting

### Error: "Warehouse not found"
- Verify your warehouse ID: `databricks warehouses list`
- Ensure the warehouse is running

### Error: "Table not found"
- Use full three-part names: `catalog.schema.table`
- Verify table access: `SELECT * FROM catalog.schema.table LIMIT 1`

### Error: "Permission denied"
- Ensure your token/user has `CAN_USE` on the warehouse
- Verify table read permissions in Unity Catalog
- Check Databricks CLI is configured: `databricks auth env`

### Error: "databricks auth env" fails
- Configure CLI first: `databricks configure --token`
- Or set environment variables manually:
  ```bash
  export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
  export DATABRICKS_TOKEN="dapi..."
  ```

## Tips

1. **Table Selection**: Include 5-15 related tables for best results
2. **Questions**: Add 5-10 realistic business questions
3. **SQL Examples**: Provide 3-5 common queries with proper JOINs
4. **Instructions**: Document data freshness, business rules, and metric definitions
5. **Naming**: Use clear, descriptive names like "Sales Analysis - Q1 2024"

## Advanced: Granting Permissions

To share the space with others:

```bash
# Get current permissions
curl -X GET "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/permissions" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}"

# Grant CAN_MANAGE to a user
curl -X PATCH "${DATABRICKS_HOST}/api/2.0/data-rooms/${SPACE_ID}/permissions" \
  -H "Authorization: Bearer ${DATABRICKS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{
    "access_control_list": [
      {
        "user_name": "user@company.com",
        "permission_level": "CAN_MANAGE"
      }
    ]
  }'
```

Permission levels: `CAN_MANAGE`, `CAN_USE`, `CAN_VIEW`

## How create-genie.sh Works

The script (`create-genie.sh`) reads credentials from Databricks CLI:

1. **Host**: Extracted from `databricks auth env` command
2. **Token**: Retrieved via `databricks auth token` command
3. **Config**: Reads `genie-tables.yaml` for space configuration

This means you must configure the Databricks CLI before running the script. The CLI configuration can be set manually or extracted from `app.azure.yaml` (see Configuration section above).

## See Also

- [Databricks Genie Documentation](https://docs.databricks.com/en/genie/index.html)
- [REST API Reference](https://docs.databricks.com/api/workspace/datarooms)

