const http = require('http');

/**
 * Simple HTTP client for testing API endpoints
 */
function makeRequest(options, data = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          const jsonBody = JSON.parse(body);
          resolve({ status: res.statusCode, headers: res.headers, body: jsonBody });
        } catch (error) {
          resolve({ status: res.statusCode, headers: res.headers, body: body });
        }
      });
    });

    req.on('error', reject);
    
    if (data) {
      req.write(JSON.stringify(data));
    }
    
    req.end();
  });
}

/**
 * Test authentication API endpoints
 */
async function testAuthAPI() {
  console.log('Testing Authentication API Endpoints...\n');
  
  const baseOptions = {
    hostname: 'localhost',
    port: 3000,
    headers: {
      'Content-Type': 'application/json'
    }
  };

  try {
    // Test 1: Login with valid credentials
    console.log('1. Testing login with valid credentials...');
    const loginResponse = await makeRequest({
      ...baseOptions,
      path: '/api/auth/login',
      method: 'POST'
    }, {
      username: 'admin',
      password: 'admin123'
    });

    if (loginResponse.status === 200 && loginResponse.body.success) {
      console.log('✓ Login successful');
      console.log('  Token received:', loginResponse.body.data.tokens.accessToken.substring(0, 50) + '...');
      
      const token = loginResponse.body.data.tokens.accessToken;
      
      // Test 2: Verify token
      console.log('\n2. Testing token verification...');
      const verifyResponse = await makeRequest({
        ...baseOptions,
        path: '/api/auth/verify',
        method: 'GET',
        headers: {
          ...baseOptions.headers,
          'Authorization': `Bearer ${token}`
        }
      });

      if (verifyResponse.status === 200 && verifyResponse.body.success) {
        console.log('✓ Token verification successful');
        console.log('  Coach data:', verifyResponse.body.data.coach);
      } else {
        console.log('✗ Token verification failed:', verifyResponse.body);
      }

      // Test 3: Access protected route (update status)
      console.log('\n3. Testing protected route access...');
      const updateResponse = await makeRequest({
        ...baseOptions,
        path: '/api/status/Location%20A/9am',
        method: 'PUT',
        headers: {
          ...baseOptions.headers,
          'Authorization': `Bearer ${token}`
        }
      }, {
        status: 'cancelled'
      });

      if (updateResponse.status === 200 && updateResponse.body.success) {
        console.log('✓ Protected route access successful');
        console.log('  Status updated:', updateResponse.body.data);
      } else {
        console.log('✗ Protected route access failed:', updateResponse.body);
      }

    } else {
      console.log('✗ Login failed:', loginResponse.body);
    }

    // Test 4: Login with invalid credentials
    console.log('\n4. Testing login with invalid credentials...');
    const invalidLoginResponse = await makeRequest({
      ...baseOptions,
      path: '/api/auth/login',
      method: 'POST'
    }, {
      username: 'admin',
      password: 'wrongpassword'
    });

    if (invalidLoginResponse.status === 401) {
      console.log('✓ Invalid login correctly rejected');
    } else {
      console.log('✗ Invalid login not properly rejected:', invalidLoginResponse.body);
    }

    // Test 5: Access protected route without token
    console.log('\n5. Testing protected route without authentication...');
    const noAuthResponse = await makeRequest({
      ...baseOptions,
      path: '/api/status/Location%20A/10am',
      method: 'PUT'
    }, {
      status: 'active'
    });

    if (noAuthResponse.status === 401) {
      console.log('✓ Protected route correctly requires authentication');
    } else {
      console.log('✗ Protected route should require authentication:', noAuthResponse.body);
    }

    console.log('\n✅ Authentication API tests completed!');

  } catch (error) {
    console.error('❌ API test failed:', error);
  }
}

// Export for use in other tests
module.exports = { testAuthAPI };

// Run if executed directly
if (require.main === module) {
  console.log('Starting server for API tests...');
  
  // Start server
  const server = require('./server.js');
  
  // Wait for server to start, then run tests
  setTimeout(async () => {
    try {
      await testAuthAPI();
    } catch (error) {
      console.error('Test error:', error);
    } finally {
      process.exit(0);
    }
  }, 3000);
}