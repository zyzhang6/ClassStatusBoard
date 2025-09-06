const connectionPool = require('./connectionPool');
const logger = require('../utils/logger');
const CacheService = require('../services/cacheService');

class ClassStatusRepository {
  constructor() {
    // Using shared connection pool
    this.cache = new CacheService({
      maxSize: 500,
      defaultTTL: 2 * 60 * 1000 // 2 minutes for class status data
    });
    
    // Cache keys
    this.CACHE_KEYS = {
      ALL_STATUSES: 'all_class_statuses',
      STATUS_BY_ID: (location, timeslot) => `status_${location}_${timeslot}`,
      STATUS_BY_LOCATION: (location) => `location_${location}`
    };
  }

  async initialize() {
    await connectionPool.initialize();
  }

  async close() {
    // Shutdown cache service
    if (this.cache) {
      this.cache.shutdown();
    }
    // Connection pool is shared, don't close it here
    // It will be closed when the application shuts down
  }

  // Create or update a class status record with cache invalidation
  async upsertClassStatus(location, timeslot, status, updatedBy = 'system') {
    const startTime = Date.now();
    const id = `${location}_${timeslot}`;
    const lastUpdated = new Date().toISOString();
    
    const sql = `
      INSERT OR REPLACE INTO class_status 
      (id, location, timeslot, status, last_updated, updated_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    
    const params = [id, location, timeslot, status, lastUpdated, updatedBy];
    
    try {
      await connectionPool.run(sql, params);
      
      const result = {
        id,
        location,
        timeslot,
        status,
        last_updated: lastUpdated,
        updated_by: updatedBy
      };
      
      // Invalidate related cache entries
      this.invalidateCache(location, timeslot);
      
      const duration = Date.now() - startTime;
      logger.database('upsert_class_status', {
        id,
        location,
        timeslot,
        status,
        updatedBy,
        duration
      });
      
      return result;
    } catch (error) {
      logger.error('Error upserting class status', {
        error,
        location,
        timeslot,
        status,
        updatedBy
      });
      throw error;
    }
  }

  // Get a specific class status by location and timeslot with caching
  async getClassStatus(location, timeslot) {
    const startTime = Date.now();
    const id = `${location}_${timeslot}`;
    const cacheKey = this.CACHE_KEYS.STATUS_BY_ID(location, timeslot);
    
    // Try cache first
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const duration = Date.now() - startTime;
      logger.database('get_class_status', {
        id,
        location,
        timeslot,
        found: true,
        duration,
        fromCache: true
      });
      return cached;
    }
    
    const sql = 'SELECT * FROM class_status WHERE id = ?';
    
    try {
      const result = await connectionPool.get(sql, [id]);
      
      // Cache the result if found
      if (result) {
        this.cache.set(cacheKey, result);
      }
      
      const duration = Date.now() - startTime;
      logger.database('get_class_status', {
        id,
        location,
        timeslot,
        found: !!result,
        duration,
        fromCache: false
      });
      
      return result;
    } catch (error) {
      logger.error('Error getting class status', {
        error,
        location,
        timeslot
      });
      throw error;
    }
  }

  // Get all class statuses with caching
  async getAllClassStatuses() {
    const startTime = Date.now();
    const cacheKey = this.CACHE_KEYS.ALL_STATUSES;
    
    // Try cache first
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const duration = Date.now() - startTime;
      logger.database('get_all_class_statuses', {
        count: cached.length,
        duration,
        fromCache: true
      });
      return cached;
    }
    
    const sql = 'SELECT * FROM class_status ORDER BY location, timeslot';
    
    try {
      const results = await connectionPool.all(sql);
      const data = results || [];
      
      // Cache the results
      this.cache.set(cacheKey, data);
      
      const duration = Date.now() - startTime;
      logger.database('get_all_class_statuses', {
        count: data.length,
        duration,
        fromCache: false
      });
      
      return data;
    } catch (error) {
      logger.error('Error getting all class statuses', { error });
      throw error;
    }
  }

  // Update class status with cache invalidation
  async updateClassStatus(location, timeslot, status, updatedBy = 'coach') {
    const startTime = Date.now();
    const id = `${location}_${timeslot}`;
    const lastUpdated = new Date().toISOString();
    
    const sql = `
      UPDATE class_status 
      SET status = ?, last_updated = ?, updated_by = ?
      WHERE id = ?
    `;
    
    const params = [status, lastUpdated, updatedBy, id];
    
    try {
      const result = await connectionPool.run(sql, params);
      
      if (result.changes === 0) {
        const error = new Error(`Class status not found for ${location} at ${timeslot}`);
        error.name = 'NotFoundError';
        throw error;
      }
      
      // Invalidate related cache entries
      this.invalidateCache(location, timeslot);
      
      const duration = Date.now() - startTime;
      logger.database('update_class_status', {
        id,
        location,
        timeslot,
        status,
        updatedBy,
        duration
      });
      
      return await this.getClassStatus(location, timeslot);
    } catch (error) {
      logger.error('Error updating class status', {
        error,
        location,
        timeslot,
        status,
        updatedBy
      });
      throw error;
    }
  }

  // Delete a class status (mainly for testing purposes)
  async deleteClassStatus(location, timeslot) {
    const id = `${location}_${timeslot}`;
    const sql = 'DELETE FROM class_status WHERE id = ?';
    
    try {
      const result = await this.dbConnection.run(sql, [id]);
      return result.changes > 0;
    } catch (error) {
      console.error('Error deleting class status:', error);
      throw error;
    }
  }

  // Reset all class statuses to active (for daily reset) with cache invalidation
  async resetAllClassStatuses() {
    const startTime = Date.now();
    const lastUpdated = new Date().toISOString();
    const sql = `
      UPDATE class_status 
      SET status = 'active', last_updated = ?, updated_by = 'system'
    `;
    
    try {
      const result = await connectionPool.run(sql, [lastUpdated]);
      
      // Clear all cache entries since all data changed
      this.cache.clear();
      
      const duration = Date.now() - startTime;
      logger.database('reset_all_class_statuses', {
        resetCount: result.changes,
        duration,
        cacheCleared: true
      });
      
      return result.changes;
    } catch (error) {
      logger.error('Error resetting class statuses', { error });
      throw error;
    }
  }

  // Get class statuses by location with caching
  async getClassStatusesByLocation(location) {
    const startTime = Date.now();
    const cacheKey = this.CACHE_KEYS.STATUS_BY_LOCATION(location);
    
    // Try cache first
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const duration = Date.now() - startTime;
      logger.database('get_class_statuses_by_location', {
        location,
        count: cached.length,
        duration,
        fromCache: true
      });
      return cached;
    }
    
    const sql = 'SELECT * FROM class_status WHERE location = ? ORDER BY timeslot';
    
    try {
      const results = await connectionPool.all(sql, [location]);
      const data = results || [];
      
      // Cache the results
      this.cache.set(cacheKey, data);
      
      const duration = Date.now() - startTime;
      logger.database('get_class_statuses_by_location', {
        location,
        count: data.length,
        duration,
        fromCache: false
      });
      
      return data;
    } catch (error) {
      logger.error('Error getting class statuses by location', {
        error,
        location
      });
      throw error;
    }
  }

  /**
   * Invalidate cache entries related to a specific location/timeslot
   */
  invalidateCache(location, timeslot) {
    const keysToInvalidate = [
      this.CACHE_KEYS.ALL_STATUSES,
      this.CACHE_KEYS.STATUS_BY_ID(location, timeslot),
      this.CACHE_KEYS.STATUS_BY_LOCATION(location)
    ];
    
    keysToInvalidate.forEach(key => {
      this.cache.delete(key);
    });
    
    logger.debug('Cache invalidated', {
      location,
      timeslot,
      keysInvalidated: keysToInvalidate.length
    });
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return this.cache.getStats();
  }

  /**
   * Clear all cache entries
   */
  clearCache() {
    return this.cache.clear();
  }
}

module.exports = ClassStatusRepository;