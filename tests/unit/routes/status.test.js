/**
 * Unit tests for status routes
 */

const request = require('supertest');
const express = require('express');
const statusRoutes = require('../../../backend/routes/status');
const TestHelpers = require('../../utils/testHelpers');

describe('Status Routes', () => {
  let app;
  let testHelpers;
  let classStatusRepo;
  let validToken;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    const { classStatusRepo: repo, coachRepo } = await testHelpers.initializeTestDb();
    classStatusRepo = repo;

    // Create Express app for testing
    app = express();
    app.use(express.json());
    app.locals.classStatusRepo = classStatusRepo;
    app.locals.coachRepo = coachRepo;
    app.use('/api/status', statusRoutes);

    // Seed test data
    await testHelpers.seedClassStatuses();
    await testHelpers.seedCoaches();

    // Get valid token for authenticated requests
    validToken = testHelpers.generateTestToken({ id: 1, username: 'admin' });
  });

  afterEach(async () => {
    await testHelpers.cleanup();
  });

  describe('GET /api/status', () => {
    test('should retrieve all class statuses', async () => {
      const response = await request(app)
        .get('/api/status');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(20); // 5 locations × 4 timeslots
      expect(response.body.count).toBe(20);

      // Verify structure of returned data
      const status = response.body.data[0];
      expect(status).toHaveProperty('id');
      expect(status).toHaveProperty('location');
      expect(status).toHaveProperty('timeslot');
      expect(status).toHaveProperty('status');
      expect(status).toHaveProperty('lastUpdated');
      expect(status).toHaveProperty('updatedBy');
      expect(status).toHaveProperty('displayTimestamp');
    });

    test('should return empty array when no statuses exist', async () => {
      // Clear all statuses
      await classStatusRepo.resetAllStatuses();
      await classStatusRepo.db.run('DELETE FROM class_status');

      const response = await request(app)
        .get('/api/status');

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
      expect(response.body.count).toBe(0);
    });
  });

  describe('GET /api/status/:location/:timeslot', () => {
    test('should retrieve specific class status', async () => {
      const response = await request(app)
        .get('/api/status/Location%20A/9am');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        id: 'Location A_9am',
        location: 'Location A',
        timeslot: '9am',
        status: 'active'
      });
    });

    test('should return 404 for non-existent status', async () => {
      const response = await request(app)
        .get('/api/status/Location%20Z/9am');

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    test('should validate location parameter', async () => {
      const response = await request(app)
        .get('/api/status/InvalidLocation/9am');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('ValidationError');
    });

    test('should validate timeslot parameter', async () => {
      const response = await request(app)
        .get('/api/status/Location%20A/InvalidTime');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('ValidationError');
    });
  });

  describe('PUT /api/status/:location/:timeslot', () => {
    test('should update class status with valid authentication', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          status: 'cancelled'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('cancelled');
      expect(response.body.data.updatedBy).toBe('admin');
    });

    test('should require authentication', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .send({
          status: 'cancelled'
        });

      expect(response.status).toBe(401);
    });

    test('should validate status value', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          status: 'invalid'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('ValidationError');
    });

    test('should validate location parameter', async () => {
      const response = await request(app)
        .put('/api/status/InvalidLocation/9am')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          status: 'cancelled'
        });

      expect(response.status).toBe(400);
    });

    test('should validate timeslot parameter', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/InvalidTime')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          status: 'cancelled'
        });

      expect(response.status).toBe(400);
    });

    test('should return 404 for non-existent class status', async () => {
      // Clear all statuses first
      await classStatusRepo.db.run('DELETE FROM class_status');

      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .set('Authorization', `Bearer ${validToken}`)
        .send({
          status: 'cancelled'
        });

      expect(response.status).toBe(404);
    });
  });

  describe('GET /api/status/system/info', () => {
    test('should return system information', async () => {
      const response = await request(app)
        .get('/api/status/system/info');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('server');
      expect(response.body.data).toHaveProperty('validValues');
      
      expect(response.body.data.validValues).toMatchObject({
        locations: ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'],
        timeslots: ['9am', '10am', '11am', '12pm'],
        statuses: ['active', 'cancelled']
      });
    });
  });

  describe('GET /api/status/system/health', () => {
    test('should return health status', async () => {
      const response = await request(app)
        .get('/api/status/system/health');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('status');
      expect(response.body.data).toHaveProperty('timestamp');
      expect(response.body.data).toHaveProperty('services');
    });
  });

  describe('POST /api/status/reset', () => {
    test('should reset all statuses', async () => {
      // First, set some statuses to cancelled
      await classStatusRepo.updateClassStatus('Location A', '9am', 'cancelled', 'coach1');
      await classStatusRepo.updateClassStatus('Location B', '10am', 'cancelled', 'coach2');

      const response = await request(app)
        .post('/api/status/reset');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.resetCount).toBe(20);

      // Verify all statuses are now active
      const allStatuses = await classStatusRepo.getAllClassStatuses();
      allStatuses.forEach(status => {
        expect(status.status).toBe('active');
        expect(status.updated_by).toBe('system');
      });
    });
  });

  describe('error handling', () => {
    test('should handle database errors gracefully', async () => {
      // Close database connection to simulate error
      await classStatusRepo.close();

      const response = await request(app)
        .get('/api/status');

      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
    });

    test('should handle malformed JSON in request body', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .set('Authorization', `Bearer ${validToken}`)
        .set('Content-Type', 'application/json')
        .send('{"invalid": json}');

      expect(response.status).toBe(400);
    });

    test('should handle missing request body', async () => {
      const response = await request(app)
        .put('/api/status/Location%20A/9am')
        .set('Authorization', `Bearer ${validToken}`);

      expect(response.status).toBe(400);
    });
  });

  describe('data consistency', () => {
    test('should maintain data consistency across concurrent updates', async () => {
      const promises = [
        request(app)
          .put('/api/status/Location%20A/9am')
          .set('Authorization', `Bearer ${validToken}`)
          .send({ status: 'cancelled' }),
        request(app)
          .put('/api/status/Location%20A/9am')
          .set('Authorization', `Bearer ${validToken}`)
          .send({ status: 'active' })
      ];

      const responses = await Promise.all(promises);
      
      // Both requests should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
      });

      // Final state should be consistent
      const finalStatus = await classStatusRepo.getClassStatus('Location A', '9am');
      expect(['active', 'cancelled']).toContain(finalStatus.status);
    });

    test('should handle URL encoding correctly', async () => {
      const response = await request(app)
        .get('/api/status/Location%20A/9am'); // URL encoded space

      expect(response.status).toBe(200);
      expect(response.body.data.location).toBe('Location A'); // Decoded space
    });
  });
});