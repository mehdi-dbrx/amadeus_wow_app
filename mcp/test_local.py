#!/usr/bin/env python3
"""
Test script to connect to local MCP server and list tools
Based on demo.ipynb pattern
"""
import asyncio
import json
from mcp.client.streamable_http import streamablehttp_client as connect
from mcp import ClientSession
import logging

# Reduce logging noise
logging.getLogger('mcp.client.streamable_http').setLevel(logging.ERROR)

# Local MCP server URL
MCP_SERVER_URL = "http://localhost:9000/mcp"

async def test_local_mcp_server():
    """Connect to local MCP server and list tools"""
    
    print(f"Connecting to MCP server at: {MCP_SERVER_URL}\n")
    
    try:
        # Connect to streamable HTTP MCP server
        # For local testing without auth, we can pass None or a simple auth handler
        async with connect(MCP_SERVER_URL, auth=None) as (
            read_stream,
            write_stream,
            _,
        ):
            async with ClientSession(read_stream, write_stream) as session:
                # Initialize the session
                print("Initializing MCP session...")
                await session.initialize()
                print("✓ Session initialized\n")
                
                # List available tools
                print("Fetching available tools...")
                tools_result = await session.list_tools()
                tools = tools_result.tools
                
                print(f"✓ Found {len(tools)} tool(s):\n")
                print("=" * 60)
                
                # Display each tool with details
                for i, tool in enumerate(tools, 1):
                    print(f"\nTool {i}: {tool.name}")
                    print(f"  Description: {tool.description}")
                    
                    # Input schema
                    if tool.inputSchema and 'properties' in tool.inputSchema:
                        print("  Input Parameters:")
                        for param, details in tool.inputSchema['properties'].items():
                            param_type = details.get('type', 'unknown')
                            param_desc = details.get('description', '')
                            required = ' (required)' if param in tool.inputSchema.get('required', []) else ' (optional)'
                            print(f"    - {param}: {param_type}{required}")
                            if param_desc:
                                print(f"      {param_desc}")
                    
                    print()
                
                print("=" * 60)
                
                # Pretty print full tool schemas as JSON
                print("\nFull Tool Schemas (JSON):")
                print(json.dumps([tool.__dict__ for tool in tools], indent=2, default=str))
                
                return session, tools
                
    except Exception as e:
        print(f"❌ Error connecting to MCP server: {e}")
        print("\nMake sure the server is running:")
        print("  cd mcp")
        print("  export PORT=9000 HOST=0.0.0.0 DATABRICKS_HOST='...' DATABRICKS_TOKEN='...' SQL_WAREHOUSE_ID='...'")
        print("  uv run amadeus-mcp-server")
        raise

if __name__ == "__main__":
    print("MCP Server Local Test")
    print("=" * 60)
    print()
    
    try:
        session, tools = asyncio.run(test_local_mcp_server())
        print("\n✓ Test completed successfully!")
    except Exception as e:
        print(f"\n✗ Test failed: {e}")
        exit(1)

