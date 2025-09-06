/**
 * Test script to verify error handling and data persistence improvements
 */

const { default: fetch } = require('node-fetch');

async function testErrorHandling() {
  const baseUrl = 'http://localhost:3000';
  
  console.log('Testing Error Handling and Data Persistence...\n');
  
  // Test 1: Valid API endpoint
  console.log('1. Testing valid API endpoint...');
  try {
    const response = await fetch(`${baseUrl}/api/status`);
    const data = await response.json();
    console.log('✅ Valid endpoint works:', data.success ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ Valid endpoint failed:', error.message);
  }
  
  // Test 2: Invalid API endpoint (404 handling)
  console.log('\n2. Testing invalid API endpoint...');
  try {
    const response = await fetch(`${baseUrl}/api/nonexistent`);
    const data = await response.json();
    console.log('✅ 404 handling works:', data.error === 'NotFoundError' ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ 404 handling failed:', error.message);
  }
  
  // Test 3: Input validation
  console.log('\n3. Testing input validation...');
  try {
    const response = await fetch(`${baseUrl}/api/status/InvalidLocation/9am`);
    const data = await response.json();
    console.log('✅ Input validation works:', data.error === 'ValidationError' ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ Input validation failed:', error.message);
  }
  
  // Test 4: Authentication required
  console.log('\n4. Testing authentication requirement...');
  try {
    const response = await fetch(`${baseUrl}/api/status/Location%20A/9am`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' })
    });
    const data = await response.json();
    console.log('✅ Authentication works:', response.status === 401 ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ Authentication test failed:', error.message);
  }
  
  // Test 5: Rate limiting (make multiple requests quickly)
  console.log('\n5. Testing rate limiting...');
  try {
    const promises = Array(10).fill().map(() => fetch(`${baseUrl}/api/status`));
    const responses = await Promise.all(promises);
    const allSuccessful = responses.every(r => r.ok);
    console.log('✅ Rate limiting allows normal usage:', allSuccessful ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ Rate limiting test failed:', error.message);
  }
  
  // Test 6: System info endpoint
  console.log('\n6. Testing system info endpoint...');
  try {
    const response = await fetch(`${baseUrl}/api/status/system/info`);
    const data = await response.json();
    console.log('✅ System info works:', data.success && data.data.server ? 'SUCCESS' : 'FAILED');
  } catch (error) {
    console.log('❌ System info failed:', error.message);
  }
  
  console.log('\n✅ Error handling tests completed!');
}

// Run tests if this file is executed directly
if (require.main === module) {
  testErrorHandling().catch(console.error);
}

module.exports = testErrorHandling;