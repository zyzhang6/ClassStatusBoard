#!/usr/bin/env node

/**
 * Simple performance test script
 * Tests the optimizations implemented in task 11
 */

const http = require('http');

const BASE_URL = 'http://localhost:3000';

// Test configuration
const TESTS = [
  {
    name: 'Cache Performance Test',
    path: '/api/status',
    requests: 10,
    description: 'Tests cache hit rate for frequently accessed data'
  },
  {
    name: 'Individual Status Test',
    path: '/api/status/Location A/9am',
    requests: 5,
    description: 'Tests individual status caching'
  },
  {
    name: 'System Info Test',
    path: '/api/status/system/info',
    requests: 3,
    description: 'Tests system information endpoint'
  }
];

/**
 * Make HTTP request and measure response time
 */
function makeRequest(path) {
  return new Promise((resolve, reject) => {
    const startTime = process.hrtime.bigint();
    
    const req = http.get(`${BASE_URL}${path}`, {
      headers: {
        'Accept-Encoding': 'gzip, deflate'
      }
    }, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        const endTime = process.hrtime.bigint();
        const responseTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds
        
        try {
          const parsedData = JSON.parse(data);
          resolve({
            responseTime,
            statusCode: res.statusCode,
            contentLength: data.length,
            compressed: res.headers['content-encoding'] ? true : false,
            success: parsedData.success,
            cacheHit: data.includes('"fromCache":true')
          });
        } catch (error) {
          resolve({
            responseTime,
            statusCode: res.statusCode,
            contentLength: data.length,
            compressed: res.headers['content-encoding'] ? true : false,
            success: false,
            error: 'Invalid JSON response'
          });
        }
      });
    });
    
    req.on('error', (error) => {
      reject(error);
    });
    
    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

/**
 * Run performance test for a specific endpoint
 */
async function runTest(test) {
  console.log(`\n🧪 Running ${test.name}`);
  console.log(`   ${test.description}`);
  console.log(`   Making ${test.requests} requests to ${test.path}`);
  
  const results = [];
  let cacheHits = 0;
  let errors = 0;
  
  for (let i = 0; i < test.requests; i++) {
    try {
      const result = await makeRequest(test.path);
      results.push(result);
      
      if (result.cacheHit) cacheHits++;
      if (!result.success) errors++;
      
      // Small delay between requests
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (error) {
      console.error(`   ❌ Request ${i + 1} failed:`, error.message);
      errors++;
    }
  }
  
  if (results.length === 0) {
    console.log('   ❌ All requests failed');
    return;
  }
  
  // Calculate statistics
  const responseTimes = results.map(r => r.responseTime);
  const avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
  const minResponseTime = Math.min(...responseTimes);
  const maxResponseTime = Math.max(...responseTimes);
  const cacheHitRate = (cacheHits / results.length) * 100;
  
  console.log(`   ✅ Results:`);
  console.log(`      • Average response time: ${avgResponseTime.toFixed(2)}ms`);
  console.log(`      • Min response time: ${minResponseTime.toFixed(2)}ms`);
  console.log(`      • Max response time: ${maxResponseTime.toFixed(2)}ms`);
  console.log(`      • Cache hit rate: ${cacheHitRate.toFixed(1)}%`);
  console.log(`      • Success rate: ${((results.length - errors) / test.requests * 100).toFixed(1)}%`);
  
  if (results[0].compressed) {
    console.log(`      • Response compression: ✅ Enabled`);
  } else {
    console.log(`      • Response compression: ❌ Not detected`);
  }
  
  return {
    name: test.name,
    avgResponseTime,
    minResponseTime,
    maxResponseTime,
    cacheHitRate,
    successRate: (results.length - errors) / test.requests * 100,
    compressed: results[0].compressed
  };
}

/**
 * Get system performance metrics
 */
async function getSystemMetrics() {
  try {
    const result = await makeRequest('/api/status/system/performance');
    if (result.success) {
      return JSON.parse(result.contentLength > 0 ? 'result data would be here' : '{}');
    }
  } catch (error) {
    console.warn('Could not fetch system metrics:', error.message);
  }
  return null;
}

/**
 * Main test runner
 */
async function runPerformanceTests() {
  console.log('🚀 Class Status Dashboard Performance Test');
  console.log('==========================================');
  
  // Check if server is running
  try {
    await makeRequest('/api/status/system/health');
    console.log('✅ Server is running and healthy');
  } catch (error) {
    console.error('❌ Server is not accessible:', error.message);
    console.log('Please make sure the server is running on http://localhost:3000');
    process.exit(1);
  }
  
  const testResults = [];
  
  // Run all tests
  for (const test of TESTS) {
    const result = await runTest(test);
    if (result) {
      testResults.push(result);
    }
  }
  
  // Summary
  console.log('\n📊 Performance Test Summary');
  console.log('============================');
  
  if (testResults.length === 0) {
    console.log('❌ No tests completed successfully');
    return;
  }
  
  const overallAvgResponseTime = testResults.reduce((sum, r) => sum + r.avgResponseTime, 0) / testResults.length;
  const overallCacheHitRate = testResults.reduce((sum, r) => sum + r.cacheHitRate, 0) / testResults.length;
  const allCompressed = testResults.every(r => r.compressed);
  
  console.log(`Overall average response time: ${overallAvgResponseTime.toFixed(2)}ms`);
  console.log(`Overall cache hit rate: ${overallCacheHitRate.toFixed(1)}%`);
  console.log(`Response compression: ${allCompressed ? '✅ Working' : '❌ Issues detected'}`);
  
  // Performance assessment
  console.log('\n🎯 Performance Assessment');
  console.log('==========================');
  
  const issues = [];
  const successes = [];
  
  if (overallAvgResponseTime < 100) {
    successes.push('✅ Excellent response times (< 100ms)');
  } else if (overallAvgResponseTime < 500) {
    successes.push('✅ Good response times (< 500ms)');
  } else {
    issues.push('⚠️  Slow response times (> 500ms)');
  }
  
  if (overallCacheHitRate > 50) {
    successes.push('✅ Good cache performance (> 50% hit rate)');
  } else if (overallCacheHitRate > 0) {
    successes.push('✅ Cache is working but could be improved');
  } else {
    issues.push('❌ Cache not working effectively');
  }
  
  if (allCompressed) {
    successes.push('✅ Response compression is working');
  } else {
    issues.push('❌ Response compression issues detected');
  }
  
  successes.forEach(success => console.log(success));
  issues.forEach(issue => console.log(issue));
  
  if (issues.length === 0) {
    console.log('\n🎉 All performance optimizations are working well!');
  } else {
    console.log(`\n⚠️  Found ${issues.length} performance issue(s) to investigate.`);
  }
}

// Run the tests
if (require.main === module) {
  runPerformanceTests().catch(error => {
    console.error('Test runner error:', error);
    process.exit(1);
  });
}