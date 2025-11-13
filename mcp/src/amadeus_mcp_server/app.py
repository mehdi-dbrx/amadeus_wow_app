import os
import json
from pathlib import Path
from mcp.server.fastmcp import FastMCP
from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi import Request
from fastapi.middleware.cors import CORSMiddleware
import httpx

# Static files are included in the package
# Use __file__ to find the package directory, which works when installed
STATIC_DIR = Path(__file__).parent / "static"

# Create an MCP server
mcp = FastMCP("Amadeus MCP Server")

# Databricks configuration (loaded from environment)
DATABRICKS_HOST = os.getenv("DATABRICKS_HOST", "")
DATABRICKS_TOKEN = os.getenv("DATABRICKS_TOKEN", "")
SQL_WAREHOUSE_ID = os.getenv("SQL_WAREHOUSE_ID", "")


def escape_sql_string(value: str) -> str:
    """Escape SQL string to prevent injection"""
    if not value:
        return ""
    return value.replace("'", "''").replace("\\", "\\\\")


@mcp.tool()
def query_flights(date: str = None, flight_number: str = None) -> dict:
    """
    Query flight information from Databricks.
    
    Args:
        date: Date in YYYY-MM-DD format (optional)
        flight_number: Optional flight number filter (optional)
    
    Returns:
        Dictionary with flight data
    """
    if not DATABRICKS_HOST or not DATABRICKS_TOKEN:
        return {
            "status": "error",
            "message": "Databricks configuration not set",
            "data": []
        }
    
    try:
        # Build SQL query
        where_clauses = []
        if date:
            escaped_date = escape_sql_string(date)
            where_clauses.append(f"flight_date = '{escaped_date}'")
        if flight_number:
            escaped_flight = escape_sql_string(flight_number)
            where_clauses.append(f"flight_iata = '{escaped_flight}'")
        
        where_clause = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        
        query = f"""
            SELECT 
                flight_iata,
                departure_iata,
                arrival_iata,
                departure_scheduled,
                departure_actual,
                arrival_scheduled,
                arrival_estimated,
                flight_status,
                departure_delay,
                arrival_delay
            FROM mc.amadeus.flights
            {where_clause}
            LIMIT 50
        """
        
        # Make synchronous HTTP request (MCP tools can be sync)
        with httpx.Client(timeout=30.0) as client:
            response = client.post(
                f"{DATABRICKS_HOST}/api/2.0/sql/statements/",
                json={
                    "statement": query,
                    "warehouse_id": SQL_WAREHOUSE_ID
                },
                headers={
                    "Authorization": f"Bearer {DATABRICKS_TOKEN}",
                    "Content-Type": "application/json"
                }
            )
            
            if response.status_code != 200:
                return {
                    "status": "error",
                    "message": f"Databricks API error: {response.status_code}",
                    "data": []
                }
            
            result = response.json()
            
            if result.get("status", {}).get("state") == "FAILED":
                return {
                    "status": "error",
                    "message": f"SQL query failed: {result.get('status', {}).get('error', 'Unknown error')}",
                    "data": []
                }
            
            # Transform SQL results
            flights = result.get("result", {}).get("data_array", [])
            column_names = result.get("manifest", {}).get("schema", {}).get("columns", [])
            
            mapped_flights = []
            for row in flights:
                flight = {}
                for idx, col in enumerate(column_names):
                    flight[col.get("name", f"col_{idx}")] = row[idx]
                mapped_flights.append(flight)
            
            return {
                "status": "success",
                "data": mapped_flights,
                "count": len(mapped_flights)
            }
            
    except Exception as e:
        return {
            "status": "error",
            "message": f"Error querying flights: {str(e)}",
            "data": []
        }


@mcp.tool()
def query_events(date: str = None) -> dict:
    """
    Query events from Databricks.
    
    Args:
        date: Date in YYYY-MM-DD format (optional)
    
    Returns:
        Dictionary with event data
    """
    if not DATABRICKS_HOST or not DATABRICKS_TOKEN:
        return {
            "status": "error",
            "message": "Databricks configuration not set",
            "data": []
        }
    
    try:
        # Build SQL query
        where_clause = ""
        if date:
            escaped_date = escape_sql_string(date)
            where_clause = f"WHERE DATE(date) = '{escaped_date}'"
        
        query = f"""
            SELECT *
            FROM mc.amadeus.events
            {where_clause}
            LIMIT 50
        """
        
        # Make synchronous HTTP request
        with httpx.Client(timeout=30.0) as client:
            response = client.post(
                f"{DATABRICKS_HOST}/api/2.0/sql/statements/",
                json={
                    "statement": query,
                    "warehouse_id": SQL_WAREHOUSE_ID
                },
                headers={
                    "Authorization": f"Bearer {DATABRICKS_TOKEN}",
                    "Content-Type": "application/json"
                }
            )
            
            if response.status_code != 200:
                return {
                    "status": "error",
                    "message": f"Databricks API error: {response.status_code}",
                    "data": []
                }
            
            result = response.json()
            
            if result.get("status", {}).get("state") == "FAILED":
                return {
                    "status": "error",
                    "message": f"SQL query failed: {result.get('status', {}).get('error', 'Unknown error')}",
                    "data": []
                }
            
            # Transform SQL results
            events = result.get("result", {}).get("data_array", [])
            column_names = result.get("manifest", {}).get("schema", {}).get("columns", [])
            
            mapped_events = []
            for row in events:
                event = {}
                for idx, col in enumerate(column_names):
                    event[col.get("name", f"col_{idx}")] = row[idx]
                mapped_events.append(event)
            
            return {
                "status": "success",
                "data": mapped_events,
                "count": len(mapped_events)
            }
            
    except Exception as e:
        return {
            "status": "error",
            "message": f"Error querying events: {str(e)}",
            "data": []
        }


