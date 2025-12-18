# Amadeus Flight Operations Dashboard - High Level Flow

```
┌─────────────────────────────────────────────────────────┐
│                    User Action                           │
│  (Select Date / View Flights / Get Mitigation / Chat)   │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│              Express Backend (index.cjs)                │
│              Port 8000                                  │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
        ▼            ▼            ▼
┌──────────────┐ ┌──────────┐ ┌──────────────┐
│ GET /api/   │ │ POST /api│ │ POST /api/   │
│ flights     │ │ /mitigate│ │ /chat        │
└──────┬──────┘ └────┬─────┘ └──────┬──────┘
       │              │              │
       │              │              │
       ▼              ▼              ▼
┌─────────────────────────────────────────────────────────┐
│              Databricks SQL Warehouse                  │
│                                                         │
│  Tables:                                               │
│  • mc.amadeus.flights                                  │
│  • mc.amadeus.events                                   │
│  • mc.amadeus.iata                                     │
│  • mc.amadeus.impact                                   │
│  • mc.amadeus.mitigation                               │
└────────────────────┬────────────────────────────────────┘
                     │
                     │ (Check existing data)
                     │
                     ▼
        ┌────────────────────────┐
        │  Data exists?          │
        └────┬───────────────┬───┘
             │               │
        YES  │               │ NO
             │               │
             ▼               ▼
    ┌──────────────┐  ┌──────────────────────────────┐
    │ Return       │  │ Call Databricks AI Agent     │
    │ cached data  │  │ (LangGraphResponsesAgent)    │
    └──────────────┘  └──────────────┬──────────────┘
                                      │
                                      ▼
                    ┌─────────────────────────────────────┐
                    │   Agent Task Selection              │
                    │                                     │
                    │   • event_impact                    │
                    │   • mitigate                        │
                    │   • chat                            │
                    │   • execute_mitigation (async)       │
                    └──────────────┬──────────────────────┘
                                   │
                                   ▼
                    ┌─────────────────────────────────────┐
                    │   LangGraph Agent                   │
                    │   (StateGraph with tools)           │
                    └──────────────┬──────────────────────┘
                                   │
                                   ▼
                    ┌─────────────────────────────────────┐
                    │   LLM Model                        │
                    │   (Claude Sonnet 4.5)              │
                    └──────────────┬──────────────────────┘
                                   │
                          ┌───────┴───────┐
                          │               │
                          ▼               ▼
            ┌──────────────────┐  ┌──────────────────┐
            │  MCP Tools        │  │  Custom Tools    │
            │                   │  │                  │
            │  • query_flights  │  │  • mitigation_   │
            │  • query_events   │  │    agent         │
            └─────────┬─────────┘  └────────┬─────────┘
                      │                     │
                      └──────────┬──────────┘
                                 │
                                 ▼
                    ┌─────────────────────────────────────┐
                    │   Agent Response                    │
                    │   (JSON or conversational)          │
                    └──────────────┬──────────────────────┘
                                   │
                                   ▼
                    ┌─────────────────────────────────────┐
                    │   Persist to Database               │
                    │                                     │
                    │   • impact → mc.amadeus.impact     │
                    │   • strategies → mc.amadeus.       │
                    │     mitigation                     │
                    └────────────────────┬────────────────┘
                                         │
                                         ▼
                    ┌─────────────────────────────────────┐
                    │   Return to Frontend               │
                    └────────────────────────────────────┘


┌─────────────────────────────────────────────────────────┐
│              Mitigation Execution Flow                  │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         POST /api/execute-mitigation                    │
│         (Express Backend)                               │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         MCP Server (Port 8001)                          │
│         POST /api/execute/{strategy}                    │
│                                                         │
│         Strategies:                                     │
│         • accommodation                                 │
│         • diversion                                     │
│         • mass_rebooking                                │
│         • passenger_standby                             │
│         • smart_re_routing                              │
│         • strategic_compensation                        │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         Databricks SQL Warehouse                        │
│         UPDATE mc.amadeus.mitigation                    │
│                                                         │
│         SET status = 'EXECUTED'                         │
│         SET executed_by = 'MPC_XXX'                     │
│         SET executed_at = CURRENT_TIMESTAMP()           │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         Return Success                                  │
└─────────────────────────────────────────────────────────┘


┌─────────────────────────────────────────────────────────┐
│              Impact Analysis Flow                       │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         POST /api/check-impact                          │
│         (Check if impact already exists)                │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┴────────────┐
        │                         │
        ▼                         ▼
┌──────────────┐         ┌──────────────────────────────┐
│ Impact found │         │ POST /api/analyze-impact     │
│ in table     │         │ (Call agent if not found)    │
└──────┬───────┘         └──────────────┬───────────────┘
       │                                │
       │                                ▼
       │                    ┌──────────────────────────────┐
       │                    │ Agent: event_impact task     │
       │                    │ → Analyzes flights affected  │
       │                    │ → Returns impact data        │
       │                    └──────────────┬───────────────┘
       │                                   │
       │                                   ▼
       │                    ┌──────────────────────────────┐
       │                    │ INSERT INTO mc.amadeus.impact │
       │                    │ (Store impact analysis)      │
       │                    └──────────────┬───────────────┘
       │                                   │
       └───────────────────┬───────────────┘
                           │
                           ▼
            ┌──────────────────────────────┐
            │ Return Impact Data           │
            │ (flights_at_risk,            │
            │  passengers_at_risk, etc.)   │
            └──────────────────────────────┘


┌─────────────────────────────────────────────────────────┐
│         Mitigation Recommendation Flow                  │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         POST /api/mitigate                              │
│         (Check existing mitigations)                    │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┴────────────┐
        │                         │
        ▼                         ▼
┌──────────────┐         ┌──────────────────────────────┐
│ Mitigations  │         │ Call Agent: mitigate task     │
│ found in     │         │ → Analyzes impact             │
│ table        │         │ → Generates strategies        │
└──────┬───────┘         │ → Returns JSON with           │
       │                 │   recommended strategies     │
       │                 └──────────────┬───────────────┘
       │                                │
       │                                ▼
       │                    ┌──────────────────────────────┐
       │                    │ INSERT INTO mc.amadeus.      │
       │                    │ mitigation                   │
       │                    │ (Store strategies with      │
       │                    │  recommended flag)           │
       │                    └──────────────┬───────────────┘
       │                                   │
       └───────────────────┬───────────────┘
                           │
                           ▼
            ┌──────────────────────────────┐
            │ Filter & Return Only         │
            │ Recommended Strategies      │
            │ (recommended = true)         │
            └──────────────────────────────┘


┌─────────────────────────────────────────────────────────┐
│              Chat Flow (GARV Ops Advisor)               │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         POST /api/chat                                  │
│         (User message + optional context)                │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         Databricks AI Agent                             │
│         Task: chat                                      │
│                                                         │
│         Context (optional):                             │
│         • Current flights data                          │
│         • Events data                                   │
│         • Impact data                                   │
│         • Overview stats                                │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         Agent Response                                  │
│         (Markdown formatted)                            │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│         Return to Frontend                              │
│         (Rendered as markdown)                          │
└─────────────────────────────────────────────────────────┘
```

