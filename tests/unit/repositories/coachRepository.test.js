/**
 * Unit tests for CoachRepository
 */

const CoachRepository = require('../../../backend/database/coachRepository');
const TestHelpers = require('../../utils/testHelpers');

describe('CoachRepository', () => {
  let testHelpers;
  let coachRepo;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    const { coachRepo: repo } = await testHelpers.initializeTestDb();
    coachRepo = repo;
  });

  afterEach(async () => {
    await testHelpers.cleanup();
  });

  describe('initialization', () => {
    test('should initialize database and create coaches table', async () => {
      expect(coachRepo).toBeDefined();
      
      // Test that we can query the database
      const coaches = await coachRepo.getAllCoaches();
      expect(Array.isArray(coaches)).toBe(true);
    });
  });

  describe('createCoach', () => {
    test('should create new coach with hashed password', async () => {
      const coach = await coachRepo.createCoach('newcoach', 'password123');
      
      expect(coach).toMatchObject({
        username: 'newcoach'
      });
      expect(coach.id).toBeDefined();
      expect(coach.created_at).toBeDefined();
      expect(coach.password_hash).toBeUndefined(); // Should not return password hash
    });

    test('should prevent duplicate usernames', async () => {
      await coachRepo.createCoach('testcoach', 'password123');
      
      await expect(
        coachRepo.createCoach('testcoach', 'differentpassword')
      ).rejects.toThrow('ValidationError');
    });

    test('should validate username requirements', async () => {
      await expect(
        coachRepo.createCoach('', 'password123')
      ).rejects.toThrow();
      
      await expect(
        coachRepo.createCoach('ab', 'password123') // Too short
      ).rejects.toThrow();
    });

    test('should validate password requirements', async () => {
      await expect(
        coachRepo.createCoach('testcoach', '')
      ).rejects.toThrow();
      
      await expect(
        coachRepo.createCoach('testcoach', '123') // Too short
      ).rejects.toThrow();
    });
  });

  describe('verifyPassword', () => {
    beforeEach(async () => {
      await coachRepo.createCoach('testcoach', 'correctpassword');
    });

    test('should verify correct password', async () => {
      const coach = await coachRepo.verifyPassword('testcoach', 'correctpassword');
      
      expect(coach).toMatchObject({
        username: 'testcoach'
      });
      expect(coach.id).toBeDefined();
      expect(coach.password_hash).toBeUndefined();
    });

    test('should reject incorrect password', async () => {
      const result = await coachRepo.verifyPassword('testcoach', 'wrongpassword');
      expect(result).toBeNull();
    });

    test('should reject non-existent username', async () => {
      const result = await coachRepo.verifyPassword('nonexistent', 'password');
      expect(result).toBeNull();
    });

    test('should handle empty credentials', async () => {
      const result1 = await coachRepo.verifyPassword('', 'password');
      expect(result1).toBeNull();
      
      const result2 = await coachRepo.verifyPassword('testcoach', '');
      expect(result2).toBeNull();
    });
  });

  describe('findById', () => {
    test('should find coach by ID', async () => {
      const createdCoach = await coachRepo.createCoach('findbyid', 'password123');
      
      const foundCoach = await coachRepo.findById(createdCoach.id);
      
      expect(foundCoach).toMatchObject({
        id: createdCoach.id,
        username: 'findbyid'
      });
      expect(foundCoach.password_hash).toBeUndefined();
    });

    test('should return null for non-existent ID', async () => {
      const result = await coachRepo.findById(99999);
      expect(result).toBeNull();
    });

    test('should handle invalid ID types', async () => {
      const result1 = await coachRepo.findById('invalid');
      expect(result1).toBeNull();
      
      const result2 = await coachRepo.findById(null);
      expect(result2).toBeNull();
    });
  });

  describe('getAllCoaches', () => {
    test('should retrieve all coaches', async () => {
      await coachRepo.createCoach('coach1', 'password1');
      await coachRepo.createCoach('coach2', 'password2');
      await coachRepo.createCoach('coach3', 'password3');
      
      const coaches = await coachRepo.getAllCoaches();
      
      expect(coaches).toHaveLength(3);
      coaches.forEach(coach => {
        expect(coach).toHaveProperty('id');
        expect(coach).toHaveProperty('username');
        expect(coach).toHaveProperty('created_at');
        expect(coach.password_hash).toBeUndefined();
      });
    });

    test('should return empty array when no coaches exist', async () => {
      const coaches = await coachRepo.getAllCoaches();
      expect(coaches).toEqual([]);
    });
  });

  describe('password hashing', () => {
    test('should hash passwords securely', async () => {
      const coach1 = await coachRepo.createCoach('coach1', 'samepassword');
      const coach2 = await coachRepo.createCoach('coach2', 'samepassword');
      
      // Even with same password, hashes should be different (due to salt)
      // We can't directly access hashes, but we can verify both coaches authenticate
      const auth1 = await coachRepo.verifyPassword('coach1', 'samepassword');
      const auth2 = await coachRepo.verifyPassword('coach2', 'samepassword');
      
      expect(auth1).toBeTruthy();
      expect(auth2).toBeTruthy();
      expect(auth1.id).not.toBe(auth2.id);
    });
  });

  describe('error handling', () => {
    test('should handle database connection errors', async () => {
      await coachRepo.close();
      
      await expect(
        coachRepo.getAllCoaches()
      ).rejects.toThrow();
    });

    test('should handle concurrent coach creation', async () => {
      // Attempt to create same coach simultaneously
      const promises = [
        coachRepo.createCoach('concurrent', 'password1'),
        coachRepo.createCoach('concurrent', 'password2')
      ];
      
      const results = await Promise.allSettled(promises);
      
      // One should succeed, one should fail
      const successes = results.filter(r => r.status === 'fulfilled');
      const failures = results.filter(r => r.status === 'rejected');
      
      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
    });
  });

  describe('data integrity', () => {
    test('should maintain referential integrity', async () => {
      const coach = await coachRepo.createCoach('integrity', 'password123');
      
      // Verify coach was created properly
      const found = await coachRepo.findById(coach.id);
      expect(found.username).toBe('integrity');
      
      // Verify password verification works
      const verified = await coachRepo.verifyPassword('integrity', 'password123');
      expect(verified.id).toBe(coach.id);
    });

    test('should handle special characters in usernames and passwords', async () => {
      const specialUsername = 'coach@test.com';
      const specialPassword = 'p@ssw0rd!#$%';
      
      const coach = await coachRepo.createCoach(specialUsername, specialPassword);
      expect(coach.username).toBe(specialUsername);
      
      const verified = await coachRepo.verifyPassword(specialUsername, specialPassword);
      expect(verified).toBeTruthy();
    });
  });
});