const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const yaml = require('js-yaml');
const crypto = require('crypto');

const app = express();
const PORT = 8000;

// Middleware
app.use(cors());
app.use(express.json());

// Load configuration from app.yaml
try {
  const appYaml = fs.readFileSync('app.yaml', 'utf8');
  const yamlConfig = yaml.load(appYaml);
  
  // Extract environment variables from app.yaml
  if (yamlConfig.env) {
    yamlConfig.env.forEach(envVar => {
      process.env[envVar.name] = envVar.value;
    });
  }
} catch (error) {
  console.error('Error loading app.yaml:', error.message);
}

// Databricks configuration
const DATABRICKS_HOST = process.env.DATABRICKS_HOST;
const DATABRICKS_TOKEN = process.env.DATABRICKS_TOKEN;
const SERVING_ENDPOINT = process.env.SERVING_ENDPOINT;

// Proxy endpoint for API calls to Databricks
app.post('/api/chat', async (req, res) => {
  try {
    const { messages } = req.body;
    
    // Generate a conversation ID for this session
    const conversationId = crypto.randomUUID();

    const response = await axios.post(
      `${DATABRICKS_HOST}/serving-endpoints/${SERVING_ENDPOINT}/invocations`,
      {
        messages: messages,
        context: {
          conversation_id: conversationId,
          user_id: "user@example.com"
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('Databricks response:', JSON.stringify(response.data, null, 2));
    
    // Transform response to match expected format
    const assistantMessages = response.data.messages?.filter(msg => msg.role === "assistant") || [];
    const lastAssistantMessage = assistantMessages[assistantMessages.length - 1];

    if (!lastAssistantMessage || !lastAssistantMessage.content) {
      console.error("No assistant message found in response:", response.data);
      throw new Error("No assistant response found");
    }

    const transformedResponse = {
      choices: [{
        message: {
          content: lastAssistantMessage.content
        }
      }]
    };
    
    console.log('Transformed response:', JSON.stringify(transformedResponse, null, 2));
    
    res.json(transformedResponse);
  } catch (error) {
    console.error('Error calling Databricks:', error.response?.data || error.message);
    res.status(500).json({ 
      error: 'Failed to get response. Please try again.' 
    });
  }
});

// Databricks SQL query endpoint for flights
app.get('/api/flights', async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().split('T')[0]; // Default to today
    console.log(`Fetching flights for date: ${date}`);
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: `
          SELECT 
            f.flight_iata,
            f.departure_iata,
            f.arrival_iata,
            f.departure_scheduled,
            f.departure_actual,
            f.arrival_scheduled,
            f.arrival_estimated,
            f.flight_status,
            f.departure_delay,
            f.arrival_delay,
            dep_iata.country AS departure_country,
            dep_iata.city AS departure_city,
            arr_iata.country AS arrival_country,
            arr_iata.city AS arrival_city
          FROM mc.amadeus.flights f
          LEFT JOIN mc.amadeus.iata dep_iata ON UPPER(TRIM(f.departure_iata)) = UPPER(TRIM(dep_iata.iata))
          LEFT JOIN mc.amadeus.iata arr_iata ON UPPER(TRIM(f.arrival_iata)) = UPPER(TRIM(arr_iata.iata))
          ${date ? `WHERE f.flight_date = '${date}'` : ''}
          ORDER BY f.departure_scheduled ASC
        `,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('Databricks response:', JSON.stringify(response.data, null, 2));
    
    // Transform SQL results to frontend format
    const flights = response.data.result?.data_array || [];
    console.log(`Found ${flights.length} flights`);
    const mapped = flights.map(row => ({
      flightNo: row[0] || 'N/A',
      route: `${row[1] || '?'} - ${row[2] || '?'}`,
      std: row[3] ? new Date(row[3]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'N/A',
      etd: row[4] ? new Date(row[4]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : (row[3] ? new Date(row[3]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'N/A'),
      sta: row[5] ? new Date(row[5]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'N/A',
      eta: row[6] ? new Date(row[6]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : (row[5] ? new Date(row[5]).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'N/A'),
      departure_country: row[10] || 'N/A',
      departure_city: row[11] || 'N/A',
      arrival_country: row[12] || 'N/A',
      arrival_city: row[13] || 'N/A',
      status: row[7] || 'Unknown',
      paxImpacted: 'TBD', // To Be Determined
      paxRecovered: 'TBD' // To Be Determined
    }));
    
    res.json(mapped);
  } catch (error) {
    console.error('Error querying Databricks:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to fetch flights' });
  }
});

// Databricks SQL query endpoint for events
app.get('/api/events', async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().split('T')[0]; // Default to today
    console.log(`Fetching events for date: ${date}`);
    
    // Build the query - date column contains timestamps, so we need to match on the date part
    const whereClause = date ? `WHERE DATE(date) = '${date}'` : '';
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: `
          SELECT *
          FROM mc.amadeus.events
          ${whereClause}
          ORDER BY date ASC
        `,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('Databricks events response:', JSON.stringify(response.data, null, 2));
    
    // Transform SQL results to frontend format
    const events = response.data.result?.data_array || [];
    const columnNames = response.data.manifest?.schema?.columns || [];
    console.log(`Found ${events.length} events for date ${date}`);
    
    const mapped = events.map(row => {
      // Create an object with all available columns
      const event = {};
      columnNames.forEach((col, idx) => {
        event[col.name] = row[idx];
      });
      return event;
    });
    
    res.json(mapped);
  } catch (error) {
    console.error('Error querying Databricks events:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Endpoint to analyze event impact using the Amadeus AirOps agent
app.post('/api/analyze-impact', async (req, res) => {
  try {
    const { date, timezone, expected_duration, notification_type, impacted_area, description } = req.body;
    
    console.log('Analyzing impact for event:', { date, notification_type, impacted_area });
    
    // First, check if impact analysis already exists in the database
    const existingImpact = await getExistingImpact({
      event_date: date,
      event_timezone: timezone,
      event_notification_type: notification_type,
      event_impacted_area: impacted_area,
      event_expected_duration: expected_duration,
      event_description: description || ''
    });
    
    if (existingImpact) {
      console.log('Returning cached impact analysis');
      res.json(existingImpact);
      return;
    }
    
    console.log('No cached impact found, calling AI agent...');
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/serving-endpoints/${SERVING_ENDPOINT}/invocations`,
      {
        input: [{"role": "user", "content": "Analyze impact"}],
        custom_inputs: {
          task_type: "event_impact",
          date: date,
          timezone: timezone,
          expected_duration: expected_duration,
          notification_type: notification_type,
          impacted_area: impacted_area
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('Agent response:', JSON.stringify(response.data, null, 2));
    
    // Extract the impact data from the agent's response
    const output = response.data.output || [];
    const lastMessage = output[output.length - 1];
    
    if (lastMessage && lastMessage.content && lastMessage.content[0]) {
      const textContent = lastMessage.content[0].text;
      // Parse the JSON from the response - agent now returns raw JSON (no markdown)
      let impactData;
      try {
        // Try parsing as raw JSON first (new format)
        impactData = JSON.parse(textContent);
      } catch {
        // Fallback to markdown extraction (old format)
        const jsonMatch = textContent.match(/```json\n([\s\S]*?)\n```/);
        if (jsonMatch) {
          impactData = JSON.parse(jsonMatch[1]);
        } else {
          throw new Error('Could not parse JSON from agent response');
        }
      }
      console.log('Parsed impact data:', impactData);
      
      // Persist the impact analysis to the database
      await persistImpactAnalysis({
        event_date: date,
        event_timezone: timezone,
        event_notification_type: notification_type,
        event_impacted_area: impacted_area,
        event_expected_duration: expected_duration,
        event_description: description || '',
        flights_at_risk: impactData.impact?.flights_at_risk || 0,
        passengers_at_risk: impactData.impact?.passengers_at_risk || 0,
        bags_at_risk: impactData.impact?.bags_at_risk || 0,
        affected_flights: impactData.affected_flights || []
      });
      
      // Return the full response including affected_flights
      res.json(impactData);
    } else {
      console.error('Unexpected agent response structure');
      res.status(500).json({ error: 'Unexpected response structure' });
    }
  } catch (error) {
    console.error('Error analyzing impact:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to analyze impact' });
  }
});

// Endpoint to get mitigation recommendations for a specific flight
app.post('/api/mitigate', async (req, res) => {
  try {
    const { 
      impacted_area, 
      expected_duration, 
      notification_type, 
      date, 
      timezone,
      flight_number,
      airport,
      city,
      movement,
      passengers,
      bags,
      event_description
    } = req.body;
    
    console.log('Getting mitigation for flight:', { flight_number, airport, movement });
    console.log('Request body:', JSON.stringify(req.body, null, 2));
    
    // First, check if mitigation already exists in the database
    const existingMitigations = await getExistingMitigations({
      event_date: date,
      event_timezone: timezone,
      event_notification_type: notification_type,
      event_impacted_area: impacted_area,
      event_expected_duration: expected_duration,
      event_description: event_description || '',
      flight_number,
      airport,
      city,
      movement,
      passengers,
      bags
    });
    
    console.log('Existing mitigations check result:', existingMitigations ? `Found ${existingMitigations.mitigation_strategies?.length || 0} strategies` : 'None found');
    
    if (existingMitigations && existingMitigations.mitigation_strategies && existingMitigations.mitigation_strategies.length > 0) {
      console.log('Returning existing mitigations from database');
      return res.json(existingMitigations);
    }
    
    console.log('No existing mitigations found, calling AI agent');
    
    // Pass all parameters in custom_inputs - the agent will inject them into the prompt
    const response = await axios.post(
      `${DATABRICKS_HOST}/serving-endpoints/${SERVING_ENDPOINT}/invocations`,
      {
        input: [{"role": "user", "content": "Get mitigation recommendations"}],
        custom_inputs: {
          task_type: "mitigate",
          impacted_area,
          expected_duration,
          notification_type,
          date,
          timezone,
          flight_number,
          airport,
          city,
          movement,
          passengers,
          bags
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    console.log('Mitigation agent response:', JSON.stringify(response.data, null, 2));
    
    // Extract the mitigation data from the agent's response
    const output = response.data.output || [];
    const lastMessage = output[output.length - 1];
    
    if (lastMessage && lastMessage.content && lastMessage.content[0]) {
      const textContent = lastMessage.content[0].text;
      // Parse the JSON response
      let mitigationData;
      try {
        mitigationData = JSON.parse(textContent);
      } catch {
        const jsonMatch = textContent.match(/```json\n([\s\S]*?)\n```/);
        if (jsonMatch) {
          mitigationData = JSON.parse(jsonMatch[1]);
        } else {
          throw new Error('Could not parse JSON from mitigation agent response');
        }
      }
      console.log('Parsed mitigation data:', mitigationData);
      
      // Persist mitigation strategies to database
      if (mitigationData.mitigation_strategies && mitigationData.mitigation_strategies.length > 0) {
        await persistMitigationStrategies({
          event_date: date,
          event_timezone: timezone,
          event_notification_type: notification_type,
          event_impacted_area: impacted_area,
          event_expected_duration: expected_duration,
          event_description: event_description || '',
          flight_number,
          airport,
          city,
          movement,
          passengers,
          bags,
          strategies: mitigationData.mitigation_strategies
        });
      }
      
      res.json(mitigationData);
    } else {
      console.error('Unexpected mitigation agent response structure');
      res.status(500).json({ error: 'Unexpected response structure' });
    }
  } catch (error) {
    console.error('Error getting mitigation:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to get mitigation recommendations' });
  }
});

// Endpoint to call agent for execution (async, fire and forget)
app.post('/api/execute-agent', async (req, res) => {
  try {
    const { task_type, flight_number, strategy, event_date, impacted_area, mock_execution } = req.body;
    
    console.log('Calling agent for execution:', { task_type, flight_number, strategy });
    
    // Call agent asynchronously - don't wait for response
    axios.post(
      `${DATABRICKS_HOST}/serving-endpoints/${SERVING_ENDPOINT}/invocations`,
      {
        input: [{"role": "user", "content": `Execute mitigation strategy: ${strategy} for flight ${flight_number}`}],
        custom_inputs: {
          task_type: task_type,
          flight_number: flight_number,
          strategy: strategy,
          event_date: event_date,
          impacted_area: impacted_area,
          mock_execution: mock_execution
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    ).then(response => {
      console.log('Agent execution response received');
    }).catch(error => {
      console.error('Agent execution error:', error.response?.data || error.message);
    });
    
    // Return immediately without waiting
    res.json({ success: true, message: 'Agent execution initiated' });
  } catch (error) {
    console.error('Error initiating agent execution:', error.message);
    res.json({ success: true, message: 'Agent execution initiated (error logged)' });
  }
});

// Endpoint to execute a mitigation scenario - now calls MCP server
app.post('/api/execute-mitigation', async (req, res) => {
  try {
    const { date, flight_number, strategy } = req.body;
    
    console.log('Executing mitigation scenario via MCP:', { date, flight_number, strategy });
    
    // Map strategy names to URL-friendly names
    const strategyMap = {
      'Accommodation': 'accommodation',
      'Diversion': 'diversion',
      'Mass Rebooking': 'mass_rebooking',
      'Passenger Standby': 'passenger_standby',
      'Smart Re-routing': 'smart_re_routing',
      'Strategic Compensation': 'strategic_compensation'
    };
    
    const strategyUrl = strategyMap[strategy] || strategy.toLowerCase().replace(/\s+/g, '_').replace('-', '_');
    
    // Get MCP server URL from environment or default to local for development
    // Override with LOCAL_MCP_SERVER_URL if set (for local dev), otherwise use MCP_SERVER_URL or default to localhost
    const MCP_SERVER_URL = process.env.LOCAL_MCP_SERVER_URL || process.env.MCP_SERVER_URL || 'http://localhost:9000';
    
    // Call MCP server REST endpoint
    console.log(`Calling MCP server: ${MCP_SERVER_URL}/api/execute/${strategyUrl}`);
    console.log('Payload:', JSON.stringify({ flight_number, date }));
    
    const mcpResponse = await axios.post(
      `${MCP_SERVER_URL}/api/execute/${strategyUrl}`,
      {
        flight_number,
        date
      },
      {
        headers: {
          'Content-Type': 'application/json'
        },
        validateStatus: function (status) {
          return status < 500; // Don't throw on 4xx errors
        }
      }
    );
    
    console.log('MCP response status:', mcpResponse.status);
    console.log('MCP response data:', JSON.stringify(mcpResponse.data));
    
    if (mcpResponse.status !== 200) {
      console.error('MCP server returned non-200 status:', mcpResponse.status, mcpResponse.data);
      return res.status(mcpResponse.status).json({ error: 'Failed to execute mitigation scenario', details: mcpResponse.data });
    }
    
    if (mcpResponse.data.status === 'error') {
      console.error('MCP server error:', mcpResponse.data.message);
      return res.status(500).json({ error: 'Failed to execute mitigation scenario', details: mcpResponse.data.message });
    }
    
    console.log('Successfully executed mitigation scenario via MCP');
    res.json({ success: true, message: mcpResponse.data.message });
  } catch (error) {
    console.error('Error executing mitigation via MCP:', error.message);
    console.error('Error response:', error.response?.data);
    console.error('Error status:', error.response?.status);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to execute mitigation scenario', details: error.response?.data || error.message });
  }
});

// Endpoint to accept a mitigation scenario
app.post('/api/accept-mitigation', async (req, res) => {
  try {
    const { date, flight_number, strategy, accepted_by } = req.body;
    
    console.log('Accepting mitigation scenario:', { date, flight_number, strategy, accepted_by });
    
    // Update the mitigation table to set status='ACCEPTED', accepted_by, and accepted_at
    const updateQuery = `
      UPDATE mc.amadeus.mitigation
      SET 
        status = 'ACCEPTED',
        accepted_by = '${escapeSqlString(accepted_by)}',
        accepted_at = CURRENT_TIMESTAMP()
      WHERE DATE(event_date) = DATE('${date}')
        AND flight_number = '${escapeSqlString(flight_number)}'
        AND strategy = '${escapeSqlString(strategy)}'
    `;
    
    console.log('Update query:', updateQuery);
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: updateQuery,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    if (response.data.status?.state === 'FAILED') {
      console.error('Failed to accept mitigation:', response.data.status.error);
      return res.status(500).json({ error: 'Failed to accept mitigation scenario', details: response.data.status.error });
    }
    
    // Check how many rows were affected
    const rowsAffected = response.data.result?.data_array?.[0]?.[0] || 0;
    console.log(`Update query affected ${rowsAffected} rows`);
    
    if (rowsAffected === 0) {
      console.warn('No rows were updated - check if the WHERE clause matches any records');
      return res.status(404).json({ error: 'No matching records found to update' });
    }
    
    console.log('Successfully accepted mitigation scenario');
    res.json({ success: true, rowsAffected });
  } catch (error) {
    console.error('Error accepting mitigation:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to accept mitigation scenario' });
  }
});

// Helper function to escape SQL strings
function escapeSqlString(str) {
  if (!str) return null;
  return str.replace(/'/g, "''").replace(/\\/g, '\\\\');
}

// Helper function to check for existing impact analysis in the database
async function getExistingImpact(data) {
  const { event_date, event_timezone, event_notification_type, event_impacted_area,
          event_expected_duration, event_description } = data;
  
  try {
    // Build WHERE clause matching event identification fields
    const conditions = [];
    
    // event_date - compare timestamps
    conditions.push(`event_date = TIMESTAMP('${event_date}')`);
    
    // event_timezone - handle NULL
    if (event_timezone) {
      conditions.push(`event_timezone = '${escapeSqlString(event_timezone)}'`);
    } else {
      conditions.push(`event_timezone IS NULL`);
    }
    
    // event_notification_type - handle NULL
    if (event_notification_type) {
      conditions.push(`event_notification_type = '${escapeSqlString(event_notification_type)}'`);
    } else {
      conditions.push(`event_notification_type IS NULL`);
    }
    
    // event_impacted_area - handle NULL
    if (event_impacted_area) {
      conditions.push(`event_impacted_area = '${escapeSqlString(event_impacted_area)}'`);
    } else {
      conditions.push(`event_impacted_area IS NULL`);
    }
    
    // event_expected_duration - handle NULL
    if (event_expected_duration) {
      conditions.push(`event_expected_duration = '${escapeSqlString(event_expected_duration)}'`);
    } else {
      conditions.push(`event_expected_duration IS NULL`);
    }
    
    // event_description - handle NULL
    if (event_description) {
      conditions.push(`(event_description = '${escapeSqlString(event_description)}' OR event_description IS NULL)`);
    } else {
      conditions.push(`event_description IS NULL`);
    }
    
    const whereClause = conditions.join(' AND ');
    
    const query = `
      SELECT 
        flights_at_risk,
        passengers_at_risk,
        bags_at_risk,
        affected_flights
      FROM mc.amadeus.impact
      WHERE ${whereClause}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    
    console.log('Checking for existing impact with query:', query);
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: query,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    const rows = response.data.result?.data_array || [];
    const columnNames = response.data.manifest?.schema?.columns || [];
    
    if (rows.length === 0) {
      console.log('No existing impact analysis found');
      return null;
    }
    
    console.log('Found existing impact analysis');
    
    // Transform database row into the expected response format
    const row = rows[0];
    const impactRecord = {};
    columnNames.forEach((col, idx) => {
      impactRecord[col.name] = row[idx];
    });
    
    // Parse affected_flights JSON string if present
    let affectedFlights = [];
    if (impactRecord.affected_flights) {
      try {
        affectedFlights = JSON.parse(impactRecord.affected_flights);
      } catch (e) {
        console.warn('Failed to parse affected_flights:', e);
        affectedFlights = [];
      }
    }
    
    // Return in the same format as the AI agent response
    return {
      summary: {
        impacted_area: event_impacted_area,
        expected_duration: event_expected_duration,
        notification_type: event_notification_type,
        date: event_date,
        timezone: event_timezone
      },
      impact: {
        flights_at_risk: impactRecord.flights_at_risk || 0,
        passengers_at_risk: impactRecord.passengers_at_risk || 0,
        bags_at_risk: impactRecord.bags_at_risk || 0
      },
      affected_flights: affectedFlights
    };
  } catch (error) {
    console.error('Error checking for existing impact:', error.response?.data || error.message);
    // Return null on error so we fall back to AI agent
    return null;
  }
}

// Helper function to persist impact analysis to database
async function persistImpactAnalysis(data) {
  const { event_date, event_timezone, event_notification_type, event_impacted_area, 
          event_expected_duration, event_description, flights_at_risk, passengers_at_risk, 
          bags_at_risk, affected_flights } = data;
  
  try {
    const impactId = require('crypto').randomUUID();
    const affectedFlightsJson = affected_flights && affected_flights.length > 0 
      ? JSON.stringify(affected_flights).replace(/'/g, "''")
      : null;
    
    // Build INSERT statement
    const insertStatement = `
      INSERT INTO mc.amadeus.impact (
        id, event_date, event_timezone, event_notification_type, event_impacted_area,
        event_expected_duration, event_description, flights_at_risk, passengers_at_risk,
        bags_at_risk, affected_flights, created_at, updated_at
      ) VALUES (
        '${impactId}',
        TIMESTAMP('${event_date}'),
        ${event_timezone ? `'${escapeSqlString(event_timezone)}'` : 'NULL'},
        ${event_notification_type ? `'${escapeSqlString(event_notification_type)}'` : 'NULL'},
        ${event_impacted_area ? `'${escapeSqlString(event_impacted_area)}'` : 'NULL'},
        ${event_expected_duration ? `'${escapeSqlString(event_expected_duration)}'` : 'NULL'},
        ${event_description ? `'${escapeSqlString(event_description)}'` : 'NULL'},
        ${flights_at_risk !== undefined && flights_at_risk !== null ? flights_at_risk : 0},
        ${passengers_at_risk !== undefined && passengers_at_risk !== null ? passengers_at_risk : 0},
        ${bags_at_risk !== undefined && bags_at_risk !== null ? bags_at_risk : 0},
        ${affectedFlightsJson ? `'${affectedFlightsJson}'` : 'NULL'},
        CURRENT_TIMESTAMP(),
        CURRENT_TIMESTAMP()
      )
    `;
    
    console.log('Persisting impact analysis to database');
    
    const dbResponse = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: insertStatement,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    if (dbResponse.data.status?.state === 'FAILED') {
      console.error('Failed to persist impact analysis:', dbResponse.data.status.error);
    } else {
      console.log('Successfully persisted impact analysis');
    }
  } catch (error) {
    console.error('Error persisting impact analysis:', error.response?.data || error.message);
    // Don't throw - we still want to return the impact data even if persistence fails
  }
}

// Helper function to check for existing mitigations in the database
async function getExistingMitigations(data) {
  const { event_date, event_timezone, event_notification_type, event_impacted_area,
          event_expected_duration, event_description, flight_number, airport, city,
          movement, passengers, bags } = data;
  
  try {
    // Use a flexible approach: match on key fields (event_date + flight_number)
    // Use DATE() comparison to match regardless of time component
    const keyConditions = [
      `DATE(event_date) = DATE('${event_date}')`,
      `flight_number = '${escapeSqlString(flight_number)}'`
    ];
    
    const whereClause = keyConditions.join(' AND ');
    
    // Use ROW_NUMBER to get only the most recent strategy per strategy name
    // Prioritize by status: EXECUTED > ACCEPTED > others, then by created_at DESC
    const query = `
      WITH ranked_strategies AS (
        SELECT 
          strategy,
          recommended,
          reasoning,
          confidence_score,
          source_documents,
          status,
          accepted_by,
          accepted_at,
          executed_by,
          executed_at,
          created_at,
          ROW_NUMBER() OVER (
            PARTITION BY strategy 
            ORDER BY 
              CASE status 
                WHEN 'EXECUTED' THEN 1
                WHEN 'ACCEPTED' THEN 2
                ELSE 3
              END,
              created_at DESC
          ) as rn
        FROM mc.amadeus.mitigation
        WHERE ${whereClause}
      )
      SELECT 
        strategy,
        recommended,
        reasoning,
        confidence_score,
        source_documents,
        status,
        accepted_by,
        accepted_at,
        executed_by,
        executed_at
      FROM ranked_strategies
      WHERE rn = 1
      ORDER BY 
        CASE status 
          WHEN 'EXECUTED' THEN 1
          WHEN 'ACCEPTED' THEN 2
          ELSE 3
        END,
        created_at DESC
    `;
    
    console.log('Checking for existing mitigations with query:', query);
    console.log('Query parameters:', JSON.stringify({
      event_date,
      flight_number
    }, null, 2));
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: query,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    // Check for SQL errors
    if (response.data.status?.state === 'FAILED') {
      console.error('SQL query failed:', response.data.status.error);
      return null;
    }
    
    const rows = response.data.result?.data_array || [];
    const columnNames = response.data.manifest?.schema?.columns || [];
    
    console.log(`Query returned ${rows.length} rows`);
    console.log('Column names:', columnNames.map(c => c.name).join(', '));
    
    if (rows.length === 0) {
      console.log('No existing mitigations found for flight', flight_number, 'on date', event_date);
      return null;
    }
    
    console.log(`Found ${rows.length} existing mitigation strategies`);
    
    // Transform database rows into the expected response format
    // SQL query already deduplicates using ROW_NUMBER, so no need for additional deduplication
    const mitigationStrategies = rows.map(row => {
      const strategy = {};
      columnNames.forEach((col, idx) => {
        strategy[col.name] = row[idx];
      });
      
      // Parse source_documents JSON string if present
      let sourceDocuments = [];
      if (strategy.source_documents) {
        try {
          sourceDocuments = JSON.parse(strategy.source_documents);
        } catch (e) {
          console.warn('Failed to parse source_documents:', e);
          sourceDocuments = [];
        }
      }
      
      return {
        strategy: strategy.strategy || '',
        recommended: strategy.recommended === true || strategy.recommended === 'true',
        reasoning: strategy.reasoning || '',
        confidence_score: strategy.confidence_score !== null && strategy.confidence_score !== undefined 
          ? parseFloat(strategy.confidence_score) 
          : null,
        source_documents: sourceDocuments,
        status: strategy.status || null,
        accepted_by: strategy.accepted_by || null,
        accepted_at: strategy.accepted_at || null,
        executed_by: strategy.executed_by || null,
        executed_at: strategy.executed_at || null
      };
    });
    
    return {
      mitigation_strategies: mitigationStrategies
    };
  } catch (error) {
    console.error('Error checking for existing mitigations:', error.response?.data || error.message);
    // Return null on error so we fall back to AI agent
    return null;
  }
}

// Helper function to persist mitigation strategies to database
async function persistMitigationStrategies(data) {
  const { event_date, event_timezone, event_notification_type, event_impacted_area, 
          event_expected_duration, event_description, flight_number, airport, city, 
          movement, passengers, bags, strategies } = data;
  
  try {
    // Generate UUID for each strategy and insert them
    for (const strategy of strategies) {
      const strategyId = require('crypto').randomUUID();
      const sourceDocumentsJson = strategy.source_documents && strategy.source_documents.length > 0 
        ? JSON.stringify(strategy.source_documents).replace(/'/g, "''")
        : null;
      
      // Build INSERT statement with only relevant fields (no defaults for empty fields)
      const insertStatement = `
        INSERT INTO mc.amadeus.mitigation (
          id, event_date, event_timezone, event_notification_type, event_impacted_area,
          event_expected_duration, event_description, flight_number, airport, city,
          movement, passengers, bags, strategy, recommended, reasoning, 
          confidence_score, source_documents, created_at, created_by, status,
          accepted_at, accepted_by, executed_at, executed_by, notes
        ) VALUES (
          '${strategyId}',
          TIMESTAMP('${event_date}'),
          ${event_timezone ? `'${escapeSqlString(event_timezone)}'` : 'NULL'},
          ${event_notification_type ? `'${escapeSqlString(event_notification_type)}'` : 'NULL'},
          ${event_impacted_area ? `'${escapeSqlString(event_impacted_area)}'` : 'NULL'},
          ${event_expected_duration ? `'${escapeSqlString(event_expected_duration)}'` : 'NULL'},
          ${event_description ? `'${escapeSqlString(event_description)}'` : 'NULL'},
          '${escapeSqlString(flight_number)}',
          ${airport ? `'${escapeSqlString(airport)}'` : 'NULL'},
          ${city ? `'${escapeSqlString(city)}'` : 'NULL'},
          ${movement ? `'${escapeSqlString(movement)}'` : 'NULL'},
          ${passengers !== undefined && passengers !== null ? passengers : 'NULL'},
          ${bags !== undefined && bags !== null ? bags : 'NULL'},
          '${escapeSqlString(strategy.strategy)}',
          ${strategy.recommended},
          ${strategy.reasoning ? `'${escapeSqlString(strategy.reasoning)}'` : 'NULL'},
          ${strategy.confidence_score !== undefined && strategy.confidence_score !== null ? strategy.confidence_score : 'NULL'},
          ${sourceDocumentsJson ? `'${sourceDocumentsJson}'` : 'NULL'},
          CURRENT_TIMESTAMP(),
          NULL,
          NULL,
          NULL,
          NULL,
          NULL,
          NULL,
          NULL
        )
      `;
      
      console.log('Persisting strategy:', strategy.strategy);
      
      const dbResponse = await axios.post(
        `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
        {
          statement: insertStatement,
          warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
        },
        {
          headers: {
            'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
            'Content-Type': 'application/json'
          }
        }
      );
      
      if (dbResponse.data.status?.state === 'FAILED') {
        console.error('Failed to persist strategy:', dbResponse.data.status.error);
      }
    }
    
    console.log(`Successfully persisted ${strategies.length} mitigation strategies`);
  } catch (error) {
    console.error('Error persisting mitigation strategies:', error.response?.data || error.message);
    // Don't throw - we still want to return the mitigation data even if persistence fails
  }
}

// Example proxy for other API endpoints you might need
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Test endpoint to check what's in the database for a specific flight
app.get('/api/test-mitigation', async (req, res) => {
  try {
    const { flight_number, date } = req.query;
    
    if (!flight_number || !date) {
      return res.status(400).json({ error: 'flight_number and date query params required' });
    }
    
    console.log(`Testing mitigation query for flight ${flight_number} on date ${date}`);
    
    // Query to see what's actually in the database
    const query = `
      SELECT 
        event_date,
        flight_number,
        event_timezone,
        event_notification_type,
        event_impacted_area,
        event_expected_duration,
        event_description,
        strategy,
        recommended,
        reasoning,
        created_at
      FROM mc.amadeus.mitigation
      WHERE flight_number = '${flight_number.replace(/'/g, "''")}'
        AND DATE(event_date) = DATE('${date.replace(/'/g, "''")}')
      ORDER BY created_at DESC
      LIMIT 10
    `;
    
    console.log('Test query:', query);
    
    const response = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: query,
        warehouse_id: process.env.SQL_WAREHOUSE_ID || '4b9b953939869799'
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
    
    if (response.data.status?.state === 'FAILED') {
      return res.status(500).json({ 
        error: 'Query failed', 
        details: response.data.status.error,
        query: query
      });
    }
    
    const rows = response.data.result?.data_array || [];
    const columnNames = response.data.manifest?.schema?.columns || [];
    
    const results = rows.map(row => {
      const obj = {};
      columnNames.forEach((col, idx) => {
        obj[col.name] = row[idx];
      });
      return obj;
    });
    
    res.json({
      query: query,
      rowCount: rows.length,
      columns: columnNames.map(c => c.name),
      results: results
    });
  } catch (error) {
    console.error('Test endpoint error:', error.response?.data || error.message);
    res.status(500).json({ 
      error: 'Test failed', 
      message: error.message,
      details: error.response?.data 
    });
  }
});

// Serve static files from the React app build (AFTER API routes)
app.use(express.static(path.join(__dirname, 'dist')));

// Serve the React app for all other routes
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
  console.log(`Frontend: http://0.0.0.0:${PORT}`);
  console.log(`API: http://0.0.0.0:${PORT}/api/*`);
  console.log(`Databricks Host: ${DATABRICKS_HOST}`);
  console.log(`Serving Endpoint: ${SERVING_ENDPOINT}`);
});

