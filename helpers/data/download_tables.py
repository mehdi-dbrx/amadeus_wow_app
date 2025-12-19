#!/usr/bin/env python3
"""
Download tables from Databricks SQL Warehouse to CSV files.

Usage:
    python download_tables.py [table1] [table2] ...
    
If no tables specified, downloads all main tables:
    - mc.amadeus.flights
    - mc.amadeus.events
    - mc.amadeus.airports
    - mc.amadeus.iata
    - mc.amadeus.impact
    - mc.amadeus.mitigation
    - mc.amadeus.weather
"""

import sys
import os
from databricks import sql
import pandas as pd

# Default tables to download
DEFAULT_TABLES = [
    ('mc.amadeus.flights', 'flights'),
    ('mc.amadeus.events', 'events'),
    ('mc.amadeus.airports', 'airports'),
    ('mc.amadeus.iata', 'iata'),
    ('mc.amadeus.impact', 'impact'),
    ('mc.amadeus.mitigation', 'mitigation'),
    ('mc.amadeus.weather', 'weather'),
]

# Connection parameters (from app.yaml)
# These should be set via environment variables or loaded from config file
DATABRICKS_HOST = os.getenv('DATABRICKS_HOST', '')
SQL_WAREHOUSE_ID = os.getenv('SQL_WAREHOUSE_ID', '')
DATABRICKS_TOKEN = os.getenv('DATABRICKS_TOKEN', '')

# Output directory
OUTPUT_DIR = 'data'


def download_table(conn, table_name, filename):
    """Download a single table to CSV."""
    print(f'Downloading {table_name}...', end=' ', flush=True)
    try:
        df = pd.read_sql(f'SELECT * FROM {table_name}', conn)
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        output_path = os.path.join(OUTPUT_DIR, f'{filename}.csv')
        df.to_csv(output_path, index=False)
        print(f'Done - {len(df)} rows saved to {output_path}')
        return True
    except Exception as e:
        print(f'Error: {e}')
        return False


def main():
    """Main function to download tables."""
    # Parse command line arguments
    if len(sys.argv) > 1:
        # Custom tables specified
        tables = []
        for arg in sys.argv[1:]:
            # Assume format: catalog.schema.table or just table name
            if '.' in arg:
                # Full table name provided
                filename = arg.split('.')[-1]  # Use last part as filename
                tables.append((arg, filename))
            else:
                # Just table name, assume mc.amadeus schema
                tables.append((f'mc.amadeus.{arg}', arg))
    else:
        # Use default tables
        tables = DEFAULT_TABLES
    
    # Connect to Databricks
    print(f'Connecting to {DATABRICKS_HOST}...')
    try:
        conn = sql.connect(
            server_hostname=DATABRICKS_HOST.replace('https://', '').replace('http://', ''),
            http_path=f'/sql/1.0/warehouses/{SQL_WAREHOUSE_ID}',
            access_token=DATABRICKS_TOKEN
        )
    except Exception as e:
        print(f'Connection error: {e}')
        sys.exit(1)
    
    # Download tables
    success_count = 0
    for table_name, filename in tables:
        if download_table(conn, table_name, filename):
            success_count += 1
    
    # Close connection
    conn.close()
    
    print(f'\nAll downloads complete! {success_count}/{len(tables)} tables downloaded successfully.')


if __name__ == '__main__':
    main()

