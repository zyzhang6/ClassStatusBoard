/**
 * Unit tests for ClassStatusRepository
 */

const ClassStatusRepository = require('../../../backend/database/classStatusRepository');
const TestHelpers = require('../../utils/testHelpers');

describe('ClassStatusRepository', () => {
  let testHelpers;
  let classStatusRepo;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    const { classStatusRepo: repo } = await testHelpers.initializeTestDb();
    classStatusRepo = repo;
  });

  afterEach(async () => {
    await testHelpers.cleanup();
  });

  describe('initialization', () => {
    test('should initialize database and create tables', async () => {
      expect(classStatusRepo).toBeDefined();
      
      // Test that we can query the database
      const statuses = await classStatusRepo.getAllClassStatuses();
      expect(Array.isArray(statuses)).toBe(true);
    });
  });

  describe('updateClassStatus', () => {
    test('should create new class status', async () => {
      const result = await classStatusRepo.updateClassStatus(
        'Location A',
        '9am',
        'active',
        'system'
      );

      expect(result).toMatchObject({
        id: 'Location A_9am',
        location: 'Location A',
        timeslot: '9am',
        status: 'active',
        updated_by: 'system'
      });
      expect(result.last_updated).toBeDefined();
    });

    test('should update existing class status', async () => {
      // Create initial status
      await classStatusRepo.updateClassStatus('Location A', '9am', 'active', 'system');
      
      // Update status
      const result = await classStatusRepo.updateClassStatus(
        'Location A',
        '9am',
        'cancelled',
        'coach1'
      );

      expect(result.status).toBe('cancelled');
      expect(result.updated_by).toBe('coach1');
    });

    test('should handle invalid status values', async () => {
      await expect(
        classStatusRepo.updateClassStatus('Location A', '9am', 'invalid', 'system')
      ).rejects.toThrow();
    });
  });

  describe('getClassStatus', () => {
    test('should retrieve specific class status', async () => {
      // Create test status
      await classStatusRepo.updateClassStatus('Location B', '10am', 'cancelled', 'coach1');
      
      const result = await classStatusRepo.getClassStatus('Location B', '10am');
      
      expect(result).toMatchObject({
        id: 'Location B_10am',
        location: 'Location B',
        timeslot: '10am',
        status: 'cancelled',
        updated_by: 'coach1'
      });
    });

    test('should return null for non-existent status', async () => {
      const result = await classStatusRepo.getClassStatus('Location Z', '9am');
      expect(result).toBeNull();
    });
  });

  describe('getAllClassStatuses', () => {
    test('should retrieve all class statuses', async () => {
      // Seed test data
      await testHelpers.seedClassStatuses();
      
      const statuses = await classStatusRepo.getAllClassStatuses();
      
      expect(statuses).toHaveLength(20); // 5 locations × 4 timeslots
      expect(statuses[0]).toHaveProperty('id');
      expect(statuses[0]).toHaveProperty('location');
      expect(statuses[0]).toHaveProperty('timeslot');
      expect(statuses[0]).toHaveProperty('status');
      expect(statuses[0]).toHaveProperty('last_updated');
      expect(statuses[0]).toHaveProperty('updated_by');
    });

    test('should return empty array when no statuses exist', async () => {
      const statuses = await classStatusRepo.getAllClassStatuses();
      expect(statuses).toEqual([]);
    });
  });

  describe('resetAllStatuses', () => {
    test('should reset all statuses to active', async () => {
      // Seed test data with mixed statuses
      await testHelpers.seedClassStatuses();
      await classStatusRepo.updateClassStatus('Location A', '9am', 'cancelled', 'coach1');
      await classStatusRepo.updateClassStatus('Location B', '10am', 'cancelled', 'coach2');
      
      const resetCount = await classStatusRepo.resetAllStatuses();
      
      expect(resetCount).toBe(20);
      
      // Verify all statuses are now active
      const statuses = await classStatusRepo.getAllClassStatuses();
      statuses.forEach(status => {
        expect(status.status).toBe('active');
        expect(status.updated_by).toBe('system');
      });
    });
  });

  describe('caching', () => {
    test('should cache frequently accessed data', async () => {
      await testHelpers.seedClassStatuses();
      
      // First call should populate cache
      const statuses1 = await classStatusRepo.getAllClassStatuses();
      
      // Second call should use cache
      const statuses2 = await classStatusRepo.getAllClassStatuses();
      
      expect(statuses1).toEqual(statuses2);
      
      // Check cache stats
      const cacheStats = classStatusRepo.getCacheStats();
      expect(cacheStats).toHaveProperty('hitRate');
      expect(cacheStats).toHaveProperty('size');
    });

    test('should invalidate cache on updates', async () => {
      await testHelpers.seedClassStatuses();
      
      // Populate cache
      await classStatusRepo.getAllClassStatuses();
      
      // Update status (should invalidate cache)
      await classStatusRepo.updateClassStatus('Location A', '9am', 'cancelled', 'coach1');
      
      // Next call should fetch fresh data
      const statuses = await classStatusRepo.getAllClassStatuses();
      const updatedStatus = statuses.find(s => s.id === 'Location A_9am');
      expect(updatedStatus.status).toBe('cancelled');
    });
  });

  describe('error handling', () => {
    test('should handle database connection errors gracefully', async () => {
      // Close the database connection
      await classStatusRepo.close();
      
      // Attempt to query should throw appropriate error
      await expect(
        classStatusRepo.getAllClassStatuses()
      ).rejects.toThrow();
    });

    test('should validate location and timeslot parameters', async () => {
      await expect(
        classStatusRepo.updateClassStatus('', '9am', 'active', 'system')
      ).rejects.toThrow();
      
      await expect(
        classStatusRepo.updateClassStatus('Location A', '', 'active', 'system')
      ).rejects.toThrow();
    });
  });
});