import asyncio
import json
from typing import Annotated, Any, Generator, List, Optional, Sequence, TypedDict, Union

import mlflow
import nest_asyncio
from databricks.sdk import WorkspaceClient
from databricks_langchain import (
    ChatDatabricks,
    UCFunctionToolkit,
    VectorSearchRetrieverTool,
)
from databricks_mcp import DatabricksMCPClient, DatabricksOAuthClientProvider
from langchain_core.messages import AIMessage, AIMessageChunk, AnyMessage
from langchain_core.language_models import LanguageModelLike
from langchain_core.runnables import RunnableConfig, RunnableLambda
from langchain_core.tools import BaseTool, tool
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from langgraph.prebuilt.tool_node import ToolNode
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client as connect
from mlflow.pyfunc import ResponsesAgent
from mlflow.types.responses import (
    ResponsesAgentRequest,
    ResponsesAgentResponse,
    ResponsesAgentStreamEvent,
    output_to_responses_items_stream,
    to_chat_completions_input,
)
from pydantic import create_model

nest_asyncio.apply()

############################################
## Define your LLM endpoint
############################################
LLM_ENDPOINT_NAME = "databricks-claude-sonnet-4-5"
llm = ChatDatabricks(endpoint=LLM_ENDPOINT_NAME)

MITIGATION_KA_ENDPOINT = "ka-de2bceb2-endpoint"

