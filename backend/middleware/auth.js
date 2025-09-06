const { verifyToken, extractTokenFromHeader } = require('../utils/jwtUtils');
const CoachRepository = require('../database/coachRepository');

/**
 * Authentication middleware to verify JWT tokens
 * Adds authenticated coach data to req.coach
 */
async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token = extractTokenFromHeader(authHeader);

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required',
        message: 'No token provided'
      });
    }

    // Verify the token
    const decoded = verifyToken(token);

    // Verify the coach still exists in the database
    const coachRepo = new CoachRepository();
    await coachRepo.initialize();
    
    const coach = await coachRepo.findById(decoded.id);
    await coachRepo.close();

    if (!coach) {
      return res.status(401).json({
        error: 'Authentication failed',
        message: 'Coach not found'
      });
    }

    // Add coach data to request object
    req.coach = {
      id: coach.id,
      username: coach.username,
      createdAt: coach.created_at
    };

    next();
  } catch (error) {
    if (error.name === 'AuthenticationError') {
      return res.status(401).json({
        error: 'Authentication failed',
        message: error.message
      });
    }

    console.error('Authentication middleware error:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: 'Authentication verification failed'
    });
  }
}

/**
 * Optional authentication middleware
 * Adds coach data to req.coach if token is valid, but doesn't require authentication
 */
async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token = extractTokenFromHeader(authHeader);

    if (!token) {
      // No token provided, continue without authentication
      req.coach = null;
      return next();
    }

    // Try to verify the token
    const decoded = verifyToken(token);

    // Verify the coach still exists in the database
    const coachRepo = new CoachRepository();
    await coachRepo.initialize();
    
    const coach = await coachRepo.findById(decoded.id);
    await coachRepo.close();

    if (coach) {
      req.coach = {
        id: coach.id,
        username: coach.username,
        createdAt: coach.created_at
      };
    } else {
      req.coach = null;
    }

    next();
  } catch (error) {
    // If token verification fails, continue without authentication
    req.coach = null;
    next();
  }
}

/**
 * Middleware to check if user is authenticated
 * Should be used after authenticateToken middleware
 */
function requireAuth(req, res, next) {
  if (!req.coach) {
    return res.status(401).json({
      error: 'Authentication required',
      message: 'You must be logged in to access this resource'
    });
  }
  next();
}

/**
 * Middleware to validate login request body
 */
function validateLoginRequest(req, res, next) {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Username and password are required',
      details: {
        username: !username ? 'Username is required' : null,
        password: !password ? 'Password is required' : null
      }
    });
  }

  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Username and password must be strings'
    });
  }

  if (username.trim().length < 3) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Username must be at least 3 characters long'
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      error: 'Validation error',
      message: 'Password must be at least 6 characters long'
    });
  }

  // Sanitize username
  req.body.username = username.trim().toLowerCase();

  next();
}

module.exports = {
  authenticateToken,
  optionalAuth,
  requireAuth,
  validateLoginRequest
};