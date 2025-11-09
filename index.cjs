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
          FROM users.elghali_benchekroun.amadeus_aviationstack_flights
          ${date ? `WHERE flight_date = '${date}'` : ''}
          LIMIT 50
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
      aircraftType: 'N/A', // Not in DB
      status: row[7] || 'Unknown',
      paxImpacted: row[8] > 10 ? Math.floor(Math.random() * 150) : 0, // Mock based on delay
      paxRecovered: row[8] > 10 ? Math.floor(Math.random() * 100) : 0 // Mock based on delay
    }));
    
    res.json(mapped);
  } catch (error) {
    console.error('Error querying Databricks:', error.response?.data || error.message);
    res.status(500).json({ error: 'Failed to fetch flights' });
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

