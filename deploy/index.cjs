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
    const { date, timezone, expected_duration, notification_type, impacted_area } = req.body;
    
    console.log('Analyzing impact for event:', { date, notification_type, impacted_area });
    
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
      bags
    } = req.body;
    
    console.log('Getting mitigation for flight:', { flight_number, airport, movement });
    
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

// Example proxy for other API endpoints you might need
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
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

