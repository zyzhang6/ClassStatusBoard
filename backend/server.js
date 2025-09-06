const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const socketIo = require('socket.io');
const path = require('path');
const ClassStatusRepository = require('./database/classStatusRepository');
const CoachRepository = require('./database/coachRepository');
const connectionPool = require('./database/connectionPool');
const ResetService = require('./services/resetService');
const WebSocketService = require('./services/webSocketService');
const logger = require('./utils/logger');
const { 
  errorHandler, 
  notFoundHandler, 
  setupGlobalErrorHandlers,
  DatabaseError 
} = require('./middleware/errorHandler');
const {
  createCompressionMiddleware,
  addCacheHeaders,
  addSecurityHeaders,
  logCompressionStats
} = require('./middleware/compression');
const { performanceMonitor, middleware: performanceMiddleware } = require('./middleware/performance');
const { setupSecurity } = require('./middleware/security');

// Load configuration
const loadConfig = () => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return require('../config/production');
    }
    return {
      server: { port: process.env.PORT || 3000, host: '0.0.0.0', ssl: { enabled: false } },
      security: { cors: { origin: "*" } }
    };
  } catch (error) {
    logger.warn('Failed to load configuration, using defaults', { error: error.message });
    return {
      server: { port: process.env.PORT || 3000, host: '0.0.0.0', ssl: { enabled: false } },
      security: { cors: { origin: "*" } }
    };
  }
};

const config = loadConfig();
const app = express();

// Create server (HTTP or HTTPS based on configuration)
let server;
if (config.server.ssl && config.server.ssl.enabled) {
  try {
    const sslOptions = {
      cert: fs.readFileSync(config.server.ssl.cert),
      key: fs.readFileSync(config.server.ssl.key)
    };
    server = https.createServer(sslOptions, app);
    logger.info('HTTPS server created', { 
      cert: config.server.ssl.cert, 
      key: config.server.ssl.key 
    });
  } catch (error) {
    logger.warn('Failed to create HTTPS server, falling back to HTTP', { error: error.message });
    server = http.createServer(app);
  }
} else {
  server = http.createServer(app);
}

const io = socketIo(server, {
  cors: {
    origin: config.security.cors.origin,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: config.security.cors.credentials || false
  }
});

const PORT = config.server.port;

// Initialize database repositories
const classStatusRepo = new ClassStatusRepository();
const coachRepo = new CoachRepository();
let resetService;
let webSocketService;

// Import middleware
const { validateRequest, validateRequestSize, rateLimit } = require('./middleware/validation');

// Setup security middleware (CORS, Helmet, Rate Limiting)
setupSecurity(app);

// Middleware
app.use(performanceMiddleware());
app.use(createCompressionMiddleware());
app.use(addSecurityHeaders);
app.use(logCompressionStats);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(validateRequestSize);
app.use(validateRequest);
app.use(rateLimit);

// Serve static files from frontend directory with caching
app.use(addCacheHeaders);
app.use(express.static(path.join(__dirname, '../frontend'), {
  maxAge: '1h', // Cache static files for 1 hour
  etag: true,
  lastModified: true
}));

// CORS middleware for development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

// Request logging middleware
app.use((req, res, next) => {
  const startTime = Date.now();
  
  // Generate request ID
  req.id = req.headers['x-request-id'] || `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  // Log request
  logger.api(req.method, req.path, {
    requestId: req.id,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    contentType: req.get('content-type')
  });
  
  // Log response when finished
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.api(`${req.method} ${req.path} completed`, '', {
      requestId: req.id,
      statusCode: res.statusCode,
      duration,
      contentLength: res.get('content-length')
    });
  });
  
  next();
});

// Import routes
const statusRoutes = require('./routes/status');
const authRoutes = require('./routes/auth');

// Use routes
app.use('/api/status', statusRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/health', require('./routes/health'));

// 404 handler for API routes
app.use('/api/*', notFoundHandler);

// Error handling middleware (must be last)
app.use(errorHandler);

// Serve index.html for all other routes (SPA support)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Initialize database and start server
async function startServer() {
  const startTime = Date.now();
  
  try {
    logger.info('Starting Class Status Dashboard Server', {
      port: PORT,
      environment: process.env.NODE_ENV || 'development',
      nodeVersion: process.version
    });
    
    // Initialize database repositories with error handling
    try {
      await classStatusRepo.initialize();
      logger.info('Class status repository initialized successfully');
    } catch (error) {
      throw new DatabaseError('Failed to initialize class status repository', error);
    }
    
    try {
      await coachRepo.initialize();
      logger.info('Coach repository initialized successfully');
    } catch (error) {
      throw new DatabaseError('Failed to initialize coach repository', error);
    }
    
    // Initialize WebSocket service
    webSocketService = new WebSocketService(io, classStatusRepo);
    logger.info('WebSocket service initialized');
    
    // Initialize and start reset service with WebSocket service
    resetService = new ResetService(classStatusRepo, webSocketService);
    resetService.start();
    logger.info('Reset service started');
    
    // Make services available to routes
    app.locals.resetService = resetService;
    app.locals.coachRepo = coachRepo;
    app.locals.webSocketService = webSocketService;
    app.locals.classStatusRepo = classStatusRepo;
    app.locals.performanceMonitor = performanceMonitor;
    
    server.listen(PORT, config.server.host, () => {
      const duration = Date.now() - startTime;
      const protocol = config.server.ssl && config.server.ssl.enabled ? 'https' : 'http';
      
      logger.info('Class Status Dashboard Server started successfully', {
        port: PORT,
        host: config.server.host,
        protocol,
        environment: process.env.NODE_ENV || 'development',
        startupTime: duration,
        pid: process.pid,
        url: `${protocol}://${config.server.host === '0.0.0.0' ? 'localhost' : config.server.host}:${PORT}`
      });
      
      // Log configuration summary in production
      if (process.env.NODE_ENV === 'production') {
        logger.info('Production configuration loaded', {
          ssl: config.server.ssl && config.server.ssl.enabled,
          cors: config.security.cors.origin,
          database: config.database.path,
          logging: config.logging.level
        });
      }
    });
    
  } catch (error) {
    logger.error('Failed to start server', {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack
      },
      startupTime: Date.now() - startTime
    });
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Received SIGINT, starting graceful shutdown');
  const shutdownStart = Date.now();
  
  try {
    // Stop accepting new connections
    server.close(() => {
      logger.info('HTTP server closed');
    });
    
    // Stop reset service
    if (resetService) {
      resetService.stop();
      logger.info('Reset service stopped');
    }
    
    // Close WebSocket connections
    if (webSocketService) {
      io.close();
      logger.info('WebSocket server closed');
    }
    
    // Close database connections
    await classStatusRepo.close();
    await coachRepo.close();
    
    // Close connection pool
    await connectionPool.close();
    
    const shutdownDuration = Date.now() - shutdownStart;
    logger.info('Graceful shutdown completed', {
      duration: shutdownDuration
    });
    
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown', {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack
      }
    });
    process.exit(1);
  }
});

// Setup global error handlers
setupGlobalErrorHandlers();

startServer();