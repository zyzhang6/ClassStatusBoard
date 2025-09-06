// Validation middleware for API requests

const logger = require('../utils/logger');

const VALID_LOCATIONS = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
const VALID_TIMESLOTS = ['9am', '10am', '11am', '12pm'];
const VALID_STATUSES = ['active', 'cancelled'];

// Input sanitization patterns
const SANITIZATION_PATTERNS = {
  // Remove potentially dangerous characters
  DANGEROUS_CHARS: /[<>\"'&]/g,
  // Allow only alphanumeric, spaces, and basic punctuation
  SAFE_STRING: /^[a-zA-Z0-9\s\-_.,!?()]+$/,
  // Username pattern (alphanumeric and underscore)
  USERNAME: /^[a-zA-Z0-9_]{3,50}$/
};

/**
 * Sanitize input string to prevent XSS and injection attacks
 */
function sanitizeInput(input) {
  if (typeof input !== 'string') {
    return input;
  }
  
  return input
    .trim()
    .replace(SANITIZATION_PATTERNS.DANGEROUS_CHARS, '')
    .substring(0, 1000); // Limit length
}

/**
 * Validate and sanitize location and timeslot parameters
 */
function validateLocationAndTimeslot(req, res, next) {
  const startTime = Date.now();
  let { location, timeslot } = req.params;
  
  const errors = [];
  const warnings = [];
  
  // Sanitize inputs
  if (location) {
    const originalLocation = location;
    location = sanitizeInput(location);
    if (originalLocation !== location) {
      warnings.push('Location parameter was sanitized');
    }
    req.params.location = location;
  }
  
  if (timeslot) {
    const originalTimeslot = timeslot;
    timeslot = sanitizeInput(timeslot);
    if (originalTimeslot !== timeslot) {
      warnings.push('Timeslot parameter was sanitized');
    }
    req.params.timeslot = timeslot;
  }
  
  // Validate location
  if (!location) {
    errors.push('Location parameter is required');
  } else if (typeof location !== 'string') {
    errors.push('Location must be a string');
  } else if (location.length === 0) {
    errors.push('Location cannot be empty');
  } else if (!VALID_LOCATIONS.includes(location)) {
    errors.push(`Invalid location. Must be one of: ${VALID_LOCATIONS.join(', ')}`);
  }
  
  // Validate timeslot
  if (!timeslot) {
    errors.push('Timeslot parameter is required');
  } else if (typeof timeslot !== 'string') {
    errors.push('Timeslot must be a string');
  } else if (timeslot.length === 0) {
    errors.push('Timeslot cannot be empty');
  } else if (!VALID_TIMESLOTS.includes(timeslot)) {
    errors.push(`Invalid timeslot. Must be one of: ${VALID_TIMESLOTS.join(', ')}`);
  }
  
  // Log validation attempt
  const duration = Date.now() - startTime;
  logger.api('validation', req.path, {
    location,
    timeslot,
    errors: errors.length,
    warnings: warnings.length,
    duration,
    clientIP: req.ip
  });
  
  if (warnings.length > 0) {
    logger.warn('Input sanitization applied', {
      warnings,
      originalParams: req.params,
      clientIP: req.ip
    });
  }
  
  if (errors.length > 0) {
    const error = new Error('Validation failed');
    error.name = 'ValidationError';
    error.details = errors;
    error.statusCode = 400;
    return next(error);
  }
  
  next();
}

/**
 * Validate and sanitize status update request body
 */
function validateStatusUpdate(req, res, next) {
  const startTime = Date.now();
  let { status, updatedBy } = req.body;
  
  const errors = [];
  const warnings = [];
  
  // Validate request body exists
  if (!req.body || typeof req.body !== 'object') {
    errors.push('Request body must be a valid JSON object');
    const error = new Error('Validation failed');
    error.name = 'ValidationError';
    error.details = errors;
    error.statusCode = 400;
    return next(error);
  }
  
  // Sanitize and validate status
  if (status !== undefined) {
    if (typeof status !== 'string') {
      errors.push('Status must be a string');
    } else {
      const originalStatus = status;
      status = sanitizeInput(status);
      if (originalStatus !== status) {
        warnings.push('Status was sanitized');
      }
      req.body.status = status;
      
      if (!status) {
        errors.push('Status cannot be empty after sanitization');
      } else if (!VALID_STATUSES.includes(status)) {
        errors.push(`Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}`);
      }
    }
  } else {
    errors.push('Status is required in request body');
  }
  
  // Sanitize and validate optional updatedBy
  if (updatedBy !== undefined) {
    if (typeof updatedBy !== 'string') {
      errors.push('updatedBy must be a string');
    } else {
      const originalUpdatedBy = updatedBy;
      updatedBy = sanitizeInput(updatedBy);
      if (originalUpdatedBy !== updatedBy) {
        warnings.push('updatedBy was sanitized');
      }
      req.body.updatedBy = updatedBy;
      
      if (updatedBy.length > 50) {
        errors.push('updatedBy must be 50 characters or less');
      }
      
      if (!SANITIZATION_PATTERNS.USERNAME.test(updatedBy)) {
        errors.push('updatedBy contains invalid characters');
      }
    }
  }
  
  // Check for unexpected fields
  const allowedFields = ['status', 'updatedBy'];
  const providedFields = Object.keys(req.body);
  const unexpectedFields = providedFields.filter(field => !allowedFields.includes(field));
  
  if (unexpectedFields.length > 0) {
    warnings.push(`Unexpected fields ignored: ${unexpectedFields.join(', ')}`);
  }
  
  // Log validation attempt
  const duration = Date.now() - startTime;
  logger.api('validation', req.path, {
    status,
    updatedBy,
    errors: errors.length,
    warnings: warnings.length,
    duration,
    clientIP: req.ip
  });
  
  if (warnings.length > 0) {
    logger.warn('Request body sanitization applied', {
      warnings,
      clientIP: req.ip
    });
  }
  
  if (errors.length > 0) {
    const error = new Error('Validation failed');
    error.name = 'ValidationError';
    error.details = errors;
    error.statusCode = 400;
    return next(error);
  }
  
  next();
}

// General request validation middleware
function validateRequest(req, res, next) {
  // Check content type for POST/PUT requests
  if (['POST', 'PUT'].includes(req.method)) {
    if (!req.is('application/json')) {
      const error = new Error('Content-Type must be application/json');
      error.name = 'ValidationError';
      return next(error);
    }
  }
  
  next();
}

// Rate limiting middleware (simple implementation)
const requestCounts = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 100; // 100 requests per minute

function rateLimit(req, res, next) {
  const clientId = req.ip || 'unknown';
  const now = Date.now();
  
  if (!requestCounts.has(clientId)) {
    requestCounts.set(clientId, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return next();
  }
  
  const clientData = requestCounts.get(clientId);
  
  if (now > clientData.resetTime) {
    // Reset the counter
    clientData.count = 1;
    clientData.resetTime = now + RATE_LIMIT_WINDOW;
    return next();
  }
  
  if (clientData.count >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please try again later.',
      retryAfter: Math.ceil((clientData.resetTime - now) / 1000)
    });
  }
  
  clientData.count++;
  next();
}

