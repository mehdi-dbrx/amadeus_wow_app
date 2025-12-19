#!/usr/bin/env python3
"""
Create catalog, schema, and tables, then upload CSV data to Azure Databricks.

This script:
1. Reads credentials from app.azure.yaml
2. Creates catalog 'mc' if it doesn't exist
3. Creates schema 'mc.amadeus' if it doesn't exist
4. Creates tables based on CSV file schemas
5. Uploads CSV data to the tables
"""

import sys
import os
import yaml
import argparse
from databricks import sql
import pandas as pd

# Table mappings
DEFAULT_MAPPINGS = {
    'flights.csv': 'mc.amadeus.flights',
    'events.csv': 'mc.amadeus.events',
    'airports.csv': 'mc.amadeus.airports',
    'iata.csv': 'mc.amadeus.iata',
    'impact.csv': 'mc.amadeus.impact',
    'mitigation.csv': 'mc.amadeus.mitigation',
    'weather.csv': 'mc.amadeus.weather',
}

INPUT_DIR = 'data'
CONFIG_FILE = 'app.azure.yaml'


def load_config():
    """Load configuration from app.azure.yaml - strict, no defaults."""
    try:
        with open(CONFIG_FILE, 'r') as f:
            config = yaml.safe_load(f)
        
        if not config or 'env' not in config:
            raise ValueError(f'{CONFIG_FILE} missing or invalid structure')
        
        # Extract environment variables - fail if missing
        env_vars = {}
        for item in config['env']:
            env_vars[item['name']] = item['value']
        
        # Required values - fail if not present
        required = ['DATABRICKS_HOST', 'DATABRICKS_TOKEN', 'SQL_WAREHOUSE_ID']
        for key in required:
            if key not in env_vars or not env_vars[key]:
                raise ValueError(f'Missing required value: {key} in {CONFIG_FILE}')
        
        host = env_vars['DATABRICKS_HOST'].replace('https://', '').replace('http://', '')
        if not host:
            raise ValueError(f'Invalid DATABRICKS_HOST in {CONFIG_FILE}')
        
        return {
            'host': host,
            'token': env_vars['DATABRICKS_TOKEN'],
            'warehouse_id': env_vars['SQL_WAREHOUSE_ID'],
        }
    except FileNotFoundError:
        print(f'Error: {CONFIG_FILE} not found')
        sys.exit(1)
    except Exception as e:
        print(f'Error loading {CONFIG_FILE}: {e}')
        sys.exit(1)


def pandas_to_databricks_type(dtype):
    """Convert pandas dtype to Databricks SQL type."""
    type_mapping = {
        'int64': 'BIGINT',
        'int32': 'INT',
        'float64': 'DOUBLE',
        'float32': 'FLOAT',
        'bool': 'BOOLEAN',
        'datetime64[ns]': 'TIMESTAMP',
        'object': 'STRING',
    }
    
    str_dtype = str(dtype)
    for pandas_type, db_type in type_mapping.items():
        if pandas_type in str_dtype:
            return db_type
    return 'STRING'  # Default


def create_catalog_schema(conn, catalog, schema):
    """Create catalog and schema if they don't exist."""
    cursor = conn.cursor()
    
    try:
        # Create catalog
        print(f'Creating catalog {catalog}...', end=' ', flush=True)
        try:
            cursor.execute(f'CREATE CATALOG IF NOT EXISTS {catalog}')
            print('Done')
        except Exception as e:
            if 'already exists' in str(e).lower() or 'CatalogAlreadyExistsException' in str(e):
                print('Already exists')
            else:
                print(f'Error: {e}')
                raise
        
        # Use catalog
        cursor.execute(f'USE CATALOG {catalog}')
        
        # Create schema
        print(f'Creating schema {catalog}.{schema}...', end=' ', flush=True)
        try:
            cursor.execute(f'CREATE SCHEMA IF NOT EXISTS {schema}')
            print('Done')
        except Exception as e:
            if 'already exists' in str(e).lower() or 'SchemaAlreadyExistsException' in str(e):
                print('Already exists')
            else:
                print(f'Error: {e}')
                raise
        
        # Use schema
        cursor.execute(f'USE SCHEMA {schema}')
        
    except Exception as e:
        print(f'Error creating catalog/schema: {e}')
        # Databricks doesn't support transactions
        raise
    finally:
        cursor.close()


