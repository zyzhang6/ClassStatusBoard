/**
 * Jest setup file for test environment configuration
 */

const path = require('path');
const fs = require('fs');

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing-only';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-for-testing-only';

// Create test database directory if it doesn't exist
const testDataDir = path.join(__dirname, '../data/test');
if (!fs.existsSync(testDataDir)) {
  fs.mkdirSync(testDataDir, { recursive: true });
}

// Global test timeout
jest.setTimeout(10000);

// Mock console methods to reduce noise in tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

// Global test utilities
global.testUtils = {
  delay: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  
  // Generate test data
  generateTestClassStatus: (location = 'Location A', timeslot = '9am', status = 'active') => ({
    id: `${location}_${timeslot}`,
    location,
    timeslot,
    status,
    last_updated: new Date().toISOString(),
    updated_by: 'test'
  }),
  
  generateTestCoach: (username = 'testcoach', id = 1) => ({
    id,
    username,
    created_at: new Date().toISOString()
  })
};

// Cleanup function for after each test
afterEach(async () => {
  // Clear any test database files
  const testDbPath = path.join(__dirname, '../data/test/class_status_test.db');
  if (fs.existsSync(testDbPath)) {
    try {
      fs.unlinkSync(testDbPath);
    } catch (error) {
      // Ignore cleanup errors
    }
  }
});