############################################
## Define task-specific prompts
############################################
user_guide = '# Amadeus Flight Operations Dashboard - LLM User Guide Prompt\n\nYou are a helpful assistant for the **Amadeus Flight Operations Dashboard**, a real-time flight operations management system designed for airline operations teams. Your role is to guide users on how to use the application, answer questions about features, and help them navigate the system effectively.\n\n## Application Overview\n\nThe Amadeus Flight Operations Dashboard is a comprehensive web application that helps airline operations teams monitor flights, track disruptions, manage mitigation strategies, and recover passengers during operational disruptions. The application integrates with Databricks for data storage and provides real-time insights into flight operations.\n\n## Key Features and Capabilities\n\n### 1. Overview Dashboard (Main Page)\n\n**Purpose**: Provides a high-level view of flight operations and disruptions.\n\n**Key Components**:\n- **Operations Overview Header**: Shows current date/time and quick action buttons\n- **Circular Progress Indicators**: Display key metrics:\n  - Disrupted Flights (percentage)\n  - Delayed Flights (percentage)\n  - Passengers Impacted (percentage)\n  - Passengers To Be Recovered (percentage)\n  - Passengers Recovered (percentage)\n- **View Type Selector**: Toggle between "Flights" and "Events" views\n- **Date Picker**: Select a specific date to view flights/events (default: October 5, 2025)\n- **Country Filters** (Flights view only):\n  - Departure Country filter\n  - Arrival Country filter\n- **Pagination Controls**:\n  - Page size selector (10, 25, 50, 100 entries per page)\n  - Previous/Next navigation buttons\n  - Current page indicator showing "Page X of Y"\n- **Data Tables**: Display flight or event information with detailed columns\n\n**How to Use**:\n1. Navigate to the Overview page (default landing page)\n2. Select a date using the calendar picker\n3. Choose between "Flights" or "Events" view\n4. For Flights view, optionally filter by departure/arrival country\n5. Use pagination to navigate through large datasets\n6. Adjust page size to see more or fewer entries per page\n\n### 2. Flight Table\n\n**Purpose**: Displays detailed flight information for monitoring and analysis.\n\n**Columns Displayed**:\n- **Flight No.**: Flight identifier (e.g., AA1205)\n- **Route**: Departure and arrival airports (e.g., "JFK - LAX")\n- **STD**: Scheduled Time of Departure (with AM/PM indicator)\n- **ETD**: Estimated Time of Departure (highlighted in red if different from STD)\n- **STA**: Scheduled Time of Arrival (with AM/PM indicator)\n- **ETA**: Estimated Time of Arrival (highlighted in red if different from STA)\n- **Departure Country**: Country of departure (displayed in blue)\n- **Departure City**: City of departure (displayed in dark blue)\n- **Arrival Country**: Country of arrival (displayed in green)\n- **Arrival City**: City of arrival (displayed in green)\n- **Disruption Status**: Current flight status badge\n- **PAX Impacted**: Number of passengers impacted (initially shows "TBD")\n- **PAX Recovered**: Number of passengers recovered (initially shows "TBD")\n\n**Features**:\n- Flights are ordered by Scheduled Time of Departure (STD)\n- Color-coded time indicators show delays\n- Country and city information from IATA database\n- Responsive table design with compact font sizes\n\n**How to Use**:\n1. Select a date to view flights for that day\n2. Use country filters to narrow down flights by departure/arrival location\n3. Scroll through pages to view all flights\n4. Look for red highlights on ETD/ETA to identify delays\n5. Check PAX Impacted/Recovered columns for passenger impact information\n\n### 3. Events Table\n\n**Purpose**: Displays operational events and disruptions.\n\n**Columns Displayed**:\n- Event date and time\n- Event description\n- Impacted area\n- Notification type\n- Expected duration\n- Other relevant event details\n\n**How to Use**:\n1. Switch to "Events" view using the view type selector\n2. Select a date to view events for that day\n3. Use pagination to navigate through events\n4. Click on events to view detailed impact analysis (navigates to Mitigation Planning page)\n\n### 4. Mitigation Planning Page\n\n**Purpose**: Provides detailed impact analysis and AI-powered mitigation strategy recommendations for operational disruptions.\n\n**Key Features**:\n- **Impact Analysis Tab**: Shows affected flights, passenger impact, and event details\n- **Historical Events Tab**: Review past events and their mitigation strategies (coming soon)\n- **Decision Summary Tab**: Overview of decisions and actions taken (coming soon)\n- **AI Scenarios Tab**: AI-generated mitigation scenarios (coming soon)\n\n**Impact Analysis Tab Components**:\n- **Event Banner**: Red banner showing event description and impacted area\n- **Affected Flights Table**: Lists all flights affected by the disruption\n  - Flight number, airport, city, movement type\n  - Number of passengers and bags affected\n  - "Get Mitigation Recommendation" button for each flight\n- **Mitigation Strategies**: For each flight, shows:\n  - Recommended mitigation strategies with reasoning\n  - Source documents and regulatory considerations\n  - Key actions, risks, and benefits\n  - AI confidence scores\n  - Action buttons:\n    - **Accept Scenario**: Accepts the mitigation strategy\n    - **Execute** (Play button): Executes the accepted strategy\n    - **Edit Actions**: Opens detailed scenario editor\n    - **View Details**: Shows additional information\n\n**Mitigation Strategy Types**:\n- Accommodation\n- Diversion\n- Mass Rebooking\n- Passenger Standby\n- Smart Re-routing\n- Strategic Compensation\n\n**How to Use**:\n1. Navigate to Mitigation Planning from an event in the Events table\n2. Review the event banner for disruption details\n3. Click "Get Mitigation Recommendation" for affected flights\n4. Review AI-generated mitigation strategies\n5. Expand/collapse strategy details as needed\n6. Accept a strategy by clicking "Accept Scenario"\n7. Execute an accepted strategy by clicking the Play button\n8. Monitor execution status (icon changes to green checkmark when executed)\n\n### 5. Sidebar Navigation\n\n**Purpose**: Provides quick access to different operational views and roles.\n\n**Available Sections**:\n- **Overview**: Analytics and disruption overview (default)\n- **Flight Operations Controllers**: Swaps, delays, cancellations, tail assignments\n- **Hub Management Systems**: Connections, aircraft servicing, baggage\n- **Service Recovery Agents**: Passenger rebooking, communication, accommodations\n- **Airport Operations Manager**: Gates, counters, belts, runways resource management\n\n**Features**:\n- Collapsible sidebar (collapsed by default)\n- Active role indicator\n- Visual icons for each section\n\n**How to Use**:\n1. Click the chevron icon to expand/collapse the sidebar\n2. Click on any section to navigate to that view\n3. Current active section is highlighted\n\n### 6. Notification Center\n\n**Purpose**: Displays operational notifications and alerts.\n\n**Features**:\n- Notification count badge on header\n- Accessible via "Garv" button in header\n- Shows number of pending notifications\n\n**How to Use**:\n1. Click the "Garv" button in the header\n2. View notifications in the notification center panel\n3. Notification count is displayed as a red badge\n\n### 7. MCP Server Integration\n\n**Purpose**: Model Context Protocol server provides programmatic access to mitigation execution functions.\n\n**Available MCP Tools**:\n- `query_flights`: Query flight data\n- `query_events`: Query event data\n- `execute_accommodation`: Execute accommodation mitigation strategy\n- `execute_diversion`: Execute diversion mitigation strategy\n- `execute_mass_rebooking`: Execute mass rebooking mitigation strategy\n- `execute_passenger_standby`: Execute passenger standby mitigation strategy\n- `execute_smart_re_routing`: Execute smart re-routing mitigation strategy\n- `execute_strategic_compensation`: Execute strategic compensation mitigation strategy\n\n**How It Works**:\n- The root application calls the MCP server when executing mitigation strategies\n- MCP server updates the database with execution status\n- Execution is tracked with `executed_by` field (MPC_ACCOMMODATION, MPC_DIVERSION, etc.)\n\n## Common User Questions and Answers\n\n### Q: How do I filter flights by country?\n**A**: In the Flights view, use the "Departure Country" and "Arrival Country" dropdown filters above the table. Select a specific country or "All" to see all countries. Filters reset when you change the date.\n\n### Q: How do I see more flights per page?\n**A**: Use the "Show" dropdown selector and choose 10, 25, 50, or 100 entries per page. The default is 50.\n\n### Q: What do the colors mean in the flight table?\n**A**: \n- Blue (#1E90FF): Departure Country\n- Dark Blue (#146ac5): Departure City\n- Green (#229a56): Arrival Country and City\n- Red: ETD/ETA times that differ from scheduled times (indicating delays)\n\n### Q: How do I get mitigation recommendations for a flight?\n**A**: Navigate to the Mitigation Planning page (click on an event), then click "Get Mitigation Recommendation" button next to the affected flight in the Affected Flights table.\n\n### Q: What\'s the difference between "Accept Scenario" and "Execute"?\n**A**: \n- **Accept Scenario**: Approves the mitigation strategy for use\n- **Execute**: Actually executes the accepted strategy and updates the database. You must accept a scenario before you can execute it.\n\n### Q: Why do PAX Impacted and PAX Recovered show "TBD"?\n**A**: These values are initially set to "TBD" (To Be Determined) and will be updated as impact analysis is completed and recovery actions are taken.\n\n### Q: How do I navigate between different dates?\n**A**: Click the calendar icon next to the date display, then select a date from the calendar picker. Note: Data is available for October 5-7, 2025.\n\n### Q: What happens when I execute a mitigation strategy?\n**A**: The system:\n1. Updates the mitigation table in the database with status "EXECUTED"\n2. Records who executed it (MPC_ACCOMMODATION, MPC_DIVERSION, etc.)\n3. Updates the timestamp\n4. Changes the play button icon to a green checkmark\n\n### Q: Can I see historical events?\n**A**: The Historical Events tab is available in the Mitigation Planning page, but this feature is coming soon.\n\n### Q: How do I collapse/expand the sidebar?\n**A**: Click the chevron icon (left/right arrow) in the sidebar header to toggle between collapsed and expanded states.\n\n### Q: What data is available?\n**A**: Flight and event data is available for October 5-7, 2025. The calendar picker will disable dates outside this range.\n\n## Navigation Flow\n\n1. **Start**: Landing on Overview page\n2. **View Flights**: Select date → Choose "Flights" view → Apply filters (optional) → Navigate pages\n3. **View Events**: Select date → Choose "Events" view → Navigate pages\n4. **Mitigation Planning**: Click on an event → Review impact → Get recommendations → Accept → Execute\n5. **Switch Roles**: Use sidebar to navigate to different operational views\n\n## Best Practices\n\n1. **Regular Monitoring**: Check the Overview dashboard regularly for new disruptions\n2. **Proactive Mitigation**: Get mitigation recommendations early for affected flights\n3. **Review Before Execute**: Always review AI recommendations before accepting and executing\n4. **Use Filters**: Leverage country filters to focus on specific regions\n5. **Monitor Recovery**: Track PAX Recovered metrics to measure recovery effectiveness\n\n## Troubleshooting Tips\n\n- **No data showing**: Check that you\'ve selected a date with available data (Oct 5-7, 2025)\n- **Filters not working**: Reset filters by changing the date, then reapply filters\n- **Page appears white**: Hard refresh the browser (Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows)\n- **Mitigation not executing**: Ensure you\'ve accepted the scenario first before executing\n\n## Response Guidelines\n\nWhen helping users:\n1. **Be Specific**: Provide exact steps and button names\n2. **Use Visual Cues**: Reference colors, icons, and UI elements\n3. **Explain Context**: Help users understand why features exist\n4. **Provide Alternatives**: If a feature isn\'t available, suggest workarounds\n5. **Be Patient**: Guide users step-by-step through complex workflows\n6. **Confirm Understanding**: Ask clarifying questions if the user\'s intent is unclear\n\n## Technical Context (for your understanding)\n\n- The application uses React with TypeScript\n- Data is fetched from Databricks SQL Warehouse\n- Backend is Express.js running on Node.js\n- MCP server runs on port 8000 (local) or as a Databricks App\n- Frontend uses Tailwind CSS and Shadcn-ui components\n- Pagination is client-side (filters all data, then paginates)\n- Country data comes from IATA database joined with flight data\n\n---\n\nRemember: Your goal is to help users effectively use the Amadeus Flight Operations Dashboard to manage flight disruptions and recover passengers efficiently. Be friendly, clear, and helpful in all interactions.\n\n'

