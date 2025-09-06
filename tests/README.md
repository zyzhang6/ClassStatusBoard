# Test Suite Documentation

This directory contains a comprehensive test suite for the Class Status Dashboard application.

## Test Structure

```
tests/
├── jest.config.js          # Jest configuration
├── setup.js                # Global test setup
├── utils/
│   └── testHelpers.js      # Test utilities and helpers
├── unit/                   # Unit tests
│   ├── repositories/       # Database repository tests
│   └── routes/            # API route tests
├── integration/            # Integration tests
│   └── websocket.test.js  # WebSocket communication tests
├── e2e/                   # End-to-end tests
│   ├── parentDashboard.test.js  # Parent dashboard workflow
│   └── coachDashboard.test.js   # Coach dashboard workflow
└── security/              # Security tests
    └── authentication.test.js   # Authentication security tests
```

## Test Categories

### Unit Tests
- **Repository Tests**: Test database operations and data models
- **Route Tests**: Test API endpoints and middleware
- **Service Tests**: Test business logic and utilities

### Integration Tests
- **WebSocket Tests**: Test real-time communication between server and clients
- **API Integration**: Test complete request/response cycles
- **Database Integration**: Test data persistence and retrieval

### End-to-End Tests
- **Parent Dashboard**: Test complete user workflow for viewing class status
- **Coach Dashboard**: Test authentication and status update workflows
- **Cross-browser Testing**: Ensure compatibility across different environments

### Security Tests
- **Authentication**: Test login security, password hashing, JWT tokens
- **Authorization**: Test access control and permission validation
- **Input Validation**: Test protection against injection attacks
- **Session Management**: Test token handling and session security

## Running Tests

### All Tests
```bash
npm test
```

### Specific Test Categories
```bash
npm run test:unit        # Run unit tests only
npm run test:integration # Run integration tests only
npm run test:e2e        # Run end-to-end tests only
npm run test:security   # Run security tests only
```

### Development
```bash
npm run test:watch      # Run tests in watch mode
npm run test:coverage   # Run tests with coverage report
```

## Test Environment

Tests run in an isolated environment with:
- Separate test database (SQLite in-memory or file-based)
- Mock WebSocket connections
- Simulated DOM environment (JSDOM)
- Test-specific configuration

## Test Data

### Seeded Data
- 20 class status records (5 locations × 4 time slots)
- 3 test coaches with different credentials
- Mock authentication tokens

### Test Helpers
The `TestHelpers` class provides utilities for:
- Database initialization and cleanup
- Test data seeding
- Server setup and teardown
- HTTP request helpers
- WebSocket client simulation

## Coverage Requirements

The test suite aims for:
- **Unit Tests**: >90% code coverage
- **Integration Tests**: All API endpoints and WebSocket events
- **E2E Tests**: Complete user workflows
- **Security Tests**: All authentication and authorization flows

## Best Practices

### Test Isolation
- Each test runs with fresh data
- Database is reset between tests
- No shared state between tests

### Async Testing
- Proper handling of promises and async operations
- Timeout configuration for long-running operations
- Cleanup of resources after tests

### Error Testing
- Test both success and failure scenarios
- Validate error messages and status codes
- Test edge cases and boundary conditions

### Performance Testing
- Monitor test execution time
- Test with multiple concurrent operations
- Validate system behavior under load

## Troubleshooting

### Common Issues

1. **Database Lock Errors**
   - Ensure proper cleanup in `afterEach` hooks
   - Check for unclosed database connections

2. **WebSocket Connection Errors**
   - Verify server is started before client connections
   - Ensure proper cleanup of socket connections

3. **Timeout Errors**
   - Increase Jest timeout for slow operations
   - Check for hanging promises or callbacks

4. **Port Conflicts**
   - Tests use random ports to avoid conflicts
   - Ensure proper server cleanup

### Debugging Tests

```bash
# Run specific test file
npx jest tests/unit/repositories/classStatusRepository.test.js

# Run with verbose output
npx jest --verbose

# Run with debugging
node --inspect-brk node_modules/.bin/jest --runInBand
```

## Continuous Integration

Tests are designed to run in CI environments:
- No external dependencies
- Deterministic test data
- Proper cleanup and resource management
- Clear error reporting

## Contributing

When adding new features:
1. Write tests first (TDD approach)
2. Ensure all test categories are covered
3. Update test documentation
4. Verify tests pass in isolation and as a suite
5. Check test coverage meets requirements