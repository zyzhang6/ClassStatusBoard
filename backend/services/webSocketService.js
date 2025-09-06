// WebSocket service for managing real-time communication

const { formatTimestamp } = require('../utils/timeUtils');
const logger = require('../utils/logger');

class WebSocketService {
  constructor(io, classStatusRepo) {
    this.io = io;
    this.classStatusRepo = classStatusRepo;
    this.connectedClients = 0;
    this.clientSockets = new Map(); // Track individual client connections
    this.reconnectAttempts = new Map(); // Track reconnection attempts per client
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 1000; // 1 second initial delay
    this.setupEventHandlers();
    this.setupHealthCheck();
  }

  /**
   * Set up WebSocket event handlers
   */
  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      this.handleConnection(socket);
    });
  }

  /**
   * Handle new client connection
   */
  handleConnection(socket) {
    this.connectedClients++;
    this.clientSockets.set(socket.id, {
      socket,
      connectedAt: new Date(),
      lastPing: new Date(),
      isHealthy: true
    });

    logger.websocket('client_connected', {
      clientId: socket.id,
      totalClients: this.connectedClients,
      clientIP: socket.handshake.address
    });

    // Send current status data to newly connected client
    socket.on('request_initial_data', async () => {
      await this.sendInitialDataWithRetry(socket);
    });

    // Handle client disconnection
    socket.on('disconnect', (reason) => {
      this.handleDisconnection(socket, reason);
    });

    // Handle connection errors
    socket.on('error', (error) => {
      this.handleSocketError(socket, error);
    });

    // Handle ping/pong for connection health
    socket.on('pong', () => {
      const clientInfo = this.clientSockets.get(socket.id);
      if (clientInfo) {
        clientInfo.lastPing = new Date();
        clientInfo.isHealthy = true;
      }
    });

    // Send connection acknowledgment
    this.sendConnectionAcknowledgment(socket);
  }

  /**
   * Handle client disconnection
   */
  handleDisconnection(socket, reason) {
    this.connectedClients--;
    const clientInfo = this.clientSockets.get(socket.id);
    
    logger.websocket('client_disconnected', {
      clientId: socket.id,
      reason,
      totalClients: this.connectedClients,
      connectionDuration: clientInfo ? Date.now() - clientInfo.connectedAt.getTime() : 0
    });

    // Clean up client tracking
    this.clientSockets.delete(socket.id);
    this.reconnectAttempts.delete(socket.id);
  }

  /**
   * Handle socket errors
   */
  handleSocketError(socket, error) {
    const clientInfo = this.clientSockets.get(socket.id);
    if (clientInfo) {
      clientInfo.isHealthy = false;
    }

    logger.error('WebSocket client error', {
      error,
      clientId: socket.id,
      clientIP: socket.handshake?.address
    });

    // Send error notification to client
    try {
      socket.emit('error', {
        success: false,
        message: 'Connection error occurred',
        type: 'connection_error',
        timestamp: new Date().toISOString(),
        canRetry: true
      });
    } catch (emitError) {
      logger.error('Failed to send error notification to client', {
        error: emitError,
        clientId: socket.id
      });
    }
  }

  /**
   * Send connection acknowledgment with retry capability
   */
  sendConnectionAcknowledgment(socket) {
    try {
      socket.emit('connected', {
        success: true,
        message: 'Connected to Class Status Dashboard',
        clientId: socket.id,
        timestamp: new Date().toISOString(),
        serverInfo: {
          version: process.env.npm_package_version || '1.0.0',
          environment: process.env.NODE_ENV || 'development'
        }
      });
    } catch (error) {
      logger.error('Failed to send connection acknowledgment', {
        error,
        clientId: socket.id
      });
    }
  }

  /**
   * Send initial data to a newly connected client with retry logic
   */
  async sendInitialDataWithRetry(socket, attempt = 1) {
    const maxAttempts = 3;
    const startTime = Date.now();

    try {
      const statuses = await this.classStatusRepo.getAllClassStatuses();
      const formattedStatuses = statuses.map(status => ({
        id: status.id,
        location: status.location,
        timeslot: status.timeslot,
        status: status.status,
        lastUpdated: status.last_updated,
        updatedBy: status.updated_by,
        displayTimestamp: formatTimestamp(status.last_updated, status.updated_by)
      }));

      socket.emit('initial_data', {
        success: true,
        data: formattedStatuses,
        timestamp: new Date().toISOString(),
        dataCount: formattedStatuses.length
      });

      const duration = Date.now() - startTime;
      logger.websocket('initial_data_sent', {
        clientId: socket.id,
        dataCount: formattedStatuses.length,
        duration,
        attempt
      });

    } catch (error) {
      logger.error('Error sending initial data', {
        error,
        clientId: socket.id,
        attempt,
        maxAttempts
      });

      if (attempt < maxAttempts) {
        // Retry with exponential backoff
        const delay = Math.pow(2, attempt - 1) * 1000;
        logger.info(`Retrying initial data send in ${delay}ms`, {
          clientId: socket.id,
          attempt: attempt + 1
        });

        setTimeout(() => {
          this.sendInitialDataWithRetry(socket, attempt + 1);
        }, delay);
      } else {
        // Send error after all retries failed
        try {
          socket.emit('error', {
            success: false,
            message: 'Failed to load initial data after multiple attempts',
            type: 'data_error',
            timestamp: new Date().toISOString(),
            canRetry: true,
            retryAfter: 5000
          });
        } catch (emitError) {
          logger.error('Failed to send error notification', {
            error: emitError,
            clientId: socket.id
          });
        }
      }
    }
  }

  /**
   * Broadcast status update to all connected clients with optimized error handling
   */
  broadcastStatusUpdate(statusUpdate) {
    const startTime = Date.now();
    let successCount = 0;
    let errorCount = 0;

    try {
      logger.websocket('broadcasting_status_update', {
        location: statusUpdate.location,
        timeslot: statusUpdate.timeslot,
        status: statusUpdate.status,
        clientCount: this.connectedClients
      });

      const message = {
        success: true,
        data: statusUpdate,
        timestamp: new Date().toISOString()
      };

      // Use Socket.IO's built-in broadcast for better performance
      if (this.connectedClients > 0) {
        // Broadcast to all clients at once (more efficient than individual emits)
        this.io.emit('status_update', message);
        successCount = this.connectedClients;
        
        // Only do individual error handling if we have many clients
        if (this.connectedClients > 10) {
          // Batch check client health after broadcast
          this.batchCheckClientHealth();
        }
      }

      const duration = Date.now() - startTime;
      logger.websocket('status_update_broadcast_complete', {
        successCount,
        errorCount,
        totalClients: this.connectedClients,
        duration,
        broadcastMethod: 'bulk'
      });

    } catch (error) {
      logger.error('Error in status update broadcast', {
        error,
        statusUpdate,
        connectedClients: this.connectedClients
      });
      
      // Fallback to individual client broadcasting
      this.fallbackBroadcast('status_update', message);
    }
  }

  /**
   * Broadcast system reset to all connected clients
   */
  broadcastSystemReset(resetData) {
    try {
      console.log(`Broadcasting system reset to ${this.connectedClients} clients`);
      
      this.io.emit('system_reset', {
        success: true,
        data: resetData,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error broadcasting system reset:', error);
    }
  }

  /**
   * Broadcast error message to all connected clients
   */
  broadcastError(errorMessage, errorType = 'general') {
    try {
      console.log(`Broadcasting error to ${this.connectedClients} clients:`, errorMessage);
      
      this.io.emit('error', {
        success: false,
        message: errorMessage,
        type: errorType,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error broadcasting error message:', error);
    }
  }

  /**
   * Get connection statistics
   */
  getConnectionStats() {
    return {
      connectedClients: this.connectedClients,
      totalConnections: this.io.engine.clientsCount,
      serverUptime: process.uptime()
    };
  }

  /**
   * Send ping to all connected clients (for connection health check)
   */
  pingClients() {
    const timestamp = new Date().toISOString();
    let healthyClients = 0;
    let unhealthyClients = 0;

    this.clientSockets.forEach((clientInfo, clientId) => {
      try {
        if (clientInfo.isHealthy) {
          clientInfo.socket.emit('ping', {
            timestamp,
            connectedClients: this.connectedClients,
            clientId
          });
          healthyClients++;
        } else {
          unhealthyClients++;
        }
      } catch (error) {
        logger.error('Failed to ping client', { error, clientId });
        clientInfo.isHealthy = false;
        unhealthyClients++;
      }
    });

    logger.debug('Client ping completed', {
      healthyClients,
      unhealthyClients,
      totalClients: this.connectedClients
    });
  }

  /**
   * Setup periodic health checks
   */
  setupHealthCheck() {
    // Ping clients every 30 seconds
    setInterval(() => {
      this.pingClients();
      this.cleanupUnhealthyClients();
    }, 30000);

    // Check for stale connections every 60 seconds
    setInterval(() => {
      this.checkStaleConnections();
    }, 60000);
  }

  /**
   * Clean up unhealthy clients
   */
  cleanupUnhealthyClients() {
    const staleThreshold = 5 * 60 * 1000; // 5 minutes
    const now = new Date();
    const clientsToRemove = [];

    this.clientSockets.forEach((clientInfo, clientId) => {
      const timeSinceLastPing = now.getTime() - clientInfo.lastPing.getTime();
      
      if (!clientInfo.isHealthy && timeSinceLastPing > staleThreshold) {
        clientsToRemove.push(clientId);
      }
    });

    clientsToRemove.forEach(clientId => {
      const clientInfo = this.clientSockets.get(clientId);
      if (clientInfo) {
        logger.info('Cleaning up stale client connection', {
          clientId,
          connectionAge: now.getTime() - clientInfo.connectedAt.getTime()
        });
        
        try {
          clientInfo.socket.disconnect(true);
        } catch (error) {
          logger.error('Error disconnecting stale client', { error, clientId });
        }
        
        this.clientSockets.delete(clientId);
        this.connectedClients--;
      }
    });
  }

  /**
   * Check for stale connections
   */
  checkStaleConnections() {
    const staleThreshold = 10 * 60 * 1000; // 10 minutes without ping response
    const now = new Date();

    this.clientSockets.forEach((clientInfo, clientId) => {
      const timeSinceLastPing = now.getTime() - clientInfo.lastPing.getTime();
      
      if (timeSinceLastPing > staleThreshold) {
        logger.warn('Detected stale client connection', {
          clientId,
          timeSinceLastPing,
          connectionAge: now.getTime() - clientInfo.connectedAt.getTime()
        });
        
        clientInfo.isHealthy = false;
      }
    });
  }

  /**
   * Get detailed connection statistics
   */
  getDetailedConnectionStats() {
    const now = new Date();
    const clientStats = [];
    let healthyCount = 0;
    let unhealthyCount = 0;

    this.clientSockets.forEach((clientInfo, clientId) => {
      const stats = {
        clientId,
        isHealthy: clientInfo.isHealthy,
        connectedAt: clientInfo.connectedAt,
        lastPing: clientInfo.lastPing,
        connectionAge: now.getTime() - clientInfo.connectedAt.getTime(),
        timeSinceLastPing: now.getTime() - clientInfo.lastPing.getTime()
      };
      
      clientStats.push(stats);
      
      if (clientInfo.isHealthy) {
        healthyCount++;
      } else {
        unhealthyCount++;
      }
    });

    return {
      totalClients: this.connectedClients,
      healthyClients: healthyCount,
      unhealthyClients: unhealthyCount,
      serverUptime: process.uptime(),
      clients: clientStats
    };
  }

  /**
   * Batch check client health (more efficient for many clients)
   */
  batchCheckClientHealth() {
    const now = new Date();
    const staleThreshold = 5 * 60 * 1000; // 5 minutes
    const clientsToCheck = [];

    this.clientSockets.forEach((clientInfo, clientId) => {
      const timeSinceLastPing = now.getTime() - clientInfo.lastPing.getTime();
      
      if (timeSinceLastPing > staleThreshold) {
        clientsToCheck.push(clientId);
      }
    });

    if (clientsToCheck.length > 0) {
      logger.debug('Batch checking client health', {
        clientsToCheck: clientsToCheck.length,
        totalClients: this.connectedClients
      });

      // Mark potentially stale clients as unhealthy
      clientsToCheck.forEach(clientId => {
        const clientInfo = this.clientSockets.get(clientId);
        if (clientInfo) {
          clientInfo.isHealthy = false;
        }
      });
    }
  }

  /**
   * Fallback broadcast method for individual client handling
   */
  fallbackBroadcast(event, message) {
    const startTime = Date.now();
    let successCount = 0;
    let errorCount = 0;

    logger.debug('Using fallback broadcast method', {
      event,
      clientCount: this.connectedClients
    });

    this.clientSockets.forEach((clientInfo, clientId) => {
      try {
        if (clientInfo.isHealthy) {
          clientInfo.socket.emit(event, message);
          successCount++;
        }
      } catch (error) {
        errorCount++;
        logger.error('Failed to send message to client in fallback', {
          error,
          clientId,
          event
        });
        
        // Mark client as unhealthy
        clientInfo.isHealthy = false;
      }
    });

    const duration = Date.now() - startTime;
    logger.websocket('fallback_broadcast_complete', {
      event,
      successCount,
      errorCount,
      duration,
      broadcastMethod: 'fallback'
    });
  }
}

module.exports = WebSocketService;