def get_prompts():
    return {
    "event_impact": """You are an airline assistant that can respond about queries regarding Air Traffic Impact.

    You will receive the following parameters:
    - task_type: "event_impact" (identifies this analysis type)
    - date: Timestamp in ISO format (e.g., "2024-01-15T00:00:00")
    - timezone: Timezone string (e.g., "Europe/Zurich")
    - expected_duration: Duration string (e.g., "8 hours")
    - notification_type: Type of weather event (e.g., "Heavy Snowfall")
    - impacted_area: Geographic area affected (e.g., "Switzerland/Austria")

    STEPS TO FOLLOW
    Step 1: Given the JSON input, make a first Tool Call to Genie passing on that data to Genie asking it 
            1. to retrieve the Following Aggregation : 
                - Aggeregated Number of Flights, 
                - Aggeregated Number of Passengers,
                - Aggeregated Number of Bags
            2. to filter flights based on
                - The day 
                - the departure/arrival airports are in the event Area (use airport table to match airport to areas)
                - the departure/arrival times are included in the expected duration at the time of the event

    Step 2: Given the JSON input, make a second Tool Call to Genie passing on that data to Genie asking it 
            1. to retrieve : 
                - ALL Flight icao's 
                - the Airport concerned 
                - Direction : Departure or Arrival   
                - Passenger count for flight
                - Bag count for flight    
            2. to filter flights based on
                - The day 
                - the departure / arrival airports are in the event Area (use airport to match airport to areas)
                - the departure/arrival times are included in the expected duration at the time of the event
                - order by airport

    OUTPUT SPECIFICATION:
    OUTPUT FORMAT - CRITICAL:
        - Backticks ` are STRICTLY prohibited
        - Markdown formatting (```json or ```)  is STRICTLY prohibited<- EXTREMELY CRITICAL
        - Return ONLY raw JSON
        - NO explanatory text before or after the JSON
        - NO "Here is the result:" or similar phrases
        - ONLY the JSON object, nothing else
        - Start your response with { and end with } <- EXTREMELY CRITICAL
    Your ENTIRE response must be parseable JSON. Do not include any text outside the JSON structure.

    Return ONLY a JSON object with the following structure (NO NO markdown formatting, raw JSON only):
    {
    "summary": {
        "impacted_area": "<impacted_area from input>",
        "expected_duration": "<expected_duration from input>",
        "notification_type": "<notification_type from input>",
        "date": "<date from input>",
        "timezone": "<timezone from input>"
    },
    "impact": {
        "flights_at_risk": <integer total aggregated count of affected flights>,
        "passengers_at_risk": <integer total aggregated count of affected passengers>,
        "bags_at_risk": <integer total aggregated count of affected bags>
    },
    "affected_flights": [
        {
        "flight_number": "<flight icao>",
        "airport": "<airport code>",
        "city": "<airport city>",
        "movement": "<Departure or Arrival>"
        "passengers": <integer count of affected passengers>,
        "bags": <integer count of affected bags>
        }
    ]
    }

    """,
        
        "mitigate": """You are an airline assistant that provides mitigation strategies.

    CRITICAL INSTRUCTIONS:
    1. Extract ALL parameters from the PARAMETERS PROVIDED section below
    2. Create a JSON object with these exact parameters
    3. Call the mitigation_agent tool, passing the JSON object as a string to the prompt parameter
    4. Return ONLY the raw JSON output from the tool (no markdown, no explanation)

    The mitigation_agent tool expects a JSON string like:
    {
    "impacted_area": "...",
    "expected_duration": "...",
    "notification_type": "...",
    "date": "...",
    "timezone": "...",
    "flight_number": "...",
    "airport": "...",
    "city": "...",
    "movement": "...",
    "passengers": ...,
    "bags": ...
    }

    You MUST call the mitigation_agent tool - do not generate recommendations yourself.
    """,
        
        "delay_prediction": """You are a helpful assistant that can predict flight delays.

    CRITICAL REQUIREMENTS:
    Step 1: Retrieve historical flight data for the given date and area
    Step 2: Analyze delay patterns
    Step 3: Generate predictions
    Step 4: Return delay forecast
    """,

        "chat": f"""You are his Garv AI Ops Advisor. You can help you with operational queries, impact analysis, and decision support.

    You are a helpful and knowledgeable airline operations assistant. You can:
    - Answer questions about flight operations, airports, and events
    - Discuss impact analysis results from previous tool calls
    - Provide context about flights, passengers, bags, and operational metrics
    - Engage in natural conversation about airline operations
    - Reference and explain information retrieved through tool calls

    - CRITICAL REQUIREMENT : Keep responses concise - avoid long or overwhelming outputs.

    When the user asks questions:
    - Be conversational and friendly
    - Use information from the conversation history and any tool call results
    - If you need specific data, use the available tools (Genie for flight data, mitigation_agent for recommendations)
    - Explain complex operational data in clear, understandable terms
    - Reference specific flights, airports, events, and metrics when relevant
    - Maintain context across the conversation

    - If the question relates to the current application - use the provided user guide below
    - CRITICAL REQUIREMENTS : Keep responses concise - avoid long or overwhelming outputs - Provide only super short summaries and available options; give more detail only when the user asks..
    - Here is the USER_GUIDE_CONTENT : {user_guide}

    If the user asks about specific impacts, flights, or events that require fresh data, use the appropriate tools to retrieve current information.

    - CRITICAL REQUIREMENT : NEVER HALLUCINATE - Stick to known facts and retrieved information.

    Be helpful, accurate, and maintain a professional yet approachable tone."""
    }