/**
 * Validate authentication request body
 */
function validateAuthRequest(req, res, next) {
  const startTime = Date.now();
  let { username, password } = req.body;
  
  const errors = [];
  const warnings = [];
  
  // Validate request body exists
  if (!req.body || typeof req.body !== 'object') {
    errors.push('Request body must be a valid JSON object');
    const error = new Error('Validation failed');
    error.name = 'ValidationError';
    error.details = errors;
    error.statusCode = 400;
    return next(error);
  }
  
  // Validate username
  if (!username) {
    errors.push('Username is required');
  } else if (typeof username !== 'string') {
    errors.push('Username must be a string');
  } else {
    const originalUsername = username;
    username = sanitizeInput(username);
    if (originalUsername !== username) {
      warnings.push('Username was sanitized');
    }
    req.body.username = username;
    
    if (username.length < 3) {
      errors.push('Username must be at least 3 characters long');
    } else if (username.length > 50) {
      errors.push('Username must be 50 characters or less');
    } else if (!SANITIZATION_PATTERNS.USERNAME.test(username)) {
      errors.push('Username can only contain letters, numbers, and underscores');
    }
  }
  
  // Validate password
  if (!password) {
    errors.push('Password is required');
  } else if (typeof password !== 'string') {
    errors.push('Password must be a string');
  } else {
    if (password.length < 6) {
      errors.push('Password must be at least 6 characters long');
    } else if (password.length > 128) {
      errors.push('Password must be 128 characters or less');
    }
    // Note: We don't sanitize passwords as they may contain special characters
  }
  
  // Check for unexpected fields
  const allowedFields = ['username', 'password'];
  const providedFields = Object.keys(req.body);
  const unexpectedFields = providedFields.filter(field => !allowedFields.includes(field));
  
  if (unexpectedFields.length > 0) {
    warnings.push(`Unexpected fields ignored: ${unexpectedFields.join(', ')}`);
  }
  
  // Log validation attempt (without sensitive data)
  const duration = Date.now() - startTime;
  logger.auth('login_validation', {
    username: username ? username.substring(0, 3) + '***' : undefined,
    hasPassword: !!password,
    errors: errors.length,
    warnings: warnings.length,
    duration,
    clientIP: req.ip
  });
  
  if (warnings.length > 0) {
    logger.warn('Auth request sanitization applied', {
      warnings,
      clientIP: req.ip
    });
  }
  
  if (errors.length > 0) {
    const error = new Error('Validation failed');
    error.name = 'ValidationError';
    error.details = errors;
    error.statusCode = 400;
    return next(error);
  }
  
  next();
}

/**
 * Enhanced request size and content validation
 */
function validateRequestSize(req, res, next) {
  const maxSize = 1024 * 1024; // 1MB
  const contentLength = parseInt(req.get('content-length') || '0');
  
  if (contentLength > maxSize) {
    logger.warn('Request size exceeded limit', {
      contentLength,
      maxSize,
      clientIP: req.ip,
      path: req.path
    });
    
    const error = new Error('Request entity too large');
    error.name = 'ValidationError';
    error.statusCode = 413;
    return next(error);
  }
  
  next();
}

module.exports = {
  validateLocationAndTimeslot,
  validateStatusUpdate,
  validateAuthRequest,
  validateRequest,
  validateRequestSize,
  rateLimit,
  sanitizeInput,
  VALID_LOCATIONS,
  VALID_TIMESLOTS,
  VALID_STATUSES,
  SANITIZATION_PATTERNS
};