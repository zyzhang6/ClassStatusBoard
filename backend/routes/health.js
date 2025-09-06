const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');

/**
 * Health check endpoint for production monitoring
 * GET /api/health
 */
router.get('/', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const healthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
      version: require('../../package.json').version,
      pid: process.pid,
      memory: process.memoryUsage(),
      checks: {}
    };

    // Database health check
    try {
      const classStatusRepo = req.app.locals.classStatusRepo;
      if (classStatusRepo) {
        await classStatusRepo.getAll();
        healthStatus.checks.database = { status: 'healthy', responseTime: Date.now() - startTime };
      } else {
        healthStatus.checks.database = { status: 'unavailable', error: 'Repository not initialized' };
      }
    } catch (error) {
      healthStatus.checks.database = { 
        status: 'unhealthy', 
        error: error.message,
        responseTime: Date.now() - startTime
      };
      healthStatus.status = 'degraded';
    }

    // WebSocket service health check
    try {
      const webSocketService = req.app.locals.webSocketService;
      if (webSocketService && webSocketService.getConnectedClients) {
        const connectedClients = webSocketService.getConnectedClients();
        healthStatus.checks.websocket = { 
          status: 'healthy', 
          connectedClients,
          responseTime: Date.now() - startTime
        };
      } else {
        healthStatus.checks.websocket = { status: 'unavailable', error: 'WebSocket service not initialized' };
      }
    } catch (error) {
      healthStatus.checks.websocket = { 
        status: 'unhealthy', 
        error: error.message,
        responseTime: Date.now() - startTime
      };
      healthStatus.status = 'degraded';
    }

    // Performance metrics
    if (req.app.locals.performanceMonitor) {
      try {
        const metrics = req.app.locals.performanceMonitor.getMetrics();
        healthStatus.checks.performance = {
          status: 'healthy',
          metrics: {
            averageResponseTime: metrics.averageResponseTime,
            requestCount: metrics.requestCount,
            errorRate: metrics.errorRate
          }
        };
      } catch (error) {
        healthStatus.checks.performance = { 
          status: 'unhealthy', 
          error: error.message 
        };
      }
    }

    const responseTime = Date.now() - startTime;
    healthStatus.responseTime = responseTime;

    // Determine overall status
    const unhealthyChecks = Object.values(healthStatus.checks).filter(check => check.status === 'unhealthy');
    if (unhealthyChecks.length > 0) {
      healthStatus.status = 'unhealthy';
    }

    // Set appropriate HTTP status code
    const httpStatus = healthStatus.status === 'healthy' ? 200 : 
                      healthStatus.status === 'degraded' ? 200 : 503;

    // Log health check
    logger.debug('Health check performed', {
      status: healthStatus.status,
      responseTime,
      checks: Object.keys(healthStatus.checks).length
    });

    res.status(httpStatus).json(healthStatus);

  } catch (error) {
    logger.error('Health check failed', { error: error.message, stack: error.stack });
    
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message,
      responseTime: Date.now() - startTime
    });
  }
});

/**
 * Readiness check endpoint
 * GET /api/health/ready
 */
router.get('/ready', async (req, res) => {
  try {
    // Check if all required services are initialized
    const classStatusRepo = req.app.locals.classStatusRepo;
    const webSocketService = req.app.locals.webSocketService;
    
    if (!classStatusRepo || !webSocketService) {
      return res.status(503).json({
        status: 'not_ready',
        message: 'Services not fully initialized',
        timestamp: new Date().toISOString()
      });
    }

    // Test database connection
    await classStatusRepo.getAll();

    res.json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      message: 'All services are ready'
    });

  } catch (error) {
    logger.error('Readiness check failed', { error: error.message });
    
    res.status(503).json({
      status: 'not_ready',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * Liveness check endpoint
 * GET /api/health/live
 */
router.get('/live', (req, res) => {
  res.json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    pid: process.pid
  });
});

module.exports = router;