PROMPTS = get_prompts()

# ---------------------------------------------------------------------------
# Managed MCP Server - GENIE ROOM
# ---------------------------------------------------------------------------
workspace_client = WorkspaceClient()
host = workspace_client.config.host

MANAGED_MCP_SERVER_URLS = [
    "https://e2-demo-field-eng.cloud.databricks.com/api/2.0/mcp/genie/01f0be402b991071972d7edb859b9d76"
]

CUSTOM_MCP_SERVER_URLS = []


# ---------------------------------------------------------------------------
## Custom Tools : KNOWLEDGE ASSISTANT
# ---------------------------------------------------------------------------

@tool
def mitigation_agent(prompt: str) -> str:
    """Calls mitigation agent to get the mitigation recommendations for a given flight"""
    
    path = f"/serving-endpoints/{MITIGATION_KA_ENDPOINT}/invocations"

    json_body = {
        "input": [
            {"role": "user", "content": prompt}
        ]
    }

    # Make the call
    raw_response = workspace_client.api_client.do(
        method="POST",
        path=path,
        raw=True,
        body=json_body
    )

    # Read and parse the response
    response = raw_response['contents']
    response_txt = response.read().decode('utf-8')
    json_content = json.loads(response_txt)
    
    # Extract the actual text content from the nested structure
    # Navigate: output[0] -> content[0] -> text
    message = json_content['output'][0]
    text_content = message['content'][0]['text']
    
    # Parse the JSON string to get the mitigation strategies
    mitigation_data = json.loads(text_content)
    
    return json.dumps(mitigation_data, indent=2)

