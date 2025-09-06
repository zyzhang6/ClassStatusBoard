const jwt = require('jsonwebtoken');

// JWT secret - in production, this should be in environment variables
const JWT_SECRET = process.env.JWT_SECRET || 'class-status-dashboard-secret-key-change-in-production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

/**
 * Generate JWT token for authenticated coach
 * @param {Object} coach - Coach object with id and username
 * @returns {string} JWT token
 */
function generateToken(coach) {
  const payload = {
    id: coach.id,
    username: coach.username,
    type: 'coach'
  };

  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
    issuer: 'class-status-dashboard',
    subject: coach.id.toString()
  });
}

/**
 * Verify and decode JWT token
 * @param {string} token - JWT token to verify
 * @returns {Object} Decoded token payload
 * @throws {Error} If token is invalid or expired
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET, {
      issuer: 'class-status-dashboard'
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      const customError = new Error('Token has expired');
      customError.name = 'AuthenticationError';
      throw customError;
    } else if (error.name === 'JsonWebTokenError') {
      const customError = new Error('Invalid token');
      customError.name = 'AuthenticationError';
      throw customError;
    } else {
      throw error;
    }
  }
}

/**
 * Extract token from Authorization header
 * @param {string} authHeader - Authorization header value
 * @returns {string|null} Token or null if not found
 */
function extractTokenFromHeader(authHeader) {
  if (!authHeader) {
    return null;
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return null;
  }

  return parts[1];
}

/**
 * Generate refresh token (longer lived)
 * @param {Object} coach - Coach object with id and username
 * @returns {string} Refresh token
 */
function generateRefreshToken(coach) {
  const payload = {
    id: coach.id,
    username: coach.username,
    type: 'refresh'
  };

  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: '7d', // Refresh tokens last 7 days
    issuer: 'class-status-dashboard',
    subject: coach.id.toString()
  });
}

/**
 * Verify refresh token
 * @param {string} token - Refresh token to verify
 * @returns {Object} Decoded token payload
 * @throws {Error} If token is invalid, expired, or not a refresh token
 */
function verifyRefreshToken(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      issuer: 'class-status-dashboard'
    });

    if (decoded.type !== 'refresh') {
      const error = new Error('Invalid refresh token');
      error.name = 'AuthenticationError';
      throw error;
    }

    return decoded;
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      const customError = new Error('Refresh token has expired');
      customError.name = 'AuthenticationError';
      throw customError;
    } else if (error.name === 'JsonWebTokenError') {
      const customError = new Error('Invalid refresh token');
      customError.name = 'AuthenticationError';
      throw customError;
    } else {
      throw error;
    }
  }
}

module.exports = {
  generateToken,
  verifyToken,
  extractTokenFromHeader,
  generateRefreshToken,
  verifyRefreshToken
};