#!/usr/bin/env node

/**
 * Test runner script for the Class Status Dashboard
 * Provides a convenient way to run different test suites
 */

const { spawn } = require('child_process');
const path = require('path');

// ANSI color codes for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

function colorize(text, color) {
  return `${colors[color]}${text}${colors.reset}`;
}

function printHeader(title) {
  console.log('\n' + '='.repeat(60));
  console.log(colorize(title, 'cyan'));
  console.log('='.repeat(60) + '\n');
}

function printSection(title) {
  console.log(colorize(`\n${title}`, 'yellow'));
  console.log('-'.repeat(title.length));
}

async function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: true,
      ...options
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve(code);
      } else {
        reject(new Error(`Command failed with exit code ${code}`));
      }
    });

    child.on('error', (error) => {
      reject(error);
    });
  });
}

async function runTestSuite(suiteName, testPath, description) {
  printSection(`Running ${suiteName}`);
  console.log(colorize(description, 'blue'));
  
  try {
    const startTime = Date.now();
    await runCommand('npx', ['jest', '--config', 'tests/jest.config.js', testPath]);
    const duration = Date.now() - startTime;
    
    console.log(colorize(`✅ ${suiteName} completed successfully in ${duration}ms`, 'green'));
    return true;
  } catch (error) {
    console.log(colorize(`❌ ${suiteName} failed: ${error.message}`, 'red'));
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'all';

  printHeader('Class Status Dashboard Test Suite');

  // Change to project root directory
  process.chdir(path.join(__dirname, '..'));

  const testSuites = {
    unit: {
      path: 'tests/unit',
      description: 'Testing individual components, repositories, and routes'
    },
    integration: {
      path: 'tests/integration',
      description: 'Testing WebSocket communication and API integration'
    },
    e2e: {
      path: 'tests/e2e',
      description: 'Testing complete user workflows for parent and coach dashboards'
    },
    security: {
      path: 'tests/security',
      description: 'Testing authentication, authorization, and security measures'
    }
  };

  let results = [];

  try {
    switch (command) {
      case 'all':
        console.log(colorize('Running all test suites...', 'bright'));
        
        for (const [name, config] of Object.entries(testSuites)) {
          const success = await runTestSuite(
            `${name.charAt(0).toUpperCase() + name.slice(1)} Tests`,
            config.path,
            config.description
          );
          results.push({ name, success });
        }
        break;

      case 'unit':
      case 'integration':
      case 'e2e':
      case 'security':
        if (testSuites[command]) {
          const config = testSuites[command];
          const success = await runTestSuite(
            `${command.charAt(0).toUpperCase() + command.slice(1)} Tests`,
            config.path,
            config.description
          );
          results.push({ name: command, success });
        } else {
          console.log(colorize(`Unknown test suite: ${command}`, 'red'));
          process.exit(1);
        }
        break;

      case 'coverage':
        printSection('Running Tests with Coverage');
        console.log(colorize('Generating code coverage report...', 'blue'));
        
        try {
          await runCommand('npx', ['jest', '--config', 'tests/jest.config.js', '--coverage']);
          console.log(colorize('✅ Coverage report generated successfully', 'green'));
          console.log(colorize('📊 Check tests/coverage/lcov-report/index.html for detailed report', 'cyan'));
        } catch (error) {
          console.log(colorize(`❌ Coverage generation failed: ${error.message}`, 'red'));
          process.exit(1);
        }
        break;

      case 'watch':
        printSection('Running Tests in Watch Mode');
        console.log(colorize('Tests will re-run when files change. Press Ctrl+C to exit.', 'blue'));
        
        try {
          await runCommand('npx', ['jest', '--config', 'tests/jest.config.js', '--watch']);
        } catch (error) {
          console.log(colorize(`❌ Watch mode failed: ${error.message}`, 'red'));
          process.exit(1);
        }
        break;

      case 'help':
      case '--help':
      case '-h':
        printUsage();
        break;

      default:
        console.log(colorize(`Unknown command: ${command}`, 'red'));
        printUsage();
        process.exit(1);
    }

    // Print summary for multi-suite runs
    if (results.length > 1) {
      printSection('Test Summary');
      
      const passed = results.filter(r => r.success).length;
      const failed = results.filter(r => r.success === false).length;
      
      results.forEach(result => {
        const status = result.success ? '✅' : '❌';
        const color = result.success ? 'green' : 'red';
        console.log(colorize(`${status} ${result.name}`, color));
      });
      
      console.log(`\n${colorize('Total:', 'bright')} ${passed} passed, ${failed} failed`);
      
      if (failed > 0) {
        console.log(colorize('\n❌ Some tests failed. Please check the output above.', 'red'));
        process.exit(1);
      } else {
        console.log(colorize('\n🎉 All tests passed successfully!', 'green'));
      }
    }

  } catch (error) {
    console.log(colorize(`\n❌ Test execution failed: ${error.message}`, 'red'));
    process.exit(1);
  }
}

function printUsage() {
  console.log(colorize('Usage:', 'bright'));
  console.log('  node tests/runTests.js [command]');
  console.log('');
  console.log(colorize('Commands:', 'bright'));
  console.log('  all         Run all test suites (default)');
  console.log('  unit        Run unit tests only');
  console.log('  integration Run integration tests only');
  console.log('  e2e         Run end-to-end tests only');
  console.log('  security    Run security tests only');
  console.log('  coverage    Run tests with coverage report');
  console.log('  watch       Run tests in watch mode');
  console.log('  help        Show this help message');
  console.log('');
  console.log(colorize('Examples:', 'bright'));
  console.log('  node tests/runTests.js');
  console.log('  node tests/runTests.js unit');
  console.log('  node tests/runTests.js coverage');
  console.log('  npm test');
  console.log('  npm run test:unit');
}

// Handle process termination gracefully
process.on('SIGINT', () => {
  console.log(colorize('\n\n👋 Test execution interrupted by user', 'yellow'));
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log(colorize('\n\n👋 Test execution terminated', 'yellow'));
  process.exit(0);
});

// Run the main function
if (require.main === module) {
  main().catch(error => {
    console.error(colorize(`\n💥 Unexpected error: ${error.message}`, 'red'));
    process.exit(1);
  });
}

module.exports = { runTestSuite, runCommand };