const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const logger = require('../utils/logger');

class DatabaseConnection {
  constructor() {
    this.db = null;
    this.config = this.loadConfig();
    this.dbPath = path.resolve(this.config.database.path);
    this.backupPath = path.resolve(this.config.database.backupPath);
    this.isConnected = false;
    this.connectionRetries = 0;
    this.maxRetries = 3;
    this.retryDelay = 1000; // 1 second
    this.ensureDirectories();
  }

  /**
   * Load environment-specific configuration
   */
  loadConfig() {
    try {
      if (process.env.NODE_ENV === 'production') {
        return require('../../config/production');
      }
      return {
        database: {
          path: process.env.DB_PATH || './data/class_status.db',
          backupPath: process.env.DB_BACKUP_PATH || './data/backups/',
          options: {
            timeout: 5000,
            verbose: process.env.NODE_ENV !== 'production'
          }
        }
      };
    } catch (error) {
      return {
        database: {
          path: './data/class_status.db',
          backupPath: './data/backups/',
          options: { timeout: 5000, verbose: false }
        }
      };
    }
  }

  /**
   * Ensure database and backup directories exist
   */
  ensureDirectories() {
    const fs = require('fs');
    
    const dbDir = path.dirname(this.dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
    
    if (!fs.existsSync(this.backupPath)) {
      fs.mkdirSync(this.backupPath, { recursive: true });
    }
  }

  async connect() {
    return this.connectWithRetry();
  }

  async connectWithRetry() {
    const startTime = Date.now();
    
    try {
      await this.attemptConnection();
      this.isConnected = true;
      this.connectionRetries = 0;
      
      const duration = Date.now() - startTime;
      logger.database('connect_success', {
        duration,
        dbPath: this.dbPath,
        retries: this.connectionRetries
      });
      
      return;
    } catch (error) {
      this.connectionRetries++;
      logger.error('Database connection failed', {
        error,
        attempt: this.connectionRetries,
        maxRetries: this.maxRetries,
        dbPath: this.dbPath
      });

      if (this.connectionRetries < this.maxRetries) {
        logger.info(`Retrying database connection in ${this.retryDelay}ms`, {
          attempt: this.connectionRetries + 1,
          maxRetries: this.maxRetries
        });
        
        await this.delay(this.retryDelay);
        this.retryDelay *= 2; // Exponential backoff
        return this.connectWithRetry();
      } else {
        logger.error('Database connection failed after all retries', {
          error,
          totalRetries: this.connectionRetries,
          dbPath: this.dbPath
        });
        throw new Error(`Failed to connect to database after ${this.maxRetries} attempts: ${error.message}`);
      }
    }
  }

  async attemptConnection() {
    return new Promise((resolve, reject) => {
      const options = this.config.database.options.verbose ? sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE : sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE;
      
      this.db = new sqlite3.Database(this.dbPath, options, (err) => {
        if (err) {
          reject(err);
        } else {
          // Configure database settings based on environment
          this.db.run('PRAGMA foreign_keys = ON');
          this.db.run('PRAGMA journal_mode = WAL');
          this.db.run(`PRAGMA busy_timeout = ${this.config.database.options.timeout || 5000}`);
          
          if (process.env.NODE_ENV === 'production') {
            // Production optimizations
            this.db.run('PRAGMA synchronous = NORMAL');
            this.db.run('PRAGMA cache_size = 10000');
            this.db.run('PRAGMA temp_store = MEMORY');
          } else {
            // Development settings
            this.db.run('PRAGMA synchronous = FULL');
          }
          
          resolve();
        }
      });
    });
  }

  /**
   * Create database backup
   */
  async createBackup() {
    const fs = require('fs');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(this.backupPath, `backup-${timestamp}.db`);
    
    try {
      await fs.promises.copyFile(this.dbPath, backupFile);
      logger.info('Database backup created', { backupFile });
      
      // Clean up old backups (keep last 10)
      await this.cleanupOldBackups();
      
      return backupFile;
    } catch (error) {
      logger.error('Failed to create database backup', { error, backupFile });
      throw error;
    }
  }

  /**
   * Clean up old backup files
   */
  async cleanupOldBackups() {
    const fs = require('fs');
    
    try {
      const files = await fs.promises.readdir(this.backupPath);
      const backupFiles = files
        .filter(file => file.startsWith('backup-') && file.endsWith('.db'))
        .map(file => ({
          name: file,
          path: path.join(this.backupPath, file),
          stat: fs.statSync(path.join(this.backupPath, file))
        }))
        .sort((a, b) => b.stat.mtime - a.stat.mtime);

      // Keep only the 10 most recent backups
      const filesToDelete = backupFiles.slice(10);
      
      for (const file of filesToDelete) {
        await fs.promises.unlink(file.path);
        logger.debug('Deleted old backup file', { file: file.name });
      }
    } catch (error) {
      logger.warn('Failed to cleanup old backups', { error });
    }
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async close() {
    return new Promise((resolve, reject) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            logger.error('Error closing database connection', { error: err });
            reject(err);
          } else {
            this.isConnected = false;
            logger.info('Database connection closed successfully');
            resolve();
          }
        });
      } else {
        this.isConnected = false;
        resolve();
      }
    });
  }

  getDatabase() {
    if (!this.db || !this.isConnected) {
      const error = new Error('Database not connected. Call connect() first.');
      logger.error('Attempted to use disconnected database', { error });
      throw error;
    }
    return this.db;
  }

  isHealthy() {
    return this.isConnected && this.db !== null;
  }

  async run(sql, params = []) {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      if (!this.isHealthy()) {
        const error = new Error('Database connection is not healthy');
        logger.error('Database operation attempted on unhealthy connection', {
          error,
          operation: 'run',
          sql: sql.substring(0, 100) + '...'
        });
        return reject(error);
      }

      this.db.run(sql, params, function(err) {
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
  }

  async get(sql, params = []) {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      if (!this.isHealthy()) {
        const error = new Error('Database connection is not healthy');
        logger.error('Database operation attempted on unhealthy connection', {
          error,
          operation: 'get',
          sql: sql.substring(0, 100) + '...'
        });
        return reject(error);
      }

      this.db.get(sql, params, (err, row) => {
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
  }

  async all(sql, params = []) {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      if (!this.isHealthy()) {
        const error = new Error('Database connection is not healthy');
        logger.error('Database operation attempted on unhealthy connection', {
          error,
          operation: 'all',
          sql: sql.substring(0, 100) + '...'
        });
        return reject(error);
      }

      this.db.all(sql, params, (err, rows) => {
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
  }

  /**
   * Execute a transaction with automatic rollback on error
   */
  async transaction(operations) {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      if (!this.isHealthy()) {
        const error = new Error('Database connection is not healthy');
        logger.error('Transaction attempted on unhealthy connection', { error });
        return reject(error);
      }

      this.db.serialize(() => {
        this.db.run('BEGIN TRANSACTION', (err) => {
          if (err) {
            logger.error('Failed to begin transaction', { error: err });
            return reject(err);
          }

          Promise.resolve(operations(this.db))
            .then((result) => {
              this.db.run('COMMIT', (commitErr) => {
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
              this.db.run('ROLLBACK', (rollbackErr) => {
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
  }
}

module.exports = DatabaseConnection;