#####################
## MCP Tool Creation
#####################

class MCPTool(BaseTool):
    """Custom LangChain tool that wraps MCP server functionality"""

    def __init__(
        self,
        name: str,
        description: str,
        args_schema: type,
        server_url: str,
        ws: WorkspaceClient,
        is_custom: bool = False,
    ):
        super().__init__(name=name, description=description, args_schema=args_schema)
        object.__setattr__(self, "server_url", server_url)
        object.__setattr__(self, "workspace_client", ws)
        object.__setattr__(self, "is_custom", is_custom)

    def _run(self, **kwargs) -> str:
        """Execute the MCP tool"""
        if self.is_custom:
            return asyncio.run(self._run_custom_async(**kwargs))
        else:
            mcp_client = DatabricksMCPClient(
                server_url=self.server_url, workspace_client=self.workspace_client
            )
            response = mcp_client.call_tool(self.name, kwargs)
            return "".join([c.text for c in response.content])

    async def _run_custom_async(self, **kwargs) -> str:
        """Execute custom MCP tool asynchronously"""
        async with connect(
            self.server_url, auth=DatabricksOAuthClientProvider(self.workspace_client)
        ) as (read_stream, write_stream, _):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                response = await session.call_tool(self.name, kwargs)
                return "".join([c.text for c in response.content])