## Key Components

### Express Backend (`index.cjs`)
- **Port**: 8000
- **Main Endpoints**:
  - `GET /api/flights` - Query flights table
  - `GET /api/events` - Query events table
  - `POST /api/check-impact` - Check if impact exists
  - `POST /api/analyze-impact` - Call agent for impact analysis
  - `POST /api/mitigate` - Get mitigation recommendations
  - `POST /api/accept-mitigation` - Accept a strategy
  - `POST /api/execute-mitigation` - Execute via MCP server
  - `POST /api/chat` - Chat with GARV Ops Advisor
  - `GET /api/overview-stats` - Calculate dashboard statistics

### MCP Server (`mcp/src/amadeus_mcp_server/app.py`)
- **Port**: 8001 (local) / 8000 (deployed)
- **Tools**:
  - `query_flights` - Query flights from Databricks
  - `query_events` - Query events from Databricks
  - `execute_accommodation` - Execute accommodation strategy
  - `execute_diversion` - Execute diversion strategy
  - `execute_mass_rebooking` - Execute mass rebooking strategy
  - `execute_passenger_standby` - Execute passenger standby strategy
  - `execute_smart_re_routing` - Execute smart re-routing strategy
  - `execute_strategic_compensation` - Execute compensation strategy

### Databricks Tables
- **mc.amadeus.flights** - Flight data with IATA codes
- **mc.amadeus.events** - Event notifications
- **mc.amadeus.iata** - IATA code lookup (airport, country, city)
- **mc.amadeus.impact** - Impact analysis results
- **mc.amadeus.mitigation** - Mitigation strategies and status

### Databricks AI Agent
- **Type**: LangGraphResponsesAgent
- **Model**: Claude Sonnet 4.5
- **Tasks**:
  - `event_impact` - Analyze event impact
  - `mitigate` - Generate mitigation strategies
  - `chat` - Conversational assistance
  - `execute_mitigation` - Execute mitigation (async)