def create_table_from_csv(conn, csv_file, table_name):
    """Create table based on CSV file schema."""
    csv_path = os.path.join(INPUT_DIR, csv_file)
    
    if not os.path.exists(csv_path):
        print(f'Error: File not found: {csv_path}')
        return False
    
    cursor = conn.cursor()
    
    try:
        # Read CSV to infer schema - read full file to detect mixed types
        print(f'  Reading {csv_file} to infer schema...', end=' ', flush=True)
        df_sample = pd.read_csv(csv_path, nrows=1000)  # Read more rows for better type detection
        
        # Build CREATE TABLE statement
        # Use STRING for all columns to avoid type mismatches (safer for CSV imports)
        columns = []
        for col_name in df_sample.columns:
            columns.append(f'  {col_name} STRING')
        
        create_sql = f'''
CREATE TABLE IF NOT EXISTS {table_name} (
{',\n'.join(columns)}
)
USING DELTA
'''
        
        print(f'  Creating table {table_name}...', end=' ', flush=True)
        cursor.execute(create_sql)
        print('Done')
        return True
        
    except Exception as e:
        print(f'Error: {e}')
        # Databricks doesn't support transactions
        return False
    finally:
        cursor.close()


def upload_data(conn, csv_file, table_name, truncate=False):
    """Upload CSV data to table."""
    csv_path = os.path.join(INPUT_DIR, csv_file)
    
    if not os.path.exists(csv_path):
        print(f'Error: File not found: {csv_path}')
        return False
    
    cursor = conn.cursor()
    
    try:
        if truncate:
            print(f'  Truncating {table_name}...', end=' ', flush=True)
            cursor.execute(f'TRUNCATE TABLE {table_name}')
            print('Done')
        
        # Read CSV - convert all to string to match table schema
        print(f'  Loading {csv_file}...', end=' ', flush=True)
        df = pd.read_csv(csv_path)
        # Convert all columns to string to match STRING table schema
        df = df.astype(str)
        # Replace 'nan' strings with NULL
        df = df.replace('nan', None)
        print(f'Done - {len(df)} rows')
        
        # Insert data in batches
        # Databricks has a limit of 256 parameters per query
        # Calculate batch size based on number of columns
        num_columns = len(df.columns)
        max_params = 256
        batch_size = max(1, max_params // num_columns)  # Ensure at least 1 row per batch
        
        print(f'  Inserting data (batch size: {batch_size} rows)...', end=' ', flush=True)
        values = [tuple(row) for row in df.values]
        columns = ', '.join(df.columns)
        placeholders = ', '.join(['?' for _ in df.columns])
        
        inserted = 0
        for i in range(0, len(values), batch_size):
            batch = values[i:i + batch_size]
            placeholders_batch = ', '.join([f'({placeholders})' for _ in batch])
            query = f'INSERT INTO {table_name} ({columns}) VALUES {placeholders_batch}'
            
            flat_values = [item for sublist in batch for item in sublist]
            cursor.execute(query, flat_values)
            inserted += len(batch)
        
        print(f'Done - {inserted} rows inserted')
        return True
        
    except Exception as e:
        print(f'Error: {e}')
        # Databricks doesn't support transactions
        return False
    finally:
        cursor.close()


def main():
    """Main function."""
    parser = argparse.ArgumentParser(description='Create catalog/schema/tables and upload CSV data')
    parser.add_argument('files', nargs='*', help='CSV files to process (default: all in data/)')
    parser.add_argument('--truncate', action='store_true', help='Truncate tables before inserting')
    parser.add_argument('--skip-create', action='store_true', help='Skip catalog/schema/table creation')
    
    args = parser.parse_args()
    
    # Load configuration
    config = load_config()
    print(f'Connecting to {config["host"]}...')
    
    # Connect to Databricks
    try:
        conn = sql.connect(
            server_hostname=config['host'],
            http_path=f'/sql/1.0/warehouses/{config["warehouse_id"]}',
            access_token=config['token']
        )
    except Exception as e:
        print(f'Connection error: {e}')
        sys.exit(1)
    
    # Create catalog and schema
    if not args.skip_create:
        try:
            create_catalog_schema(conn, catalog='mc', schema='amadeus')
            print()
        except Exception as e:
            print(f'Failed to create catalog/schema: {e}')
            conn.close()
            sys.exit(1)
    
    # Determine files to process
    if args.files:
        files_to_process = args.files
    else:
        files_to_process = [f for f in os.listdir(INPUT_DIR) if f.endswith('.csv')]
    
    # Process each file
    success_count = 0
    for csv_file in files_to_process:
        if csv_file not in DEFAULT_MAPPINGS:
            print(f'Skipping {csv_file} (not in default mappings)')
            continue
        
        table_name = DEFAULT_MAPPINGS[csv_file]
        print(f'\nProcessing {csv_file} -> {table_name}')
        
        # Create table if needed
        if not args.skip_create:
            if not create_table_from_csv(conn, csv_file, table_name):
                continue
        
        # Upload data
        if upload_data(conn, csv_file, table_name, args.truncate):
            success_count += 1
    
    # Close connection
    conn.close()
    
    print(f'\nComplete! {success_count}/{len(files_to_process)} files processed successfully.')


if __name__ == '__main__':
    main()