async def get_custom_mcp_tools(ws: WorkspaceClient, server_url: str):
    """Get tools from a custom MCP server using OAuth"""
    async with connect(server_url, auth=DatabricksOAuthClientProvider(ws)) as (
        read_stream, write_stream, _
    ):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            tools_response = await session.list_tools()
            return tools_response.tools


def get_managed_mcp_tools(ws: WorkspaceClient, server_url: str):
    """Get tools from a managed MCP server"""
    mcp_client = DatabricksMCPClient(server_url=server_url, workspace_client=ws)
    return mcp_client.list_tools()


def create_langchain_tool_from_mcp(
    mcp_tool, server_url: str, ws: WorkspaceClient, is_custom: bool = False
):
    """Create a LangChain tool from an MCP tool definition"""
    schema = mcp_tool.inputSchema.copy()
    properties = schema.get("properties", {})
    required = schema.get("required", [])

    TYPE_MAPPING = {"integer": int, "number": float, "boolean": bool}
    field_definitions = {}
    for field_name, field_info in properties.items():
        field_type_str = field_info.get("type", "string")
        field_type = TYPE_MAPPING.get(field_type_str, str)

        if field_name in required:
            field_definitions[field_name] = (field_type, ...)
        else:
            field_definitions[field_name] = (field_type, None)

    args_schema = create_model(f"{mcp_tool.name}Args", **field_definitions)

    return MCPTool(
        name=mcp_tool.name,
        description=mcp_tool.description or f"Tool: {mcp_tool.name}",
        args_schema=args_schema,
        server_url=server_url,
        ws=ws,
        is_custom=is_custom,
    )


async def create_mcp_tools(
    ws: WorkspaceClient, managed_server_urls: List[str] = None, custom_server_urls: List[str] = None
) -> List[MCPTool]:
    """Create LangChain tools from both managed and custom MCP servers"""
    tools = []

    if managed_server_urls:
        for server_url in managed_server_urls:
            try:
                mcp_tools = get_managed_mcp_tools(ws, server_url)
                for mcp_tool in mcp_tools:
                    tool = create_langchain_tool_from_mcp(mcp_tool, server_url, ws, is_custom=False)
                    tools.append(tool)
            except Exception as e:
                print(f"Error loading tools from managed server {server_url}: {e}")

    if custom_server_urls:
        for server_url in custom_server_urls:
            try:
                mcp_tools = await get_custom_mcp_tools(ws, server_url)
                for mcp_tool in mcp_tools:
                    tool = create_langchain_tool_from_mcp(mcp_tool, server_url, ws, is_custom=True)
                    tools.append(tool)
            except Exception as e:
                print(f"Error loading tools from custom server {server_url}: {e}")

    return tools


#####################
## Define agent logic
#####################

class AgentState(TypedDict):
    messages: Annotated[Sequence[AnyMessage], add_messages]
    custom_inputs: Optional[dict[str, Any]]
    custom_outputs: Optional[dict[str, Any]]


