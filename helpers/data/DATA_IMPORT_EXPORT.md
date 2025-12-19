# Data Download Guide

This document explains how to download data from Databricks SQL Warehouse to CSV files.

## Prerequisites

1. **Python 3.11+** installed
2. **Databricks credentials** from `app.yaml`:
   - `DATABRICKS_HOST`: Workspace URL
   - `DATABRICKS_TOKEN`: Personal access token
   - `SQL_WAREHOUSE_ID`: SQL warehouse ID
3. **Virtual environment** (recommended due to externally-managed Python environments)
4. **Databricks CLI** installed (`databricks` command available)

## Listing Tables (CLI)

Before downloading data, you can list available tables in a catalog/schema using the Databricks CLI.

### Prerequisites

- Databricks CLI installed
- Environment variables set (or use `--profile` flag):
  ```bash
  export DATABRICKS_HOST="<your-workspace-url>"
  export DATABRICKS_TOKEN="<your-token>"
  ```

### List Tables Command

```bash
databricks tables list <CATALOG_NAME> <SCHEMA_NAME>
```

### Example

List all tables in `mc.amadeus` catalog/schema:

```bash
export DATABRICKS_HOST="https://your-workspace.cloud.databricks.com"
export DATABRICKS_TOKEN="your-databricks-token"
databricks tables list mc amadeus
```

**Output format:**
```
Full Name                                             Table Type
mc.amadeus.flights                                    MANAGED
mc.amadeus.events                                     MANAGED
mc.amadeus.airports                                   MANAGED
...
```

**Note:** Catalog and schema names are positional arguments (not flags). Use `databricks tables list --help` for additional options like `--max-results`, `--omit-columns`, etc.

## Required Libraries

- `databricks-sql-connector`: Databricks SQL connector for Python
- `pandas`: Data manipulation and CSV export

## Setup

### 1. Create Virtual Environment

```bash
mkdir -p helper
python3 -m venv helper/venv
source helper/venv/bin/activate
```

### 2. Install Libraries

```bash
pip install databricks-sql-connector pandas
```

Optional: Install `pyarrow` for enhanced features:
```bash
pip install pyarrow
# or
pip install databricks-sql-connector[pyarrow]
```

## Download Process

### Method: Python with databricks-sql-connector (Recommended)

**Advantages:**
- Simple, single-command approach
- No chunk handling required
- Direct SQL connection
- Pandas handles CSV export automatically

**Steps:**

1. **Activate virtual environment:**
   ```bash
   source helper/venv/bin/activate
   ```

2. **Run Python script:**
   ```python
   from databricks import sql
   import pandas as pd

   conn = sql.connect(
       server_hostname='<DATABRICKS_HOST>',
       http_path='/sql/1.0/warehouses/<SQL_WAREHOUSE_ID>',
       access_token='<DATABRICKS_TOKEN>'
   )

   df = pd.read_sql('SELECT * FROM catalog.schema.table', conn)
   df.to_csv('data/output.csv', index=False)
   conn.close()
   ```

3. **Using the download script (recommended):**
   ```bash
   source helper/venv/bin/activate
   python helper/download_tables.py
   ```
   
   Download specific tables:
   ```bash
   python helper/download_tables.py flights events airports
   ```
   
   Or download a custom table:
   ```bash
   python helper/download_tables.py mc.amadeus.custom_table
   ```

4. **Manual Python script (alternative):**
   ```bash
   python3 -c "
   from databricks import sql
   import pandas as pd
   
   conn = sql.connect(
       server_hostname='your-workspace.cloud.databricks.com',
       http_path='/sql/1.0/warehouses/your-warehouse-id',
       access_token='your-databricks-token'
   )
   
   df = pd.read_sql('SELECT * FROM mc.amadeus.flights', conn)
   df.to_csv('data/flights.csv', index=False)
   conn.close()
   print(f'Exported {len(df)} rows to data/flights.csv')
   "
   ```

### Alternative Method: Databricks SQL API (curl)

**When to use:** If Python is not available or you prefer API-based approach.

**Steps:**

1. **Execute query via API:**
   ```bash
   curl -k -X POST https://<DATABRICKS_HOST>/api/2.0/sql/statements \
     -H "Authorization: Bearer <DATABRICKS_TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{
       "warehouse_id": "<SQL_WAREHOUSE_ID>",
       "statement": "SELECT * FROM catalog.schema.table",
       "disposition": "EXTERNAL_LINKS",
       "format": "CSV"
     }'
   ```

2. **Extract statement ID and download chunks:**
   - Response contains `statement_id` and external S3 links
   - Large results are split into chunks
   - Download each chunk from S3 URLs
   - Combine chunks into final CSV

**Note:** This method requires handling multiple chunks and S3 downloads, making it more complex than the Python approach.

## Connection Parameters

- **server_hostname**: Extract from `DATABRICKS_HOST` (remove `https://` prefix)
- **http_path**: Format: `/sql/1.0/warehouses/<SQL_WAREHOUSE_ID>`
- **access_token**: Use `DATABRICKS_TOKEN` value

## Output

- CSV files are saved to `data/` directory
- Files include headers automatically
- Index is excluded from CSV (`index=False`)

## Troubleshooting

**Permission errors:**
- Use virtual environment instead of system Python
- Ensure `helper/` directory exists

**Connection errors:**
- Verify credentials in `app.yaml`
- Check SQL warehouse is running
- Ensure network access is available

**Large datasets:**
- Python method handles large datasets automatically
- API method may require chunk management for very large results

