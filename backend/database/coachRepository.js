const connectionPool = require('./connectionPool');
const bcrypt = require('bcrypt');
const logger = require('../utils/logger');

class CoachRepository {
  constructor() {
    // Using shared connection pool
  }

  async initialize() {
    try {
      await connectionPool.initialize();
      logger.info('Coach repository initialized successfully');
    } catch (error) {
      logger.error('Error initializing coach repository', { error });
      throw error;
    }
  }

  /**
   * Create a new coach with hashed password
   * @param {string} username - Coach username
   * @param {string} password - Plain text password
   * @returns {Promise<Object>} Created coach (without password)
   */
  async createCoach(username, password) {
    try {
      const saltRounds = 12;
      const passwordHash = await bcrypt.hash(password, saltRounds);
      
      const query = `
        INSERT INTO coaches (username, password_hash)
        VALUES (?, ?)
      `;
      
      const result = await this.dbConnection.run(query, [username, passwordHash]);
      
      // Return the created coach without password
      return {
        id: result.lastID,
        username: username,
        createdAt: new Date().toISOString()
      };
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        const customError = new Error(`Coach with username '${username}' already exists`);
        customError.name = 'ValidationError';
        throw customError;
      }
      throw error;
    }
  }

  /**
   * Find coach by username
   * @param {string} username - Coach username
   * @returns {Promise<Object|null>} Coach data or null if not found
   */
  async findByUsername(username) {
    const startTime = Date.now();
    
    try {
      const query = `
        SELECT id, username, password_hash, created_at
        FROM coaches
        WHERE username = ?
      `;
      
      const coach = await connectionPool.get(query, [username]);
      
      const duration = Date.now() - startTime;
      logger.database('find_coach_by_username', {
        username: username.substring(0, 3) + '***',
        found: !!coach,
        duration
      });
      
      return coach || null;
    } catch (error) {
      logger.error('Error finding coach by username', {
        error,
        username: username.substring(0, 3) + '***'
      });
      throw error;
    }
  }

  /**
   * Find coach by ID
   * @param {number} id - Coach ID
   * @returns {Promise<Object|null>} Coach data (without password) or null if not found
   */
  async findById(id) {
    try {
      const query = `
        SELECT id, username, created_at
        FROM coaches
        WHERE id = ?
      `;
      
      const coach = await this.dbConnection.get(query, [id]);
      return coach || null;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Verify coach password
   * @param {string} username - Coach username
   * @param {string} password - Plain text password
   * @returns {Promise<Object|null>} Coach data (without password) if valid, null otherwise
   */
  async verifyPassword(username, password) {
    const startTime = Date.now();
    
    try {
      const coach = await this.findByUsername(username);
      if (!coach) {
        const duration = Date.now() - startTime;
        logger.database('verify_password_failed', {
          username: username.substring(0, 3) + '***',
          reason: 'user_not_found',
          duration
        });
        return null;
      }

      const isValid = await bcrypt.compare(password, coach.password_hash);
      const duration = Date.now() - startTime;
      
      if (!isValid) {
        logger.database('verify_password_failed', {
          username: username.substring(0, 3) + '***',
          reason: 'invalid_password',
          duration
        });
        return null;
      }

      logger.database('verify_password_success', {
        coachId: coach.id,
        username: coach.username,
        duration
      });

      // Return coach data without password
      return {
        id: coach.id,
        username: coach.username,
        created_at: coach.created_at
      };
    } catch (error) {
      logger.error('Error verifying coach password', {
        error,
        username: username.substring(0, 3) + '***'
      });
      throw error;
    }
  }

  /**
   * Get all coaches (without passwords)
   * @returns {Promise<Array>} Array of coach objects
   */
  async getAllCoaches() {
    try {
      const query = `
        SELECT id, username, created_at
        FROM coaches
        ORDER BY created_at DESC
      `;
      
      const coaches = await this.dbConnection.all(query);
      return coaches;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Delete coach by ID
   * @param {number} id - Coach ID
   * @returns {Promise<boolean>} True if deleted, false if not found
   */
  async deleteCoach(id) {
    try {
      const query = `DELETE FROM coaches WHERE id = ?`;
      const result = await this.dbConnection.run(query, [id]);
      return result.changes > 0;
    } catch (error) {
      throw error;
    }
  }

  async close() {
    // Connection pool is shared, don't close it here
    // It will be closed when the application shuts down
  }
}

module.exports = CoachRepository;