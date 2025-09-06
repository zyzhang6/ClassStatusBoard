/**
 * Comprehensive error handling middleware
 * Requirements: 3.1, 3.2, 3.3, 3.4
 */

const logger = require('../utils/logger');

/**
 * Custom error classes for better error handling
 */
class DatabaseError extends Error {
  constructor(message, originalError = null) {
    super(message);
    this.name = 'DatabaseError';
    this.statusCode = 500;
    this.originalError = originalError;
    this.isOperational = true;
  }
}

class ValidationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
    this.details = details;
    this.isOperational = true;
  }
}

class AuthenticationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthenticationError';
    this.statusCode = 401;
    this.isOperational = true;
  }
}

class AuthorizationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = 403;
    this.isOperational = true;
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
    this.isOperational = true;
  }
}

class RateLimitError extends Error {
  constructor(message, retryAfter = 60) {
    super(message);
    this.name = 'RateLimitError';
    this.statusCode = 429;
    this.retryAfter = retryAfter;
    this.isOperational = true;
  }
}

class WebSocketError extends Error {
  constructor(message, originalError = null) {
    super(message);
    this.name = 'WebSocketError';
    this.originalError = originalError;
    this.isOperational = true;
  }
}

/**
 * Determine if error is operational (expected) or programming error
 */
function isOperationalError(error) {
  if (error.isOperational !== undefined) {
    return error.isOperational;
  }
  
  // Check for known operational error types
  const operationalErrors = [
    'ValidationError',
    'AuthenticationError',
    'AuthorizationError',
    'NotFoundError',
    'RateLimitError',
    'DatabaseError',
    'WebSocketError'
  ];
  
  return operationalErrors.includes(error.name);
}

/**
 * Format error response based on environment
 */
function formatErrorResponse(error, req) {
  const isProduction = process.env.NODE_ENV === 'production';
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  const baseResponse = {
    success: false,
    error: error.name || 'Error',
    message: error.message || 'An error occurred',
    timestamp: new Date().toISOString(),
    requestId: req.id || req.headers['x-request-id'] || 'unknown'
  };
  
  // Add details for validation errors
  if (error.name === 'ValidationError' && error.details) {
    baseResponse.details = error.details;
  }
  
  // Add retry information for rate limit errors
  if (error.name === 'RateLimitError' && error.retryAfter) {
    baseResponse.retryAfter = error.retryAfter;
  }
  
  // Add stack trace in development
  if (isDevelopment && !isOperationalError(error)) {
    baseResponse.stack = error.stack;
  }
  
  // Add original error details in development
  if (isDevelopment && error.originalError) {
    baseResponse.originalError = {
      message: error.originalError.message,
      stack: error.originalError.stack
    };
  }
  
  return baseResponse;
}

/**
 * Log error with appropriate level and context
 */
function logError(error, req, res) {
  const errorContext = {
    error: {
      name: error.name,
      message: error.message,
      stack: error.stack
    },
    request: {
      method: req.method,
      url: req.url,
      path: req.path,
      query: req.query,
      params: req.params,
      headers: {
        'user-agent': req.get('user-agent'),
        'content-type': req.get('content-type'),
        'authorization': req.get('authorization') ? '[REDACTED]' : undefined
      },
      ip: req.ip,
      timestamp: new Date().toISOString()
    },
    response: {
      statusCode: error.statusCode || 500
    }
  };
  
  // Don't log sensitive data in request body
  if (req.body && Object.keys(req.body).length > 0) {
    const sanitizedBody = { ...req.body };
    if (sanitizedBody.password) sanitizedBody.password = '[REDACTED]';
    if (sanitizedBody.token) sanitizedBody.token = '[REDACTED]';
    errorContext.request.body = sanitizedBody;
  }
  
  if (isOperationalError(error)) {
    // Log operational errors as warnings (expected errors)
    logger.warn('Operational error occurred', errorContext);
  } else {
    // Log programming errors as errors (unexpected errors)
    logger.error('Programming error occurred', errorContext);
  }
}

/**
 * Main error handling middleware
 */
function errorHandler(error, req, res, next) {
  // If response was already sent, delegate to default Express error handler
  if (res.headersSent) {
    return next(error);
  }
  
  // Track error in performance monitor if available
  if (req.app && req.app.locals && req.app.locals.performanceMonitor) {
    req.app.locals.performanceMonitor.trackError(error);
  }
  
  // Set default status code if not set
  const statusCode = error.statusCode || 500;
  
  // Log the error
  logError(error, req, res);
  
  // Format error response
  const errorResponse = formatErrorResponse(error, req);
  
  // Set appropriate headers
  res.status(statusCode);
  
  // Add retry-after header for rate limit errors
  if (error.name === 'RateLimitError' && error.retryAfter) {
    res.set('Retry-After', error.retryAfter);
  }
  
  // Send error response
  res.json(errorResponse);
}

/**
 * Handle 404 errors for API routes
 */
function notFoundHandler(req, res, next) {
  const error = new NotFoundError(`API endpoint not found: ${req.method} ${req.path}`);
  next(error);
}

/**
 * Async error wrapper to catch async errors in route handlers
 */
function asyncErrorHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Handle uncaught exceptions and unhandled rejections
 */
function setupGlobalErrorHandlers() {
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception', {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack
      },
      process: {
        pid: process.pid,
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage()
      }
    });
    
    // Give time for logging then exit
    setTimeout(() => {
      process.exit(1);
    }, 1000);
  });
  
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Promise Rejection', {
      reason: reason instanceof Error ? {
        name: reason.name,
        message: reason.message,
        stack: reason.stack
      } : reason,
      promise: promise.toString(),
      process: {
        pid: process.pid,
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage()
      }
    });
  });
}

module.exports = {
  // Error classes
  DatabaseError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  RateLimitError,
  WebSocketError,
  
  // Middleware functions
  errorHandler,
  notFoundHandler,
  asyncErrorHandler,
  
  // Utility functions
  isOperationalError,
  formatErrorResponse,
  logError,
  setupGlobalErrorHandlers
};