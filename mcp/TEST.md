# Testing the MCP Server

## Server Status

The MCP server is running on **port 9000** (separate from root app on port 8000).

**Endpoints:**
- Health: `http://localhost:9000/health`
- Root: `http://localhost:9000/`
- MCP: `http://localhost:9000/mcp/` (note trailing slash)

## Important Note

The server uses **Streamable HTTP** transport which requires proper MCP client handling. Simple `curl` commands won't work directly because:

1. Streamable HTTP requires session management
2. Client must accept both `application/json` and `text/event-stream`
3. Proper MCP protocol initialization is needed

## Testing Options

### Option 1: Use MCP Client Library

Use an MCP client that supports streamable HTTP transport:

```python
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

# Use proper MCP client library
```

### Option 2: Test via Databricks Apps

Once deployed to Databricks Apps, you can connect using:
- URL: `https://your-app-url.databricksapps.com/mcp/`
- Bearer token authentication
- Proper MCP client

### Option 3: Verify Server is Running

Check that the server is running:
```bash
curl http://localhost:9000/health
# Should return: {"status":"healthy"}
```

## Server Configuration

The server is configured via environment variables:
- `PORT` (default: 9000)
- `HOST` (default: 0.0.0.0)
- `DATABRICKS_HOST`
- `DATABRICKS_TOKEN`
- `SQL_WAREHOUSE_ID`

## Available Tools

The server exposes two tools:
1. `query_flights` - Query flight data from Databricks
2. `query_events` - Query event data from Databricks

These tools are properly registered with the MCP server using the `@mcp.tool()` decorator.

