const express = require('express');
const { validateStatusUpdate, validateLocationAndTimeslot } = require('../middleware/validation');
const { formatTimestamp } = require('../utils/timeUtils');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// GET /api/status/system/info - Get system information (must be before /:location/:timeslot)
router.get('/system/info', (req, res) => {
  const resetService = req.app.locals.resetService;
  const webSocketService = req.app.locals.webSocketService;
  const classStatusRepo = req.app.locals.classStatusRepo;
  const performanceMonitor = req.app.locals.performanceMonitor;
  
  const resetStatus = resetService ? resetService.getStatus() : null;
  const wsStats = webSocketService ? webSocketService.getConnectionStats() : null;
  const cacheStats = classStatusRepo ? classStatusRepo.getCacheStats() : null;
  const perfStats = performanceMonitor ? performanceMonitor.getMetrics() : null;
  const healthStatus = performanceMonitor ? performanceMonitor.getHealthStatus() : null;
  
  res.json({
    success: true,
    data: {
      server: {
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development',
        nodeVersion: process.version,
        memoryUsage: process.memoryUsage()
      },
      resetService: resetStatus,
      webSocket: wsStats,
      cache: cacheStats,
      performance: perfStats,
      health: healthStatus,
      validValues: {
        locations: ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'],
        timeslots: ['9am', '10am', '11am', '12pm'],
        statuses: ['active', 'cancelled']
      }
    }
  });
});

// GET /api/status/system/performance - Get detailed performance metrics
router.get('/system/performance', (req, res) => {
  const performanceMonitor = req.app.locals.performanceMonitor;
  
  if (!performanceMonitor) {
    return res.status(503).json({
      success: false,
      message: 'Performance monitoring not available'
    });
  }
  
  res.json({
    success: true,
    data: performanceMonitor.getMetrics()
  });
});

// GET /api/status/system/health - Get health status
router.get('/system/health', (req, res) => {
  const performanceMonitor = req.app.locals.performanceMonitor;
  const classStatusRepo = req.app.locals.classStatusRepo;
  const webSocketService = req.app.locals.webSocketService;
  
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    services: {}
  };
  
  // Check performance health
  if (performanceMonitor) {
    const perfHealth = performanceMonitor.getHealthStatus();
    health.services.performance = perfHealth;
    
    if (perfHealth.status !== 'healthy') {
      health.status = perfHealth.status;
    }
  }
  
  // Check cache health
  if (classStatusRepo) {
    const cacheStats = classStatusRepo.getCacheStats();
    health.services.cache = {
      status: cacheStats.hitRate > 50 ? 'healthy' : 'warning',
      hitRate: cacheStats.hitRate,
      size: cacheStats.size
    };
  }
  
  // Check WebSocket health
  if (webSocketService) {
    const wsStats = webSocketService.getConnectionStats();
    health.services.websocket = {
      status: 'healthy',
      connectedClients: wsStats.connectedClients
    };
  }
  
  res.json({
    success: true,
    data: health
  });
});

// POST /api/status/reset - Manual reset (for testing/admin purposes)
router.post('/reset', async (req, res, next) => {
  try {
    const resetService = req.app.locals.resetService;
    
    if (!resetService) {
      const error = new Error('Reset service not available');
      error.name = 'ServiceError';
      throw error;
    }
    
    const resetCount = await resetService.manualReset();
    
    // Broadcast the reset to all connected WebSocket clients
    const webSocketService = req.app.locals.webSocketService;
    if (webSocketService) {
      webSocketService.broadcastSystemReset({
        resetCount,
        resetTime: new Date().toISOString(),
        message: 'All class statuses have been reset to active'
      });
    }
    
    res.json({
      success: true,
      message: 'Manual reset completed successfully',
      data: {
        resetCount,
        resetTime: new Date().toISOString()
      }
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/status - Retrieve all class statuses
router.get('/', async (req, res, next) => {
  try {
    const classStatusRepo = req.app.locals.classStatusRepo;
    const statuses = await classStatusRepo.getAllClassStatuses();
    
    // Format the response with user-friendly timestamps
    const formattedStatuses = statuses.map(status => ({
      id: status.id,
      location: status.location,
      timeslot: status.timeslot,
      status: status.status,
      lastUpdated: status.last_updated,
      updatedBy: status.updated_by,
      displayTimestamp: formatTimestamp(status.last_updated, status.updated_by)
    }));
    
    res.json({
      success: true,
      data: formattedStatuses,
      count: formattedStatuses.length
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/status/:location/:timeslot - Update specific class status
router.put('/:location/:timeslot', 
  authenticateToken,
  validateLocationAndTimeslot,
  validateStatusUpdate,
  async (req, res, next) => {
    try {
      const { location, timeslot } = req.params;
      const { status } = req.body;
      const updatedBy = req.coach ? req.coach.username : 'coach';
      
      const classStatusRepo = req.app.locals.classStatusRepo;
      
      // Check if the class status exists
      const existingStatus = await classStatusRepo.getClassStatus(location, timeslot);
      if (!existingStatus) {
        const error = new Error(`Class status not found for ${location} at ${timeslot}`);
        error.name = 'NotFoundError';
        throw error;
      }
      
      // Update the status
      const updatedStatus = await classStatusRepo.updateClassStatus(location, timeslot, status, updatedBy);
      
      // Format response
      const formattedStatus = {
        id: updatedStatus.id,
        location: updatedStatus.location,
        timeslot: updatedStatus.timeslot,
        status: updatedStatus.status,
        lastUpdated: updatedStatus.last_updated,
        updatedBy: updatedStatus.updated_by,
        displayTimestamp: formatTimestamp(updatedStatus.last_updated, updatedStatus.updated_by)
      };
      
      // Broadcast the update to all connected WebSocket clients
      const webSocketService = req.app.locals.webSocketService;
      if (webSocketService) {
        webSocketService.broadcastStatusUpdate(formattedStatus);
      }
      
      res.json({
        success: true,
        message: `Class status updated for ${location} at ${timeslot}`,
        data: formattedStatus
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/status/:location/:timeslot - Get specific class status
router.get('/:location/:timeslot', 
  validateLocationAndTimeslot,
  async (req, res, next) => {
    try {
      const { location, timeslot } = req.params;
      const classStatusRepo = req.app.locals.classStatusRepo;
      
      const status = await classStatusRepo.getClassStatus(location, timeslot);
      
      if (!status) {
        const error = new Error(`Class status not found for ${location} at ${timeslot}`);
        error.name = 'NotFoundError';
        throw error;
      }
      
      const formattedStatus = {
        id: status.id,
        location: status.location,
        timeslot: status.timeslot,
        status: status.status,
        lastUpdated: status.last_updated,
        updatedBy: status.updated_by,
        displayTimestamp: formatTimestamp(status.last_updated, status.updated_by)
      };
      
      res.json({
        success: true,
        data: formattedStatus
      });
    } catch (error) {
      next(error);
    }
  }
);



module.exports = router;