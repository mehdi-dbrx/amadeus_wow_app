# Amadeus MCP Server

A Model Context Protocol (MCP) server for querying Amadeus flight and event data from Databricks.

## Overview

This MCP server provides tools for interacting with Databricks data sources:
- `query_flights` - Query flight information
- `query_events` - Query event data

## Local Development

### Prerequisites

- Python 3.11+
- `uv` package manager

Install `uv` if you don't have it:
```bash
pip install uv
```

### Setup

1. **Install dependencies:**
```bash
uv sync
```

2. **Configure environment:**
```bash
cp app.yaml.template app.yaml
# Edit app.yaml with your Databricks credentials
```

3. **Run locally:**
```bash
export PORT=9000 HOST=0.0.0.0 DATABRICKS_HOST="..." DATABRICKS_TOKEN="..." SQL_WAREHOUSE_ID="..."
uv run amadeus-mcp-server
```

Or use the script:
```bash
uv run amadeus-mcp-server
```

The server will start on `http://localhost:9000`

### Testing

**Health check:**
```bash
curl http://localhost:9000/health
```

**List all tools and their descriptions (recommended):**
```bash
uv run python test_local.py
```

This will:
- Connect to the MCP server using proper MCP protocol
- Initialize the session
- List all available tools with descriptions
- Show input parameters and schemas
- Display full JSON schemas

**Manual MCP client testing:**

You can also use the MCP client library directly in Python:

```python
import asyncio
from mcp.client.streamable_http import streamablehttp_client as connect
from mcp import ClientSession

async def test():
    async with connect("http://localhost:9000/mcp", auth=None) as (read, write, _):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools = await session.list_tools()
            for tool in tools.tools:
                print(f"{tool.name}: {tool.description}")

asyncio.run(test())
```

## Deployment to Databricks Apps

The server is structured to be deployable to Databricks Apps using the same pattern as the root app:

1. **Using Databricks CLI:**
   ```bash
   databricks apps create amadeus-mcp-server
   databricks apps deploy amadeus-mcp-server --source-code-path /path/to/mcp
   ```

2. **Using Databricks Bundle CLI:**
   ```bash
   uv build --wheel
   databricks bundle deploy
   databricks bundle run amadeus-mcp-server
   ```

## Architecture

- **Port:** 9000 (configurable via PORT env var)
- **Host:** 0.0.0.0 (configurable via HOST env var)
- **Framework:** FastAPI with FastMCP
- **Protocol:** MCP (Model Context Protocol) via streamable HTTP transport

## Available Tools

### query_flights
Query flight information from Databricks.

**Parameters:**
- `date` (string, optional): Date in YYYY-MM-DD format
- `flight_number` (string, optional): Filter by flight number

### query_events
Query events from Databricks.

**Parameters:**
- `date` (string, optional): Date in YYYY-MM-DD format
