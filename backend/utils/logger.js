/**
 * Comprehensive logging utility for debugging and monitoring
 * Requirements: 3.1, 3.2, 3.3, 3.4
 */

const fs = require('fs');
const path = require('path');

class Logger {
  constructor() {
    this.config = this.loadConfig();
    this.logDir = path.resolve(this.config.logging.file.path);
    this.ensureLogDirectory();
    this.logLevel = this.config.logging.level;
    this.logLevels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3
    };
    this.maxFileSize = this.parseSize(this.config.logging.file.maxSize);
    this.maxFiles = this.config.logging.file.maxFiles;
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
        logging: {
          level: process.env.LOG_LEVEL || 'debug',
          file: {
            enabled: true,
            path: process.env.LOG_FILE_PATH || './logs/',
            maxSize: process.env.LOG_MAX_SIZE || '10m',
            maxFiles: parseInt(process.env.LOG_MAX_FILES) || 5
          },
          console: {
            enabled: process.env.NODE_ENV !== 'production'
          }
        }
      };
    } catch (error) {
      // Fallback configuration
      return {
        logging: {
          level: 'info',
          file: { enabled: true, path: './logs/', maxSize: '10m', maxFiles: 5 },
          console: { enabled: true }
        }
      };
    }
  }

  /**
   * Parse size string to bytes
   */
  parseSize(sizeStr) {
    const units = { b: 1, k: 1024, m: 1024 * 1024, g: 1024 * 1024 * 1024 };
    const match = sizeStr.toLowerCase().match(/^(\d+)([bkmg]?)$/);
    if (!match) return 10 * 1024 * 1024; // Default 10MB
    return parseInt(match[1]) * (units[match[2]] || 1);
  }

  /**
   * Ensure log directory exists
   */
  ensureLogDirectory() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  /**
   * Get current timestamp in ISO format
   */
  getTimestamp() {
    return new Date().toISOString();
  }

  /**
   * Format log message
   */
  formatMessage(level, message, meta = {}) {
    const timestamp = this.getTimestamp();
    const logEntry = {
      timestamp,
      level: level.toUpperCase(),
      message,
      ...meta
    };

    return JSON.stringify(logEntry);
  }

  /**
   * Write log to file with rotation
   */
  writeToFile(level, formattedMessage) {
    if (!this.config.logging.file.enabled) return;

    const filename = `${level}-${new Date().toISOString().split('T')[0]}.log`;
    const filepath = path.join(this.logDir, filename);
    
    try {
      // Check file size and rotate if necessary
      if (fs.existsSync(filepath)) {
        const stats = fs.statSync(filepath);
        if (stats.size >= this.maxFileSize) {
          this.rotateLogFile(filepath, level);
        }
      }

      fs.appendFileSync(filepath, formattedMessage + '\n');
    } catch (error) {
      if (this.config.logging.console.enabled) {
        console.error('Failed to write to log file:', error);
      }
    }
  }

  /**
   * Rotate log files when they exceed max size
   */
  rotateLogFile(filepath, level) {
    try {
      const dir = path.dirname(filepath);
      const basename = path.basename(filepath, '.log');
      
      // Remove oldest log file if we exceed max files
      for (let i = this.maxFiles - 1; i >= 1; i--) {
        const oldFile = path.join(dir, `${basename}.${i}.log`);
        const newFile = path.join(dir, `${basename}.${i + 1}.log`);
        
        if (fs.existsSync(oldFile)) {
          if (i === this.maxFiles - 1) {
            fs.unlinkSync(oldFile); // Remove oldest
          } else {
            fs.renameSync(oldFile, newFile);
          }
        }
      }
      
      // Rename current file to .1
      const rotatedFile = path.join(dir, `${basename}.1.log`);
      fs.renameSync(filepath, rotatedFile);
    } catch (error) {
      if (this.config.logging.console.enabled) {
        console.error('Failed to rotate log file:', error);
      }
    }
  }

  /**
   * Check if log level should be logged
   */
  shouldLog(level) {
    return this.logLevels[level] <= this.logLevels[this.logLevel];
  }

  /**
   * Log error messages
   */
  error(message, meta = {}) {
    if (!this.shouldLog('error')) return;

    const formattedMessage = this.formatMessage('error', message, {
      ...meta,
      stack: meta.error?.stack || new Error().stack
    });

    if (this.config.logging.console.enabled) {
      console.error(formattedMessage);
    }
    this.writeToFile('error', formattedMessage);
  }

  /**
   * Log warning messages
   */
  warn(message, meta = {}) {
    if (!this.shouldLog('warn')) return;

    const formattedMessage = this.formatMessage('warn', message, meta);
    if (this.config.logging.console.enabled) {
      console.warn(formattedMessage);
    }
    this.writeToFile('warn', formattedMessage);
  }

  /**
   * Log info messages
   */
  info(message, meta = {}) {
    if (!this.shouldLog('info')) return;

    const formattedMessage = this.formatMessage('info', message, meta);
    if (this.config.logging.console.enabled) {
      console.log(formattedMessage);
    }
    this.writeToFile('info', formattedMessage);
  }

  /**
   * Log debug messages
   */
  debug(message, meta = {}) {
    if (!this.shouldLog('debug')) return;

    const formattedMessage = this.formatMessage('debug', message, meta);
    if (this.config.logging.console.enabled) {
      console.log(formattedMessage);
    }
    this.writeToFile('debug', formattedMessage);
  }

  /**
   * Log database operations
   */
  database(operation, details = {}) {
    this.info(`Database operation: ${operation}`, {
      category: 'database',
      operation,
      ...details
    });
  }

  /**
   * Log WebSocket events
   */
  websocket(event, details = {}) {
    this.info(`WebSocket event: ${event}`, {
      category: 'websocket',
      event,
      ...details
    });
  }

  /**
   * Log API requests
   */
  api(method, path, details = {}) {
    this.info(`API request: ${method} ${path}`, {
      category: 'api',
      method,
      path,
      ...details
    });
  }

  /**
   * Log authentication events
   */
  auth(event, details = {}) {
    this.info(`Auth event: ${event}`, {
      category: 'auth',
      event,
      ...details
    });
  }

  /**
   * Log performance metrics
   */
  performance(operation, duration, details = {}) {
    this.info(`Performance: ${operation} took ${duration}ms`, {
      category: 'performance',
      operation,
      duration,
      ...details
    });
  }
}

// Create singleton instance
const logger = new Logger();

module.exports = logger;