/**
 * In-memory caching service for frequently accessed data
 * Implements LRU (Least Recently Used) cache with TTL (Time To Live)
 */

const logger = require('../utils/logger');

class CacheService {
  constructor(options = {}) {
    this.maxSize = options.maxSize || 1000;
    this.defaultTTL = options.defaultTTL || 5 * 60 * 1000; // 5 minutes
    this.cache = new Map();
    this.accessOrder = new Map(); // Track access order for LRU
    this.timers = new Map(); // Track TTL timers
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      evictions: 0
    };
    
    // Start cleanup interval
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60000); // Cleanup every minute
    
    logger.info('Cache service initialized', {
      maxSize: this.maxSize,
      defaultTTL: this.defaultTTL
    });
  }

  /**
   * Get value from cache
   */
  get(key) {
    const entry = this.cache.get(key);
    
    if (!entry) {
      this.stats.misses++;
      return null;
    }
    
    // Check if expired
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.delete(key);
      this.stats.misses++;
      return null;
    }
    
    // Update access order for LRU
    this.accessOrder.set(key, Date.now());
    this.stats.hits++;
    
    return entry.value;
  }

  /**
   * Set value in cache
   */
  set(key, value, ttl = this.defaultTTL) {
    // Remove existing entry if it exists
    if (this.cache.has(key)) {
      this.delete(key);
    }
    
    // Check if we need to evict entries
    if (this.cache.size >= this.maxSize) {
      this.evictLRU();
    }
    
    const now = Date.now();
    const expiresAt = ttl > 0 ? now + ttl : null;
    
    const entry = {
      value,
      createdAt: now,
      expiresAt,
      accessCount: 1
    };
    
    this.cache.set(key, entry);
    this.accessOrder.set(key, now);
    this.stats.sets++;
    
    // Set TTL timer if needed
    if (ttl > 0) {
      const timer = setTimeout(() => {
        this.delete(key);
      }, ttl);
      this.timers.set(key, timer);
    }
    
    return true;
  }

  /**
   * Delete value from cache
   */
  delete(key) {
    const existed = this.cache.has(key);
    
    if (existed) {
      this.cache.delete(key);
      this.accessOrder.delete(key);
      this.stats.deletes++;
      
      // Clear timer if exists
      const timer = this.timers.get(key);
      if (timer) {
        clearTimeout(timer);
        this.timers.delete(key);
      }
    }
    
    return existed;
  }

  /**
   * Check if key exists in cache
   */
  has(key) {
    const entry = this.cache.get(key);
    
    if (!entry) {
      return false;
    }
    
    // Check if expired
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.delete(key);
      return false;
    }
    
    return true;
  }

  /**
   * Clear all cache entries
   */
  clear() {
    const size = this.cache.size;
    
    // Clear all timers
    this.timers.forEach(timer => clearTimeout(timer));
    
    this.cache.clear();
    this.accessOrder.clear();
    this.timers.clear();
    
    logger.info('Cache cleared', { entriesCleared: size });
    
    return size;
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const hitRate = this.stats.hits + this.stats.misses > 0 
      ? (this.stats.hits / (this.stats.hits + this.stats.misses)) * 100 
      : 0;
    
    return {
      ...this.stats,
      hitRate: Math.round(hitRate * 100) / 100,
      size: this.cache.size,
      maxSize: this.maxSize,
      memoryUsage: this.getMemoryUsage()
    };
  }

  /**
   * Evict least recently used entry
   */
  evictLRU() {
    if (this.accessOrder.size === 0) {
      return;
    }
    
    // Find the least recently used key
    let oldestKey = null;
    let oldestTime = Infinity;
    
    for (const [key, accessTime] of this.accessOrder) {
      if (accessTime < oldestTime) {
        oldestTime = accessTime;
        oldestKey = key;
      }
    }
    
    if (oldestKey) {
      this.delete(oldestKey);
      this.stats.evictions++;
      
      logger.debug('Evicted LRU entry', { key: oldestKey });
    }
  }

  /**
   * Cleanup expired entries
   */
  cleanup() {
    const now = Date.now();
    const expiredKeys = [];
    
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt && now > entry.expiresAt) {
        expiredKeys.push(key);
      }
    }
    
    expiredKeys.forEach(key => this.delete(key));
    
    if (expiredKeys.length > 0) {
      logger.debug('Cleaned up expired cache entries', { 
        expiredCount: expiredKeys.length 
      });
    }
  }

  /**
   * Get approximate memory usage
   */
  getMemoryUsage() {
    let totalSize = 0;
    
    for (const [key, entry] of this.cache) {
      // Rough estimation of memory usage
      totalSize += JSON.stringify(key).length;
      totalSize += JSON.stringify(entry.value).length;
      totalSize += 100; // Overhead for entry metadata
    }
    
    return {
      bytes: totalSize,
      kb: Math.round(totalSize / 1024 * 100) / 100,
      mb: Math.round(totalSize / (1024 * 1024) * 100) / 100
    };
  }

  /**
   * Get cache entries (for debugging)
   */
  getEntries() {
    const entries = [];
    
    for (const [key, entry] of this.cache) {
      entries.push({
        key,
        value: entry.value,
        createdAt: new Date(entry.createdAt).toISOString(),
        expiresAt: entry.expiresAt ? new Date(entry.expiresAt).toISOString() : null,
        accessCount: entry.accessCount,
        isExpired: entry.expiresAt ? Date.now() > entry.expiresAt : false
      });
    }
    
    return entries;
  }

  /**
   * Shutdown cache service
   */
  shutdown() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    
    // Clear all timers
    this.timers.forEach(timer => clearTimeout(timer));
    
    this.clear();
    
    logger.info('Cache service shutdown');
  }
}

module.exports = CacheService;