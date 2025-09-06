const path = require('path');

module.exports = {
  // Server Configuration
  server: {
    port: process.env.PORT || 3000,
    host: '0.0.0.0',
    ssl: {
      enabled: false // SSL terminated at ALB
    }
  },

  // Database Configuration
  database: {
    path: process.env.DB_PATH || '/var/www/class-status-dashboard/data/class_status.db',
    backupPath: process.env.DB_BACKUP_PATH || '/var/www/class-status-dashboard/data/backups/',
    options: {
      timeout: 10000,
      verbose: false
    }
  },

  // Security Configuration
  security: {
    jwt: {
      secret: process.env.JWT_SECRET || 'change-this-in-production',
      expiresIn: process.env.JWT_EXPIRES_IN || '24h'
    },
    cors: {
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : ['*'],
      credentials: true
    },
    rateLimit: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
      max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100
    },
    helmet: {
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "ws:", "wss:"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"]
        }
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
      },
      // Trust ALB for forwarded headers
      trustProxy: true
    }
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: {
      enabled: true,
      path: process.env.LOG_FILE_PATH || '/var/log/class-status-dashboard/',
      maxSize: process.env.LOG_MAX_SIZE || '10m',
      maxFiles: parseInt(process.env.LOG_MAX_FILES) || 10
    },
    console: {
      enabled: false // Disable console logging in production
    }
  },

  // Cache Configuration
  cache: {
    ttl: parseInt(process.env.CACHE_TTL) || 5 * 60 * 1000,
    maxSize: parseInt(process.env.CACHE_MAX_SIZE) || 1000
  },

  // WebSocket Configuration
  websocket: {
    heartbeatInterval: parseInt(process.env.WS_HEARTBEAT_INTERVAL) || 30000,
    heartbeatTimeout: parseInt(process.env.WS_HEARTBEAT_TIMEOUT) || 5000,
    maxConnections: 1000
  },

  // Performance Configuration
  performance: {
    compression: {
      level: parseInt(process.env.COMPRESSION_LEVEL) || 6,
      threshold: 1024
    },
    static: {
      maxAge: parseInt(process.env.STATIC_CACHE_MAX_AGE) || 24 * 60 * 60 * 1000
    }
  },

  // AWS Specific Configuration
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    s3: {
      bucket: process.env.S3_BUCKET_NAME,
      backupPrefix: 'backups/',
      enabled: !!process.env.S3_BUCKET_NAME
    },
    cloudwatch: {
      enabled: process.env.CLOUDWATCH_ENABLED === 'true',
      logGroup: process.env.CLOUDWATCH_LOG_GROUP || '/aws/ec2/class-status-dashboard',
      logStream: process.env.CLOUDWATCH_LOG_STREAM || 'application'
    }
  }
};