const axios = require('axios');

// Test the mitigation endpoint
async function testMitigationEndpoint() {
  try {
    console.log('🧪 Testing /api/mitigate endpoint...\n');
    
    const testPayload = {
      impacted_area: "Terminal 2",
      expected_duration: "2 hours",
      notification_type: "Weather Alert",
      date: "2025-10-05",
      timezone: "UTC",
      flight_number: "AA123",
      airport: "JFK",
      city: "New York",
      movement: "Departure",
      passengers: 150,
      bags: 200,
      event_description: "Severe weather conditions affecting operations"
    };
    
    console.log('📤 Sending request:', JSON.stringify(testPayload, null, 2));
    console.log('\n');
    
    const response = await axios.post('http://localhost:8000/api/mitigate', testPayload, {
      headers: {
        'Content-Type': 'application/json'
      },
      timeout: 60000 // 60 second timeout
    });
    
    console.log('✅ Response Status:', response.status);
    console.log('📥 Response Data:', JSON.stringify(response.data, null, 2));
    
    // Check if we got mitigation strategies
    if (response.data.mitigation_strategies && response.data.mitigation_strategies.length > 0) {
      console.log('\n✅ SUCCESS: Got mitigation strategies!');
      console.log(`   Found ${response.data.mitigation_strategies.length} strategies`);
      response.data.mitigation_strategies.forEach((strategy, idx) => {
        console.log(`   ${idx + 1}. ${strategy.strategy} (${strategy.recommended ? 'Recommended' : 'Not Recommended'})`);
      });
    } else if (response.data.error) {
      console.log('\n❌ ERROR:', response.data.error);
      if (response.data.details) {
        console.log('   Details:', response.data.details);
      }
    } else {
      console.log('\n⚠️  WARNING: Response received but no mitigation_strategies found');
      console.log('   Response structure:', Object.keys(response.data));
    }
    
  } catch (error) {
    console.error('\n❌ ERROR:', error.message);
    if (error.response) {
      console.error('   Status:', error.response.status);
      console.error('   Data:', JSON.stringify(error.response.data, null, 2));
    } else if (error.request) {
      console.error('   No response received. Is the server running on port 8000?');
    }
    process.exit(1);
  }
}

testMitigationEndpoint();

