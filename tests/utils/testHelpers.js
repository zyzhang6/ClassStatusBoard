/**
 * Test helper utilities for seeding data and cleanup
 */

const path = require('path');
const fs = require('fs');
const ClassStatusRepository = require('../../backend/database/classStatusRepository');
const CoachRepository = require('../../backend/database/coachRepository');

class TestHelpers {
  constructor() {
    this.testDbPath = path.join(__dirname, '../../data/test');
    this.classStatusRepo = null;
    this.coachRepo = null;
  }

  /**
   * Initialize test database repositories
   */
  async initializeTestDb() {
    // Ensure test directory exists
    if (!fs.existsSync(this.testDbPath)) {
      fs.mkdirSync(this.testDbPath, { recursive: true });
    }

    // Initialize repositories with test database
    this.classStatusRepo = new ClassStatusRepository(path.join(this.testDbPath, 'class_status_test.db'));
    this.coachRepo = new CoachRepository(path.join(this.testDbPath, 'class_status_test.db'));

    await this.classStatusRepo.initialize();
    await this.coachRepo.initialize();

    return { classStatusRepo: this.classStatusRepo, coachRepo: this.coachRepo };
  }

  /**
   * Seed test data for class statuses
   */
  async seedClassStatuses() {
    if (!this.classStatusRepo) {
      throw new Error('Test database not initialized. Call initializeTestDb() first.');
    }

    const locations = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
    const timeslots = ['9am', '10am', '11am', '12pm'];
    const seedData = [];

    for (const location of locations) {
      for (const timeslot of timeslots) {
        seedData.push({
          location,
          timeslot,
          status: 'active',
          updated_by: 'system'
        });
      }
    }

    // Insert seed data
    for (const data of seedData) {
      await this.classStatusRepo.updateClassStatus(
        data.location,
        data.timeslot,
        data.status,
        data.updated_by
      );
    }

    return seedData;
  }

  /**
   * Seed test coaches
   */
  async seedCoaches() {
    if (!this.coachRepo) {
      throw new Error('Test database not initialized. Call initializeTestDb() first.');
    }

    const testCoaches = [
      { username: 'admin', password: 'admin123' },
      { username: 'testcoach', password: 'testpass123' },
      { username: 'coach1', password: 'password1' }
    ];

    const createdCoaches = [];
    for (const coach of testCoaches) {
      try {
        const created = await this.coachRepo.createCoach(coach.username, coach.password);
        createdCoaches.push(created);
      } catch (error) {
        if (error.name !== 'ValidationError') {
          throw error;
        }
        // Coach already exists, get existing coach
        const existing = await this.coachRepo.verifyPassword(coach.username, coach.password);
        if (existing) {
          createdCoaches.push(existing);
        }
      }
    }

    return createdCoaches;
  }

  /**
   * Clean up test database
   */
  async cleanup() {
    try {
      if (this.classStatusRepo) {
        await this.classStatusRepo.close();
        this.classStatusRepo = null;
      }
      if (this.coachRepo) {
        await this.coachRepo.close();
        this.coachRepo = null;
      }

      // Remove test database files
      const testDbFile = path.join(this.testDbPath, 'class_status_test.db');
      if (fs.existsSync(testDbFile)) {
        fs.unlinkSync(testDbFile);
      }

      // Clean up any additional test files
      const testFiles = [
        path.join(this.testDbPath, 'class_status_test.db-shm'),
        path.join(this.testDbPath, 'class_status_test.db-wal')
      ];

      testFiles.forEach(file => {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      });
    } catch (error) {
      console.error('Cleanup error:', error);
    }
  }

  /**
   * Create test server instance
   */
  async createTestServer() {
    const express = require('express');
    const http = require('http');
    const socketIo = require('socket.io');
    const WebSocketService = require('../../backend/services/webSocketService');

    const app = express();
    const server = http.createServer(app);
    const io = socketIo(server, {
      cors: { origin: "*", methods: ["GET", "POST", "PUT", "DELETE"] }
    });

    // Initialize test database
    const { classStatusRepo, coachRepo } = await this.initializeTestDb();
    await this.seedClassStatuses();
    await this.seedCoaches();

    // Setup middleware
    app.use(express.json());
    app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
      if (req.method === 'OPTIONS') {
        res.sendStatus(200);
      } else {
        next();
      }
    });

    // Initialize WebSocket service
    const webSocketService = new WebSocketService(io, classStatusRepo);

    // Make services available to routes
    app.locals.classStatusRepo = classStatusRepo;
    app.locals.coachRepo = coachRepo;
    app.locals.webSocketService = webSocketService;

    // Setup routes
    const statusRoutes = require('../../backend/routes/status');
    const authRoutes = require('../../backend/routes/auth');
    app.use('/api/status', statusRoutes);
    app.use('/api/auth', authRoutes);

    return { app, server, io, classStatusRepo, coachRepo, webSocketService };
  }

  /**
   * Generate test JWT token
   */
  generateTestToken(coach = { id: 1, username: 'testcoach' }) {
    const { generateToken } = require('../../backend/utils/jwtUtils');
    return generateToken(coach);
  }

  /**
   * Create test HTTP request options
   */
  createRequestOptions(path, method = 'GET', token = null, data = null) {
    const options = {
      hostname: 'localhost',
      port: 3001, // Use different port for tests
      path,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    if (token) {
      options.headers.Authorization = `Bearer ${token}`;
    }

    return { options, data };
  }

  /**
   * Make HTTP request for testing
   */
  makeRequest(options, data = null) {
    const http = require('http');
    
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
   * Wait for server to be ready
   */
  async waitForServer(port = 3001, timeout = 5000) {
    const start = Date.now();
    
    while (Date.now() - start < timeout) {
      try {
        await this.makeRequest({
          hostname: 'localhost',
          port,
          path: '/api/status',
          method: 'GET'
        });
        return true;
      } catch (error) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    
    throw new Error(`Server not ready after ${timeout}ms`);
  }
}

module.exports = TestHelpers;