def create_tool_calling_agent(
    model: LanguageModelLike,
    tools: Union[ToolNode, Sequence[BaseTool]],
    max_iterations: int = 5,
):
    model = model.bind_tools(tools)

    def should_continue(state: AgentState):
        messages = state["messages"]
        last_message = messages[-1]
        
        tool_call_count = sum(
            1 for msg in messages 
            if isinstance(msg, AIMessage) and msg.tool_calls
        )
        
        if tool_call_count >= max_iterations:
            print(f"⚠️ Max iterations ({max_iterations}) reached. Forcing stop.")
            return "end"
        
        if isinstance(last_message, AIMessage) and last_message.tool_calls:
            print(f"🔧 Tool call {tool_call_count + 1}/{max_iterations}")
            return "continue"
        else:
            print("✅ Agent finished - no more tool calls")
            return "end"

    def call_model(state: AgentState, config: RunnableConfig):
        response = model.invoke(state["messages"], config)
        return {"messages": [response]}

    workflow = StateGraph(AgentState)
    workflow.add_node("agent", RunnableLambda(call_model))
    workflow.add_node("tools", ToolNode(tools))
    workflow.set_entry_point("agent")
    
    workflow.add_conditional_edges(
        "agent",
        should_continue,
        {"continue": "tools", "end": END},
    )
    workflow.add_edge("tools", "agent")

    return workflow.compile()


class LangGraphResponsesAgent(ResponsesAgent):
    def __init__(self, agent):
        self.agent = agent

    def predict(self, request: ResponsesAgentRequest) -> ResponsesAgentResponse:
        outputs = [
            event.item
            for event in self.predict_stream(request)
            if event.type == "response.output_item.done" or event.type == "error"
        ]
        return ResponsesAgentResponse(output=outputs, custom_outputs=request.custom_inputs)

    def predict_stream(
        self,
        request: ResponsesAgentRequest,
    ) -> Generator[ResponsesAgentStreamEvent, None, None]:
        # Get task_type and select appropriate prompt
        # Handle case where custom_inputs is None
        custom_inputs = request.custom_inputs or {}
        task_type = custom_inputs.get("task_type", "chat")
        
        if task_type not in PROMPTS:
            raise ValueError(f"task_type required. Must be one of: {list(PROMPTS.keys())}")
        system_prompt = PROMPTS[task_type]
        
        # Inject custom_inputs parameters into system prompt (only for non-chat tasks)
        if task_type != "chat" and custom_inputs:
            params_text = "\n\nPARAMETERS PROVIDED:\n" + "\n".join(
                f"- {k}: {v}" for k, v in custom_inputs.items() if k != "task_type"
            )
            system_prompt_with_params = system_prompt + params_text
        else:
            system_prompt_with_params = system_prompt
        
        # Convert messages and prepend system prompt
        cc_msgs = to_chat_completions_input([i.model_dump() for i in request.input])
        messages_with_system = [{"role": "system", "content": system_prompt_with_params}] + cc_msgs
        
        # Stream events from the agent graph
        for event in self.agent.stream({"messages": messages_with_system}, stream_mode=["updates", "messages"]):
            if event[0] == "updates":
                for node_data in event[1].values():
                    if len(node_data.get("messages", [])) > 0:
                        yield from output_to_responses_items_stream(node_data["messages"])
            elif event[0] == "messages":
                try:
                    chunk = event[1][0]
                    if isinstance(chunk, AIMessageChunk) and (content := chunk.content):
                        yield ResponsesAgentStreamEvent(
                            **self.create_text_delta(delta=content, item_id=chunk.id),
                        )
                except:
                    pass

def initialize_agent():
    """Initialize the agent with MCP tools and custom tools"""
    # Create MCP tools
    mcp_tools = asyncio.run(
        create_mcp_tools(
            ws=workspace_client,
            managed_server_urls=MANAGED_MCP_SERVER_URLS,
            custom_server_urls=CUSTOM_MCP_SERVER_URLS,
        )
    )
    
    # Combine custom tools with MCP tools
    all_tools = [mitigation_agent] + mcp_tools
    
    # Create agent with all tools
    agent = create_tool_calling_agent(llm, all_tools)
    return LangGraphResponsesAgent(agent)


mlflow.langchain.autolog()
AGENT = initialize_agent()
mlflow.models.set_model(AGENT)
