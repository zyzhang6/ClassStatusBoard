/**
 * Performance monitoring middleware
 * Tracks response times, memory usage, and other performance metrics
 */

const logger = require('../utils/logger');

class PerformanceMonitor {
  constructor() {
    this.metrics = {
      requests: {
        total: 0,
        byMethod: {},
        byRoute: {},
        byStatus: {}
      },
      responseTimes: {
        total: 0,
        count: 0,
        min: Infinity,
        max: 0,
        avg: 0,
        p95: 0,
        p99: 0,
        samples: []
      },
      memory: {
        samples: [],
        maxSamples: 100
      },
      errors: {
        total: 0,
        byType: {}
      }
    };
    
    // Start memory monitoring
    this.startMemoryMonitoring();
  }

  /**
   * Express middleware for performance tracking
   */
  middleware() {
    return (req, res, next) => {
      const startTime = process.hrtime.bigint();
      const startMemory = process.memoryUsage();
      
      // Track request
      this.metrics.requests.total++;
      this.metrics.requests.byMethod[req.method] = (this.metrics.requests.byMethod[req.method] || 0) + 1;
      
      // Override res.end to capture response time
      const originalEnd = res.end;
      res.end = (...args) => {
        const endTime = process.hrtime.bigint();
        const responseTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds
        const endMemory = process.memoryUsage();
        
        // Track response time
        this.trackResponseTime(responseTime);
        
        // Track by route
        const route = this.getRoutePattern(req);
        this.metrics.requests.byRoute[route] = (this.metrics.requests.byRoute[route] || 0) + 1;
        
        // Track by status code
        this.metrics.requests.byStatus[res.statusCode] = (this.metrics.requests.byStatus[res.statusCode] || 0) + 1;
        
        // Log slow requests
        if (responseTime > 1000) { // Slower than 1 second
          logger.warn('Slow request detected', {
            method: req.method,
            url: req.url,
            responseTime: `${responseTime.toFixed(2)}ms`,
            statusCode: res.statusCode,
            memoryDelta: {
              rss: endMemory.rss - startMemory.rss,
              heapUsed: endMemory.heapUsed - startMemory.heapUsed
            }
          });
        }
        
        // Call original end
        originalEnd.apply(res, args);
      };
      
      next();
    };
  }

  /**
   * Track response time
   */
  trackResponseTime(responseTime) {
    this.metrics.responseTimes.total += responseTime;
    this.metrics.responseTimes.count++;
    this.metrics.responseTimes.min = Math.min(this.metrics.responseTimes.min, responseTime);
    this.metrics.responseTimes.max = Math.max(this.metrics.responseTimes.max, responseTime);
    this.metrics.responseTimes.avg = this.metrics.responseTimes.total / this.metrics.responseTimes.count;
    
    // Keep samples for percentile calculations (limit to last 1000)
    this.metrics.responseTimes.samples.push(responseTime);
    if (this.metrics.responseTimes.samples.length > 1000) {
      this.metrics.responseTimes.samples.shift();
    }
    
    // Calculate percentiles
    this.calculatePercentiles();
  }

  /**
   * Calculate response time percentiles
   */
  calculatePercentiles() {
    const samples = [...this.metrics.responseTimes.samples].sort((a, b) => a - b);
    const count = samples.length;
    
    if (count > 0) {
      this.metrics.responseTimes.p95 = samples[Math.floor(count * 0.95)] || 0;
      this.metrics.responseTimes.p99 = samples[Math.floor(count * 0.99)] || 0;
    }
  }

  /**
   * Get route pattern from request
   */
  getRoutePattern(req) {
    let route = req.route ? req.route.path : req.url;
    
    // Normalize route patterns
    route = route
      .replace(/\/[0-9]+/g, '/:id')
      .replace(/\/Location\s[A-E]/g, '/:location')
      .replace(/\/(9am|10am|11am|12pm)/g, '/:timeslot');
    
    return `${req.method} ${route}`;
  }

  /**
   * Start memory monitoring
   */
  startMemoryMonitoring() {
    setInterval(() => {
      const memUsage = process.memoryUsage();
      
      this.metrics.memory.samples.push({
        timestamp: Date.now(),
        ...memUsage
      });
      
      // Keep only recent samples
      if (this.metrics.memory.samples.length > this.metrics.memory.maxSamples) {
        this.metrics.memory.samples.shift();
      }
      
      // Log memory warnings
      const heapUsedMB = memUsage.heapUsed / 1024 / 1024;
      if (heapUsedMB > 100) { // More than 100MB
        logger.warn('High memory usage detected', {
          heapUsed: `${heapUsedMB.toFixed(2)}MB`,
          heapTotal: `${(memUsage.heapTotal / 1024 / 1024).toFixed(2)}MB`,
          rss: `${(memUsage.rss / 1024 / 1024).toFixed(2)}MB`
        });
      }
    }, 30000); // Every 30 seconds
  }

  /**
   * Track error
   */
  trackError(error) {
    this.metrics.errors.total++;
    const errorType = error.name || 'UnknownError';
    this.metrics.errors.byType[errorType] = (this.metrics.errors.byType[errorType] || 0) + 1;
  }

  /**
   * Get performance metrics
   */
  getMetrics() {
    const currentMemory = process.memoryUsage();
    
    return {
      requests: this.metrics.requests,
      responseTimes: {
        ...this.metrics.responseTimes,
        samples: undefined // Don't include raw samples in response
      },
      memory: {
        current: currentMemory,
        samples: this.metrics.memory.samples.slice(-10) // Last 10 samples
      },
      errors: this.metrics.errors,
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    };
  }

  /**
   * Reset metrics
   */
  reset() {
    this.metrics = {
      requests: {
        total: 0,
        byMethod: {},
        byRoute: {},
        byStatus: {}
      },
      responseTimes: {
        total: 0,
        count: 0,
        min: Infinity,
        max: 0,
        avg: 0,
        p95: 0,
        p99: 0,
        samples: []
      },
      memory: {
        samples: [],
        maxSamples: 100
      },
      errors: {
        total: 0,
        byType: {}
      }
    };
    
    logger.info('Performance metrics reset');
  }

  /**
   * Get health status
   */
  getHealthStatus() {
    const metrics = this.getMetrics();
    const memoryUsageMB = metrics.memory.current.heapUsed / 1024 / 1024;
    const avgResponseTime = metrics.responseTimes.avg;
    const errorRate = metrics.requests.total > 0 ? 
      (metrics.errors.total / metrics.requests.total) * 100 : 0;
    
    let status = 'healthy';
    const issues = [];
    
    if (memoryUsageMB > 150) {
      status = 'warning';
      issues.push(`High memory usage: ${memoryUsageMB.toFixed(2)}MB`);
    }
    
    if (avgResponseTime > 500) {
      status = 'warning';
      issues.push(`Slow average response time: ${avgResponseTime.toFixed(2)}ms`);
    }
    
    if (errorRate > 5) {
      status = 'critical';
      issues.push(`High error rate: ${errorRate.toFixed(2)}%`);
    }
    
    return {
      status,
      issues,
      metrics: {
        memoryUsage: `${memoryUsageMB.toFixed(2)}MB`,
        avgResponseTime: `${avgResponseTime.toFixed(2)}ms`,
        errorRate: `${errorRate.toFixed(2)}%`,
        uptime: `${(metrics.uptime / 3600).toFixed(2)}h`
      }
    };
  }
}

// Create singleton instance
const performanceMonitor = new PerformanceMonitor();

module.exports = {
  performanceMonitor,
  middleware: () => performanceMonitor.middleware()
};