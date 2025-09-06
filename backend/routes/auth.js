const express = require('express');
const CoachRepository = require('../database/coachRepository');
const { generateToken, generateRefreshToken, verifyRefreshToken } = require('../utils/jwtUtils');
const { authenticateToken, validateLoginRequest } = require('../middleware/auth');
const { validateAuthRequest } = require('../middleware/validation');
const { asyncErrorHandler, AuthenticationError, DatabaseError } = require('../middleware/errorHandler');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * POST /api/auth/login - Coach login
 * Authenticates coach and returns JWT token
 */
router.post('/login', validateAuthRequest, asyncErrorHandler(async (req, res) => {
  const startTime = Date.now();
  const { username, password } = req.body;

  logger.auth('login_attempt', {
    username: username.substring(0, 3) + '***',
    ip: req.ip,
    userAgent: req.get('user-agent')
  });

  let coachRepo;
  try {
    coachRepo = new CoachRepository();
    await coachRepo.initialize();

    // Verify coach credentials
    const coach = await coachRepo.verifyPassword(username, password);

    if (!coach) {
      const duration = Date.now() - startTime;
      logger.auth('login_failed', {
        username: username.substring(0, 3) + '***',
        reason: 'invalid_credentials',
        duration,
        ip: req.ip
      });

      throw new AuthenticationError('Invalid username or password');
    }

    // Generate tokens
    const accessToken = generateToken(coach);
    const refreshToken = generateRefreshToken(coach);

    const duration = Date.now() - startTime;
    logger.auth('login_success', {
      coachId: coach.id,
      username: coach.username,
      duration,
      ip: req.ip
    });

    // Return success response with tokens
    res.json({
      success: true,
      message: 'Login successful',
      data: {
        coach: {
          id: coach.id,
          username: coach.username,
          createdAt: coach.created_at
        },
        tokens: {
          accessToken,
          refreshToken,
          tokenType: 'Bearer',
          expiresIn: '24h'
        }
      }
    });

  } catch (error) {
    if (error.name !== 'AuthenticationError') {
      logger.error('Login database error', {
        error,
        username: username.substring(0, 3) + '***',
        duration: Date.now() - startTime
      });
      throw new DatabaseError('Authentication service temporarily unavailable', error);
    }
    throw error;
  } finally {
    if (coachRepo) {
      try {
        await coachRepo.close();
      } catch (closeError) {
        logger.error('Failed to close coach repository connection', { error: closeError });
      }
    }
  }
}));

/**
 * GET /api/auth/verify - Verify JWT token
 * Returns coach information if token is valid
 */
router.get('/verify', authenticateToken, async (req, res) => {
  // If we reach here, the token is valid (authenticateToken middleware passed)
  res.json({
    success: true,
    message: 'Token is valid',
    data: {
      coach: req.coach,
      authenticated: true
    }
  });
});

/**
 * POST /api/auth/refresh - Refresh access token
 * Uses refresh token to generate new access token
 */
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        error: 'Validation error',
        message: 'Refresh token is required'
      });
    }

    // Verify refresh token
    const decoded = verifyRefreshToken(refreshToken);

    // Get coach from database to ensure they still exist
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

    // Generate new access token
    const newAccessToken = generateToken(coach);

    res.json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        accessToken: newAccessToken,
        tokenType: 'Bearer',
        expiresIn: '24h'
      }
    });

  } catch (error) {
    if (error.name === 'AuthenticationError') {
      return res.status(401).json({
        error: 'Authentication failed',
        message: error.message
      });
    }
    next(error);
  }
});

/**
 * POST /api/auth/logout - Logout (client-side token removal)
 * This is mainly for consistency - JWT tokens are stateless
 */
router.post('/logout', authenticateToken, async (req, res) => {
  // With JWT, logout is handled client-side by removing the token
  // This endpoint exists for consistency and potential future token blacklisting
  res.json({
    success: true,
    message: 'Logout successful',
    data: {
      message: 'Please remove the token from client storage'
    }
  });
});

/**
 * GET /api/auth/profile - Get current coach profile
 * Returns authenticated coach information
 */
router.get('/profile', authenticateToken, async (req, res) => {
  res.json({
    success: true,
    data: {
      coach: req.coach
    }
  });
});

module.exports = router;