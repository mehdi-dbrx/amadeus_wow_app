import os
import uvicorn


def main():
    port = int(os.getenv("PORT", "8001"))  # Use 8001 to avoid conflict with main app on 8000
    host = os.getenv("HOST", "0.0.0.0")
    
    print(f"Starting Amadeus MCP Server on {host}:{port}")
    print(f"Health check: http://{host}:{port}/health")
    print(f"MCP endpoint: http://{host}:{port}/mcp/")
    
    uvicorn.run(
        "amadeus_mcp_server.app:app",  # import path to your `app`
        host=host,
        port=port,
        reload=True,  # optional
    )


if __name__ == "__main__":
    main()