def _execute_mitigation_strategy_base(
    strategy_name: str,
    flight_number: str,
    date: str,
    executed_by: str = "mcp_user"
) -> dict:
    """
    Base function to execute a mitigation strategy.
    Updates the database to mark the strategy as EXECUTED.
    """
    if not DATABRICKS_HOST or not DATABRICKS_TOKEN:
        return {
            "status": "error",
            "message": "Databricks configuration not set"
        }
    
    try:
        query = f"""
            UPDATE mc.amadeus.mitigation
            SET 
                status = 'EXECUTED',
                executed_by = '{escape_sql_string(executed_by)}',
                executed_at = CURRENT_TIMESTAMP()
            WHERE DATE(event_date) = DATE('{escape_sql_string(date)}')
                AND flight_number = '{escape_sql_string(flight_number)}'
                AND strategy = '{escape_sql_string(strategy_name)}'
        """
        
        with httpx.Client(timeout=30.0) as client:
            response = client.post(
                f"{DATABRICKS_HOST}/api/2.0/sql/statements/",
                json={
                    "statement": query,
                    "warehouse_id": SQL_WAREHOUSE_ID
                },
                headers={
                    "Authorization": f"Bearer {DATABRICKS_TOKEN}",
                    "Content-Type": "application/json"
                }
            )
            
            if response.status_code != 200:
                return {
                    "status": "error",
                    "message": f"Databricks API error: {response.status_code}"
                }
            
            result = response.json()
            
            if result.get("status", {}).get("state") == "FAILED":
                return {
                    "status": "error",
                    "message": f"SQL query failed: {result.get('status', {}).get('error', 'Unknown error')}"
                }
            
            return {
                "status": "success",
                "message": f"Mitigation strategy '{strategy_name}' executed for flight {flight_number}"
            }
            
    except Exception as e:
        return {
            "status": "error",
            "message": f"Error executing mitigation strategy: {str(e)}"
        }


@mcp.tool()
def execute_accommodation(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_ACCOMMODATION"
) -> dict:
    """
    Execute the Accommodation mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_ACCOMMODATION")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Accommodation", flight_number, date, executed_by)


@mcp.tool()
def execute_diversion(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_DIVERSION"
) -> dict:
    """
    Execute the Diversion mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_DIVERSION")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Diversion", flight_number, date, executed_by)


@mcp.tool()
def execute_mass_rebooking(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_REBOOK"
) -> dict:
    """
    Execute the Mass Rebooking mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_REBOOK")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Mass Rebooking", flight_number, date, executed_by)


@mcp.tool()
def execute_passenger_standby(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_STANDBY"
) -> dict:
    """
    Execute the Passenger Standby mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_STANDBY")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Passenger Standby", flight_number, date, executed_by)


