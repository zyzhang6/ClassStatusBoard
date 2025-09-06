/**
 * Unit tests for authentication routes
 */

const request = require('supertest');
const express = require('express');
const authRoutes = require('../../../backend/routes/auth');
const TestHelpers = require('../../utils/testHelpers');

describe('Auth Routes', () => {
  let app;
  let testHelpers;
  let coachRepo;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    const { coachRepo: repo } = await testHelpers.initializeTestDb();
    coachRepo = repo;

    // Create Express app for testing
    app = express();
    app.use(express.json());
    app.locals.coachRepo = coachRepo;
    app.use('/api/auth', authRoutes);

    // Seed test coaches
    await testHelpers.seedCoaches();
  });

  afterEach(async () => {
    await testHelpers.cleanup();
  });

  describe('POST /api/auth/login', () => {
    test('should login with valid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.coach).toMatchObject({
        username: 'admin'
      });
      expect(response.body.data.tokens.accessToken).toBeDefined();
      expect(response.body.data.tokens.refreshToken).toBeDefined();
    });

    test('should reject invalid credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'wrongpassword'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toBe('AuthenticationError');
    });

    test('should reject non-existent user', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'nonexistent',
          password: 'password123'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    test('should validate required fields', async () => {
      const response1 = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin'
          // Missing password
        });

      expect(response1.status).toBe(400);

      const response2 = await request(app)
        .post('/api/auth/login')
        .send({
          password: 'admin123'
          // Missing username
        });

      expect(response2.status).toBe(400);
    });

    test('should handle empty credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: '',
          password: ''
        });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/auth/verify', () => {
    let validToken;

    beforeEach(async () => {
      // Get a valid token
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      validToken = loginResponse.body.data.tokens.accessToken;
    });

    test('should verify valid token', async () => {
      const response = await request(app)
        .get('/api/auth/verify')
        .set('Authorization', `Bearer ${validToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.coach).toMatchObject({
        username: 'admin'
      });
      expect(response.body.data.authenticated).toBe(true);
    });

    test('should reject missing token', async () => {
      const response = await request(app)
        .get('/api/auth/verify');

      expect(response.status).toBe(401);
    });

    test('should reject invalid token', async () => {
      const response = await request(app)
        .get('/api/auth/verify')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);
    });

    test('should reject malformed authorization header', async () => {
      const response = await request(app)
        .get('/api/auth/verify')
        .set('Authorization', 'InvalidFormat');

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/auth/refresh', () => {
    let refreshToken;

    beforeEach(async () => {
      // Get a valid refresh token
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      refreshToken = loginResponse.body.data.tokens.refreshToken;
    });

    test('should refresh token with valid refresh token', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .send({
          refreshToken
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.tokenType).toBe('Bearer');
    });

    test('should reject missing refresh token', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .send({});

      expect(response.status).toBe(400);
    });

    test('should reject invalid refresh token', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .send({
          refreshToken: 'invalid-refresh-token'
        });

      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    let validToken;

    beforeEach(async () => {
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      validToken = loginResponse.body.data.tokens.accessToken;
    });

    test('should logout with valid token', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${validToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });

    test('should require authentication for logout', async () => {
      const response = await request(app)
        .post('/api/auth/logout');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /api/auth/profile', () => {
    let validToken;

    beforeEach(async () => {
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      validToken = loginResponse.body.data.tokens.accessToken;
    });

    test('should get profile with valid token', async () => {
      const response = await request(app)
        .get('/api/auth/profile')
        .set('Authorization', `Bearer ${validToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.coach).toMatchObject({
        username: 'admin'
      });
    });

    test('should require authentication for profile', async () => {
      const response = await request(app)
        .get('/api/auth/profile');

      expect(response.status).toBe(401);
    });
  });

  describe('security measures', () => {
    test('should not expose password hashes in responses', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'admin',
          password: 'admin123'
        });

      expect(response.body.data.coach.password_hash).toBeUndefined();
      expect(response.body.data.coach.password).toBeUndefined();
    });

    test('should handle multiple concurrent login attempts', async () => {
      const promises = Array(5).fill().map(() =>
        request(app)
          .post('/api/auth/login')
          .send({
            username: 'admin',
            password: 'admin123'
          })
      );

      const responses = await Promise.all(promises);
      
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
      });
    });

    test('should handle rate limiting gracefully', async () => {
      // Make many requests quickly
      const promises = Array(20).fill().map(() =>
        request(app)
          .post('/api/auth/login')
          .send({
            username: 'admin',
            password: 'wrongpassword'
          })
      );

      const responses = await Promise.all(promises);
      
      // All should be handled (either success or proper error)
      responses.forEach(response => {
        expect([200, 401, 429]).toContain(response.status);
      });
    });
  });
});