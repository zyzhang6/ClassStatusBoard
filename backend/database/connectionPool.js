/**
 * SQLite Connection Pool for managing database connections
 * Prevents database locking issues by managing connection lifecycle
 * Requirements: 3.1, 3.2, 3.3, 3.4
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const logger = require('../utils/logger');

class ConnectionPool {
  constructor(options = {}) {
    this.dbPath = options.dbPath || path.join(__dirname, '../../data/class_status.db');
    this.maxConnections = options.maxConnections || 1; // SQLite works best with single connection
    this.connectionTimeout = options.connectionTimeout || 30000; // 30 seconds
    this.busyTimeout = options.busyTimeout || 30000; // 30 seconds
    
    this.connections = [];
    this.availableConnections = [];
    this.waitingQueue = [];
    this.isInitialized = false;
  }

  /**
   * Initialize the connection pool
   */
  async initialize() {
    if (this.isInitialized) {
      return;
    }

    try {
      // Ensure data directory exists
      const fs = require('fs');
      const dataDir = path.dirname(this.dbPath);
      
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
        logger.info('Created database directory', { dataDir });
      }

      // Create initial connection
      const connection = await this.createConnection();
      this.connections.push(connection);
      this.availableConnections.push(connection);
      
      this.isInitialized = true;
      logger.info('Connection pool initialized', {
        dbPath: this.dbPath,
        maxConnections: this.maxConnections
      });

    } catch (error) {
      logger.error('Failed to initialize connection pool', { error });
      throw error;
    }
  }

  /**
   * Create a new database connection
   */
  async createConnection() {
    return new Promise((resolve, reject) => {
      const db = new sqlite3.Database(this.dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
        if (err) {
          logger.error('Failed to create database connection', { error: err });
          reject(err);
        } else {
          // Configure connection for better concurrency
          db.configure('busyTimeout', this.busyTimeout);
          
          // Enable WAL mode for better concurrency
          db.run('PRAGMA journal_mode = WAL', (walErr) => {
            if (walErr) {
              logger.warn('Failed to enable WAL mode', { error: walErr });
            }
          });
          
          // Enable foreign keys
          db.run('PRAGMA foreign_keys = ON', (fkErr) => {
            if (fkErr) {
              logger.warn('Failed to enable foreign keys', { error: fkErr });
            }
          });

          // Set synchronous mode for better performance
          db.run('PRAGMA synchronous = NORMAL', (syncErr) => {
            if (syncErr) {
              logger.warn('Failed to set synchronous mode', { error: syncErr });
            }
          });

          logger.debug('Database connection created successfully');
          resolve(db);
        }
      });
    });
  }

  /**
   * Get a connection from the pool
   */
  async getConnection() {
    if (!this.isInitialized) {
      await this.initialize();
    }

    return new Promise((resolve, reject) => {
      // Check if there's an available connection
      if (this.availableConnections.length > 0) {
        const connection = this.availableConnections.pop();
        resolve(connection);
        return;
      }

      // Add to waiting queue
      const timeout = setTimeout(() => {
        const index = this.waitingQueue.findIndex(item => item.reject === reject);
        if (index !== -1) {
          this.waitingQueue.splice(index, 1);
        }
        reject(new Error('Connection timeout'));
      }, this.connectionTimeout);

      this.waitingQueue.push({
        resolve,
        reject,
        timeout
      });
    });
  }

  /**
   * Release a connection back to the pool
   */
  releaseConnection(connection) {
    if (!connection) {
      return;
    }

    // Check if there are waiting requests
    if (this.waitingQueue.length > 0) {
      const waiting = this.waitingQueue.shift();
      clearTimeout(waiting.timeout);
      waiting.resolve(connection);
    } else {
      // Return to available connections
      this.availableConnections.push(connection);
    }
  }

  /**
   * Execute a query with automatic connection management
   */
  async execute(operation) {
    const connection = await this.getConnection();
    
    try {
      const result = await operation(connection);
      return result;
    } finally {
      this.releaseConnection(connection);
    }
  }

  /**
   * Run a SQL statement
   */
  async run(sql, params = []) {
    const startTime = Date.now();
    
    return this.execute((db) => {
      return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
          const duration = Date.now() - startTime;
          
          if (err) {
            logger.error('Database run operation failed', {
              error: err,
              sql: sql.substring(0, 100) + '...',
              params,
              duration
            });
            reject(err);
          } else {
            logger.debug('Database run operation completed', {
              sql: sql.substring(0, 100) + '...',
              params,
              duration,
              lastID: this.lastID,
              changes: this.changes
            });
            resolve({ lastID: this.lastID, changes: this.changes });
          }
        });
      });
    });
  }

  /**
   * Get a single row
   */
  async get(sql, params = []) {
    const startTime = Date.now();
    
    return this.execute((db) => {
      return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
          const duration = Date.now() - startTime;
          
          if (err) {
            logger.error('Database get operation failed', {
              error: err,
              sql: sql.substring(0, 100) + '...',
              params,
              duration
            });
            reject(err);
          } else {
            logger.debug('Database get operation completed', {
              sql: sql.substring(0, 100) + '...',
              params,
              duration,
              hasResult: !!row
            });
            resolve(row);
          }
        });
      });
    });
  }

  /**
   * Get all rows
   */
  async all(sql, params = []) {
    const startTime = Date.now();
    
    return this.execute((db) => {
      return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
          const duration = Date.now() - startTime;
          
          if (err) {
            logger.error('Database all operation failed', {
              error: err,
              sql: sql.substring(0, 100) + '...',
              params,
              duration
            });
            reject(err);
          } else {
            logger.debug('Database all operation completed', {
              sql: sql.substring(0, 100) + '...',
              params,
              duration,
              rowCount: rows ? rows.length : 0
            });
            resolve(rows);
          }
        });
      });
    });
  }

  /**
   * Execute a transaction
   */
  async transaction(operations) {
    const startTime = Date.now();
    
    return this.execute((db) => {
      return new Promise((resolve, reject) => {
        db.serialize(() => {
          db.run('BEGIN TRANSACTION', (err) => {
            if (err) {
              logger.error('Failed to begin transaction', { error: err });
              return reject(err);
            }

            Promise.resolve(operations(db))
              .then((result) => {
                db.run('COMMIT', (commitErr) => {
                  const duration = Date.now() - startTime;
                  
                  if (commitErr) {
                    logger.error('Failed to commit transaction', {
                      error: commitErr,
                      duration
                    });
                    reject(commitErr);
                  } else {
                    logger.debug('Transaction committed successfully', { duration });
                    resolve(result);
                  }
                });
              })
              .catch((operationErr) => {
                db.run('ROLLBACK', (rollbackErr) => {
                  const duration = Date.now() - startTime;
                  
                  if (rollbackErr) {
                    logger.error('Failed to rollback transaction', {
                      originalError: operationErr,
                      rollbackError: rollbackErr,
                      duration
                    });
                  } else {
                    logger.info('Transaction rolled back successfully', {
                      error: operationErr,
                      duration
                    });
                  }
                  reject(operationErr);
                });
              });
          });
        });
      });
    });
  }

  /**
   * Close all connections in the pool
   */
  async close() {
    const closePromises = this.connections.map(connection => {
      return new Promise((resolve) => {
        connection.close((err) => {
          if (err) {
            logger.error('Error closing database connection', { error: err });
          }
          resolve();
        });
      });
    });

    await Promise.all(closePromises);
    
    this.connections = [];
    this.availableConnections = [];
    this.waitingQueue = [];
    this.isInitialized = false;
    
    logger.info('Connection pool closed');
  }

  /**
   * Get pool statistics
   */
  getStats() {
    return {
      totalConnections: this.connections.length,
      availableConnections: this.availableConnections.length,
      waitingRequests: this.waitingQueue.length,
      isInitialized: this.isInitialized
    };
  }
}

// Create singleton instance
const connectionPool = new ConnectionPool();

module.exports = connectionPool;