@mcp.tool()
def execute_smart_re_routing(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_ROUTING"
) -> dict:
    """
    Execute the Smart Re-routing mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_ROUTING")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Smart Re-routing", flight_number, date, executed_by)


@mcp.tool()
def execute_strategic_compensation(
    flight_number: str,
    date: str,
    executed_by: str = "MPC_COMPENSATE"
) -> dict:
    """
    Execute the Strategic Compensation mitigation strategy for a flight.
    
    Args:
        flight_number: Flight number (required)
        date: Event date in YYYY-MM-DD format (required)
        executed_by: User/entity executing the strategy (optional, default: "MPC_COMPENSATE")
    
    Returns:
        Dictionary with execution status
    """
    return _execute_mitigation_strategy_base("Strategic Compensation", flight_number, date, executed_by)


# Create streamable HTTP app for Databricks Apps
mcp_app = mcp.streamable_http_app()

# Create FastAPI app
app = FastAPI(
    lifespan=lambda _: mcp.session_manager.run(),
)

# Add CORS middleware to allow requests from Express backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Add health and root endpoints BEFORE mounting MCP app
@app.get("/health", include_in_schema=False)
async def health():
    return {"status": "healthy"}

@app.get("/", include_in_schema=False)
async def serve_index():
    """Serve the UI page"""
    index_path = STATIC_DIR / "index.html"
    if not index_path.exists():
        return JSONResponse(
            status_code=500,
            content={"error": f"Static file not found at {index_path}", "static_dir": str(STATIC_DIR)}
        )
    return FileResponse(index_path)

@app.get("/api/tools", include_in_schema=False)
async def get_tools():
    """API endpoint to get available MCP tools"""
    try:
        # Get tools from MCP server - FastMCP stores tools internally
        tools_list = []
        
        # Access tools from the MCP server's internal registry
        if hasattr(mcp, '_tools'):
            for tool_name, tool_info in mcp._tools.items():
                tools_list.append({
                    "name": tool_name,
                    "description": tool_info.get('description', '') if isinstance(tool_info, dict) else (getattr(tool_info, 'description', '') if hasattr(tool_info, 'description') else ''),
                    "inputSchema": tool_info.get('inputSchema') if isinstance(tool_info, dict) else (getattr(tool_info, 'inputSchema', None) if hasattr(tool_info, 'inputSchema') else None),
                })
        else:
            # Fallback: manually list our registered tools
            tools_list = [
                {
                    "name": "query_flights",
                    "description": "Query flight information from Databricks.\n\nArgs:\n    date: Date in YYYY-MM-DD format (optional)\n    flight_number: Optional flight number filter (optional)\n\nReturns:\n    Dictionary with flight data",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "date": {
                                "type": "string",
                                "description": "Date in YYYY-MM-DD format",
                                "default": None
                            },
                            "flight_number": {
                                "type": "string",
                                "description": "Optional flight number filter",
                                "default": None
                            }
                        }
                    }
                },
                {
                    "name": "query_events",
                    "description": "Query events from Databricks.\n\nArgs:\n    date: Date in YYYY-MM-DD format (optional)\n\nReturns:\n    Dictionary with event data",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "date": {
                                "type": "string",
                                "description": "Date in YYYY-MM-DD format",
                                "default": None
                            }
                        }
                    }
                },
                {
                    "name": "execute_accommodation",
                    "description": "Execute the Accommodation mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                },
                {
                    "name": "execute_diversion",
                    "description": "Execute the Diversion mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                },
                {
                    "name": "execute_mass_rebooking",
                    "description": "Execute the Mass Rebooking mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                },
                {
                    "name": "execute_passenger_standby",
                    "description": "Execute the Passenger Standby mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                },
                {
                    "name": "execute_smart_re_routing",
                    "description": "Execute the Smart Re-routing mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                },
                {
                    "name": "execute_strategic_compensation",
                    "description": "Execute the Strategic Compensation mitigation strategy for a flight",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "flight_number": {"type": "string"},
                            "date": {"type": "string"},
                            "executed_by": {"type": "string", "default": "mcp_user"}
                        }
                    }
                }
            ]
        
        return JSONResponse(content={"tools": tools_list})
    except Exception as e:
        import traceback
        return JSONResponse(
            status_code=500,
            content={"error": f"Failed to fetch tools: {str(e)}", "traceback": traceback.format_exc()}
        )

# REST endpoints to wrap MCP tools for easier HTTP access
@app.post("/api/execute/{strategy}", include_in_schema=False)
async def execute_strategy_rest(strategy: str, request: Request):
    """REST endpoint to execute mitigation strategies"""
    try:
        body = await request.json()
        flight_number = body.get("flight_number")
        date = body.get("date")
        
        if not flight_number or not date:
            return JSONResponse(
                status_code=400,
                content={"error": "flight_number and date are required"}
            )
        
        # Map strategy names to MCP function names
        strategy_map = {
            "accommodation": execute_accommodation,
            "diversion": execute_diversion,
            "mass_rebooking": execute_mass_rebooking,
            "passenger_standby": execute_passenger_standby,
            "smart_re_routing": execute_smart_re_routing,
            "strategic_compensation": execute_strategic_compensation,
            # Also support full names
            "Accommodation": execute_accommodation,
            "Diversion": execute_diversion,
            "Mass Rebooking": execute_mass_rebooking,
            "Passenger Standby": execute_passenger_standby,
            "Smart Re-routing": execute_smart_re_routing,
            "Strategic Compensation": execute_strategic_compensation,
        }
        
        # Normalize strategy name
        strategy_normalized = strategy.lower().replace("-", "_").replace(" ", "_")
        
        # Try to find matching function
        mcp_function = None
        if strategy_normalized in strategy_map:
            mcp_function = strategy_map[strategy_normalized]
        elif strategy in strategy_map:
            mcp_function = strategy_map[strategy]
        else:
            return JSONResponse(
                status_code=400,
                content={"error": f"Unknown strategy: {strategy}. Available: {list(strategy_map.keys())}"}
            )
        
        # Call the MCP tool function
        result = mcp_function(flight_number, date)
        return JSONResponse(content=result)
        
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": f"Failed to execute strategy: {str(e)}"}
        )

# Mount MCP app (it handles /mcp/ endpoint internally)
app.mount("/mcp", mcp_app)

