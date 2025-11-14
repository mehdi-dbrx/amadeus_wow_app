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

// Proxy endpoint for GARV Ops Advisor chat (using ResponsesAgentRequest format)
app.post('/api/chat', async (req, res) => {
  try {
    const { messages } = req.body;
    
    // Convert messages array to input format expected by ResponsesAgentRequest
    // If messages is provided, use the last user message; otherwise use default
    let inputMessages = [];
    if (messages && Array.isArray(messages) && messages.length > 0) {
      // Extract user messages and convert to input format
      const userMessages = messages.filter(msg => msg.role === 'user');
      if (userMessages.length > 0) {
        inputMessages = userMessages.map(msg => ({
          role: msg.role,
          content: msg.content
        }));
      } else {
        // Fallback: use the last message
        const lastMessage = messages[messages.length - 1];
        inputMessages = [{
          role: lastMessage.role || 'user',
          content: lastMessage.content || lastMessage.message?.content || ''
        }];
      }
    } else {
      // Default message if none provided
      inputMessages = [{"role": "user", "content": "Tell me what the app can do"}];
    }

    console.log('Calling GARV Ops Advisor with input:', JSON.stringify(inputMessages, null, 2));

    const response = await axios.post(
      `${DATABRICKS_HOST}/serving-endpoints/${SERVING_ENDPOINT}/invocations`,
      {
        input: inputMessages
      },
      {
        headers: {
          'Authorization': `Bearer ${DATABRICKS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('GARV Ops Advisor response:', JSON.stringify(response.data, null, 2));
    
    // Parse ResponsesAgentResponse format
    // Response structure: { output: [OutputItem(type='message', content=[{'text': '...', 'type': 'output_text'}])] }
    const output = response.data.output || [];
    let assistantText = '';
    
    if (output.length > 0) {
      const lastOutput = output[output.length - 1];
      if (lastOutput.content && Array.isArray(lastOutput.content)) {
        // Extract text from content array
        const textContent = lastOutput.content.find(item => item.type === 'output_text' || item.text);
        if (textContent) {
          assistantText = textContent.text || textContent.content || '';
        }
      }
    }
    
    if (!assistantText) {
      console.error("No assistant text found in response:", response.data);
      throw new Error("No assistant response found");
    }

    // Return in a format compatible with chat UI
    const transformedResponse = {
      choices: [{
        message: {
          role: 'assistant',
          content: assistantText
        }
      }],
      text: assistantText
    };
    
    console.log('Transformed response:', JSON.stringify(transformedResponse, null, 2));
    
    res.json(transformedResponse);
  } catch (error) {
    console.error('Error calling GARV Ops Advisor:', error.response?.data || error.message);
    res.status(500).json({ 
      error: 'Failed to get response. Please try again.',
      details: error.response?.data || error.message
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
            f.passengers,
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
      departure_country: row[11] || 'N/A',
      departure_city: row[12] || 'N/A',
      arrival_country: row[13] || 'N/A',
      arrival_city: row[14] || 'N/A',
      status: row[7] || 'Unknown',
      paxImpacted: row[10] !== null && row[10] !== undefined ? row[10] : 'TBD', // From passengers column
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

// Endpoint to get overview statistics for the landing page
app.get('/api/overview-stats', async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().split('T')[0];
    console.log(`Calculating overview stats for date: ${date}`);
    
    // 1. Get all flights for the day
    const flightsResponse = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: `
          SELECT 
            f.flight_iata,
            f.departure_scheduled,
            f.departure_actual,
            f.arrival_scheduled,
            f.arrival_estimated,
            f.passengers
          FROM mc.amadeus.flights f
          WHERE f.flight_date = '${date}'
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
    
    const flightsRaw = flightsResponse.data.result?.data_array || [];
    
    // Deduplicate flights by flight_iata (keep first occurrence)
    const seenFlights = new Set();
    const flights = flightsRaw.filter(flight => {
      const flightIata = flight[0]; // flight_iata is at index 0
      if (seenFlights.has(flightIata)) {
        return false; // Skip duplicate
      }
      seenFlights.add(flightIata);
      return true;
    });
    
    const totalFlights = flights.length;
    console.log(`Total unique flights: ${totalFlights} (deduplicated from ${flightsRaw.length} rows)`);
    
    // Calculate total passengers for the day (sum of all flights)
    let totalPassengersForDay = 0;
    let flightsWithPassengers = 0;
    flights.forEach(flight => {
      const passengers = Number(flight[5]) || 0; // passengers is at index 5
      if (passengers > 0) flightsWithPassengers++;
      totalPassengersForDay += passengers;
    });
    console.log(`Total passengers for day: ${totalPassengersForDay}, flights with passengers: ${flightsWithPassengers}/${totalFlights}`);
    
    // 2. Calculate delayed flights (delay > 20 minutes)
    // A flight is delayed if departure delay > 20min OR arrival delay > 20min
    const DELAY_THRESHOLD_MS = 20 * 60 * 1000; // 20 minutes in milliseconds
    const delayedFlights = flights.filter(flight => {
      const std = flight[1] ? new Date(flight[1]).getTime() : null;
      const etd = flight[2] ? new Date(flight[2]).getTime() : null;
      const sta = flight[3] ? new Date(flight[3]).getTime() : null;
      const eta = flight[4] ? new Date(flight[4]).getTime() : null;
      
      // Check departure delay
      const departureDelay = etd && std ? etd - std : 0;
      const hasDepartureDelay = departureDelay > DELAY_THRESHOLD_MS;
      
      // Check arrival delay
      const arrivalDelay = eta && sta ? eta - sta : 0;
      const hasArrivalDelay = arrivalDelay > DELAY_THRESHOLD_MS;
      
      return hasDepartureDelay || hasArrivalDelay;
    }).length;
    
    // 3. Get all events and their impact data
    const eventsResponse = await axios.post(
      `${DATABRICKS_HOST}/api/2.0/sql/statements/`,
      {
        statement: `
          SELECT *
          FROM mc.amadeus.events
          WHERE DATE(date) = '${date}'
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
    
    const events = eventsResponse.data.result?.data_array || [];
    const columnNames = eventsResponse.data.manifest?.schema?.columns || [];
    
    // 4. Get impact data for all events
    let totalFlightsAffected = 0;
    let totalPassengersAffected = 0;
    
    for (const eventRow of events) {
      const event = {};
      columnNames.forEach((col, idx) => {
        event[col.name] = eventRow[idx];
      });
      
      // Check for existing impact
      const impact = await getExistingImpact({
        event_date: event.date,
        event_timezone: event.timezone,
        event_notification_type: event.notification_type,
        event_impacted_area: event.impacted_area,
        event_expected_duration: event.expected_duration,
        event_description: event.description || ''
      });
      
      if (impact) {
        // Convert to numbers to avoid string concatenation
        const flightsAtRisk = Number(impact.impact?.flights_at_risk) || 0;
        const passengersAtRisk = Number(impact.impact?.passengers_at_risk) || 0;
        
        totalFlightsAffected += flightsAtRisk;
        totalPassengersAffected += passengersAtRisk;
        
        // Note: We don't need to sum passengers from affected flights here
        // because we're calculating percentage against total passengers for the day
      }
    }
    
    // Ensure all values are numbers
    totalFlightsAffected = Number(totalFlightsAffected) || 0;
    totalPassengersAffected = Number(totalPassengersAffected) || 0;
    totalPassengersForDay = Number(totalPassengersForDay) || 0;
    
    // Calculate percentages (return null if no data to show "--" instead of 0%)
    const disruptedFlightsPercent = totalFlights > 0 && totalFlightsAffected > 0 ? Math.round((totalFlightsAffected / totalFlights) * 100) : null;
    const delayedFlightsPercent = totalFlights > 0 && delayedFlights > 0 ? Math.round((delayedFlights / totalFlights) * 100) : null;
    const passengersImpactedPercent = totalPassengersForDay > 0 && totalPassengersAffected > 0 ? Math.round((totalPassengersAffected / totalPassengersForDay) * 100) : null;
    
    // For PAX TO BE RECOVERED: calculate percentage of impacted passengers that need recovery
    // For PAX RECOVERED: would need to track executed mitigations
    // For now, paxToBeRecovered is the percentage of impacted passengers that still need recovery (100% if none recovered)
    const paxToBeRecovered = totalPassengersAffected > 0 ? 100 : null; // 100% of impacted passengers need recovery
    const paxRecovered = null; // null until mitigation tracking is implemented
    
    res.json({
      disruptedFlightsPercent,
      delayedFlightsPercent,
      passengersImpactedPercent,
      paxToBeRecovered,
      paxRecovered,
      totalFlights,
      totalFlightsAffected,
      delayedFlights,
      totalPassengersAffected,
      totalPassengersForDay
    });
  } catch (error) {
    console.error('Error calculating overview stats:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to calculate overview statistics' });
  }
});

// Simple endpoint to check if impact exists (without analyzing)
app.post('/api/check-impact', async (req, res) => {
  try {
    const { date, timezone, expected_duration, notification_type, impacted_area, description } = req.body;
    
    console.log('check-impact called with:', { date, timezone, expected_duration, notification_type, impacted_area });
    
    const existingImpact = await getExistingImpact({
      event_date: date,
      event_timezone: timezone,
      event_notification_type: notification_type,
      event_impacted_area: impacted_area,
      event_expected_duration: expected_duration,
      event_description: description || ''
    });
    
    console.log('check-impact result:', existingImpact ? 'found' : 'not found');
    res.json(existingImpact); // Returns impact object or null
  } catch (error) {
    console.error('Error checking impact:', error);
    res.json(null);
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
    
    // Extract the mitigation data from the agent's response (ResponsesAgentResponse format)
    let textContent = '';
    
    // Try multiple response formats
    // Format 1: output array with OutputItem (message type with content)
    const output = response.data.output || [];
    if (output.length > 0) {
      // Look for message type outputs (final responses after tool execution)
      for (const outputItem of output) {
        if (outputItem.type === 'message' || (outputItem.content && Array.isArray(outputItem.content))) {
          if (Array.isArray(outputItem.content)) {
            const textItem = outputItem.content.find(item => item.type === 'output_text' || item.text);
            if (textItem) {
              textContent = textItem.text || textItem.content || '';
              break;
            } else if (outputItem.content[0] && typeof outputItem.content[0] === 'string') {
              textContent = outputItem.content[0];
              break;
            }
          } else if (typeof outputItem.content === 'string') {
            textContent = outputItem.content;
            break;
          }
        } else if (outputItem.text) {
          textContent = outputItem.text;
          break;
        }
      }
      
      // If no message found, check the last output item
      if (!textContent && output.length > 0) {
        const lastOutput = output[output.length - 1];
        if (lastOutput.content && Array.isArray(lastOutput.content)) {
          const textItem = lastOutput.content.find(item => item.type === 'output_text' || item.text);
          if (textItem) {
            textContent = textItem.text || textItem.content || '';
          } else if (lastOutput.content[0]) {
            textContent = lastOutput.content[0].text || lastOutput.content[0].content || '';
          }
        } else if (lastOutput.text) {
          textContent = lastOutput.text;
        }
      }
    }
    
    // Format 2: Direct text field
    if (!textContent && response.data.text) {
      textContent = response.data.text;
    }
    
    // Format 3: Check if output array contains function_call_output with successful JSON (not errors)
    if (!textContent && output.length > 0) {
      // Look backwards through outputs to find the last successful tool output
      for (let i = output.length - 1; i >= 0; i--) {
        const item = output[i];
        if (item.type === 'function_call_output' && item.output && !item.output.includes('Error:')) {
          // Try to extract JSON from the output
          const jsonMatch = item.output.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            try {
              // Validate it's valid JSON with mitigation_strategies
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.mitigation_strategies || parsed.strategies) {
                textContent = jsonMatch[0];
                break;
              }
            } catch (e) {
              // Not valid JSON, continue
            }
          }
        }
      }
    }
    
    // Format 4: Check parallel_tool_calls (if present)
    if (!textContent && response.data.parallel_tool_calls) {
      const toolCalls = response.data.parallel_tool_calls;
      for (const call of toolCalls) {
        if (call.type === 'function_call_output' && call.output && !call.output.includes('Error:')) {
          const jsonMatch = call.output.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            try {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed.mitigation_strategies || parsed.strategies) {
                textContent = jsonMatch[0];
                break;
              }
            } catch (e) {
              // Not valid JSON, continue
            }
          }
        }
      }
    }
    
    // Check for errors in function_call_output before trying to parse
    const errorOutputs = output.filter(item => 
      item.type === 'function_call_output' && 
      item.output && 
      (item.output.includes('Error:') || item.output.includes('PermissionDenied') || item.output.includes('permission'))
    );
    
    if (errorOutputs.length > 0) {
      const errorMessage = errorOutputs[0].output;
      console.error('Agent tool call returned error:', errorMessage);
      
      // Extract a user-friendly error message
      let userFriendlyError = 'The mitigation agent encountered an error.';
      if (errorMessage.includes('PermissionDenied')) {
        userFriendlyError = 'Permission denied: The agent does not have permission to access the required endpoint. Please check agent configuration.';
      } else if (errorMessage.includes('Error:')) {
        const errorMatch = errorMessage.match(/Error:\s*(.+?)(?:\n|$)/);
        if (errorMatch) {
          userFriendlyError = `Agent error: ${errorMatch[1]}`;
        }
      }
      
      return res.status(500).json({ 
        error: 'Failed to get mitigation recommendations',
        details: userFriendlyError,
        agentError: errorMessage.substring(0, 500) // Include first 500 chars for debugging
      });
    }
    
    if (!textContent) {
      // Check if agent is still processing (has incomplete function calls)
      // A function_call without a corresponding function_call_output means it's still executing
      const functionCalls = output.filter(item => item.type === 'function_call');
      const functionCallOutputs = output.filter(item => item.type === 'function_call_output');
      const hasIncompleteCalls = functionCalls.length > functionCallOutputs.length;
      
      // Also check if the last item is a function_call (not completed)
      const lastItem = output[output.length - 1];
      const isLastItemIncomplete = lastItem && lastItem.type === 'function_call';
      
      if (hasIncompleteCalls || isLastItemIncomplete) {
        console.error('Agent response appears incomplete - tool calls may still be executing');
        console.error(`Function calls: ${functionCalls.length}, Outputs: ${functionCallOutputs.length}`);
        return res.status(500).json({ 
          error: 'Agent is still processing. Please try again in a moment.',
          details: 'The agent is executing tools but has not completed yet. This may indicate the agent needs more time or there is an issue with the agent configuration.'
        });
      }
      
      console.error('No text content found in agent response.');
      console.error('Response keys:', Object.keys(response.data));
      console.error('Output array length:', output.length);
      console.error('Output types:', output.map(item => item.type || 'unknown'));
      console.error('Full response (first 3000 chars):', JSON.stringify(response.data, null, 2).substring(0, 3000));
      
      return res.status(500).json({ 
        error: 'Failed to get mitigation recommendations',
        details: 'Agent response format not recognized or agent encountered errors.',
        responseStructure: Object.keys(response.data),
        outputTypes: output.map(item => item.type || 'unknown')
      });
    }
    
    // Check if textContent is an error message (not JSON)
    if (textContent.includes('Error:') || textContent.includes('PermissionDenied') || 
        textContent.includes('unable to access') || textContent.includes('permission issue')) {
      console.error('Agent returned error message instead of JSON:', textContent.substring(0, 500));
      return res.status(500).json({ 
        error: 'Failed to get mitigation recommendations',
        details: 'The agent encountered an error while processing your request. This may be due to a configuration issue or permission problem.',
        agentMessage: textContent.substring(0, 1000)
      });
    }
    
    // Parse the JSON response
    let mitigationData;
    try {
      mitigationData = JSON.parse(textContent);
    } catch (parseError) {
      // Try to extract JSON from markdown code blocks
      const jsonMatch = textContent.match(/```json\n([\s\S]*?)\n```/) || textContent.match(/```\n([\s\S]*?)\n```/);
      if (jsonMatch) {
        mitigationData = JSON.parse(jsonMatch[1]);
      } else {
        console.error('Could not parse JSON from mitigation agent response:', textContent.substring(0, 500));
        // Check if it's an error message
        if (textContent.includes('Error') || textContent.includes('unable') || textContent.includes('permission')) {
          return res.status(500).json({ 
            error: 'Failed to get mitigation recommendations',
            details: 'The agent returned an error message instead of mitigation strategies.',
            agentMessage: textContent.substring(0, 1000)
          });
        }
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
    
    // Filter to only return recommended strategies
    if (mitigationData.mitigation_strategies) {
      mitigationData.mitigation_strategies = mitigationData.mitigation_strategies.filter(s => s.recommended === true || s.recommended === 'true');
    }
    
    res.json(mitigationData);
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
  const timestamp = new Date().toISOString();
  try {
    const { date, flight_number, strategy } = req.body;
    
    console.log(`[${timestamp}] [EXECUTE] Received execute-mitigation request`, {
      date,
      flight_number,
      strategy,
      body: req.body
    });
    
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
    // Override with LOCAL_MCP_SERVER_URL if set (for local dev), otherwise use MCP_SERVER_URL or default to localhost:8001
    const MCP_SERVER_URL = process.env.LOCAL_MCP_SERVER_URL || process.env.MCP_SERVER_URL || 'http://localhost:8001';
    
    // Call MCP server REST endpoint
    console.log(`[${timestamp}] [EXECUTE] Calling MCP server`, {
      url: `${MCP_SERVER_URL}/api/execute/${strategyUrl}`,
      payload: { flight_number, date },
      strategyUrl
    });
    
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
    
    console.log(`[${timestamp}] [EXECUTE] MCP server response`, {
      status: mcpResponse.status,
      data: mcpResponse.data
    });
    
    if (mcpResponse.status !== 200) {
      console.error(`[${timestamp}] [EXECUTE] MCP server returned non-200 status`, {
        status: mcpResponse.status,
        data: mcpResponse.data
      });
      return res.status(mcpResponse.status).json({ error: 'Failed to execute mitigation scenario', details: mcpResponse.data });
    }
    
    if (mcpResponse.data.status === 'error') {
      console.error(`[${timestamp}] [EXECUTE] MCP server error`, {
        message: mcpResponse.data.message,
        data: mcpResponse.data
      });
      return res.status(500).json({ error: 'Failed to execute mitigation scenario', details: mcpResponse.data.message });
    }
    
    console.log(`[${timestamp}] [EXECUTE] Successfully executed mitigation scenario via MCP`, {
      message: mcpResponse.data.message
    });
    res.json({ success: true, message: mcpResponse.data.message });
  } catch (error) {
    console.error(`[${timestamp}] [EXECUTE] Error executing mitigation via MCP`, {
      message: error.message,
      response: error.response?.data,
      status: error.response?.status,
      stack: error.stack
    });
    res.status(500).json({ error: 'Failed to execute mitigation scenario', details: error.response?.data || error.message });
  }
});

// Endpoint to accept a mitigation scenario
app.post('/api/accept-mitigation', async (req, res) => {
  const timestamp = new Date().toISOString();
  try {
    const { date, flight_number, strategy, accepted_by } = req.body;
    
    console.log(`[${timestamp}] [ACCEPT] Received accept-mitigation request`, {
      date,
      flight_number,
      strategy,
      accepted_by,
      body: req.body
    });
    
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
    
    console.log(`[${timestamp}] [ACCEPT] Executing SQL update query`, {
      query: updateQuery.substring(0, 200) + '...'
    });
    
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
    
    console.log(`[${timestamp}] [ACCEPT] Databricks SQL response`, {
      state: response.data.status?.state,
      hasError: !!response.data.status?.error
    });
    
    if (response.data.status?.state === 'FAILED') {
      console.error(`[${timestamp}] [ACCEPT] Failed to accept mitigation`, {
        error: response.data.status.error,
        fullResponse: response.data
      });
      return res.status(500).json({ error: 'Failed to accept mitigation scenario', details: response.data.status.error });
    }
    
    // Check how many rows were affected
    const rowsAffected = response.data.result?.data_array?.[0]?.[0] || 0;
    console.log(`[${timestamp}] [ACCEPT] Update query affected ${rowsAffected} rows`);
    
    if (rowsAffected === 0) {
      console.warn(`[${timestamp}] [ACCEPT] No rows were updated - check if the WHERE clause matches any records`, {
        date,
        flight_number,
        strategy
      });
      return res.status(404).json({ error: 'No matching records found to update' });
    }
    
    console.log(`[${timestamp}] [ACCEPT] Successfully accepted mitigation scenario`, {
      rowsAffected
    });
    res.json({ success: true, rowsAffected });
  } catch (error) {
    console.error(`[${timestamp}] [ACCEPT] Error accepting mitigation`, {
      message: error.message,
      stack: error.stack,
      response: error.response?.data
    });
    res.status(500).json({ error: 'Failed to accept mitigation scenario', details: error.message });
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
    
    // event_date - compare dates (handle both timestamp and date strings)
    // Use DATE() function to match on date part only, not exact timestamp
    conditions.push(`DATE(event_date) = DATE('${event_date}')`);
    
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
    
    // Filter to only return recommended strategies
    const recommendedStrategies = mitigationStrategies.filter(s => s.recommended === true || s.recommended === 'true');
    
    return {
      mitigation_strategies: recommendedStrategies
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
// Disable caching for static files in development
app.use(express.static(path.join(__dirname, 'dist'), {
  setHeaders: (res, path) => {
    if (path.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    if (path.endsWith('.js') || path.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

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

