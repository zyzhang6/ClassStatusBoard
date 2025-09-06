const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const config = require('../../config/production');

// Rate limiting middleware
const createRateLimiter = (options = {}) => {
  return rateLimit({
    windowMs: options.windowMs || config.security.rateLimit.windowMs,
    max: options.max || config.security.rateLimit.max,
    message: {
      error: 'Too many requests from this IP, please try again later.',
      retryAfter: Math.ceil(options.windowMs / 1000) || 900
    },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too many requests',
        message: 'Rate limit exceeded. Please try again later.',
        retryAfter: Math.ceil(req.rateLimit.resetTime / 1000)
      });
    }
  });
};

// CORS configuration
const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);
    
    const allowedOrigins = Array.isArray(config.security.cors.origin) 
      ? config.security.cors.origin 
      : [config.security.cors.origin];
    
    if (allowedOrigins.includes(origin) || config.security.cors.origin === '*') {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: config.security.cors.credentials,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['X-Total-Count', 'X-Rate-Limit-Remaining']
};

// Security headers configuration
const helmetConfig = {
  ...config.security.helmet,
  crossOriginEmbedderPolicy: false, // Allow embedding for dashboard
  contentSecurityPolicy: {
    ...config.security.helmet.contentSecurityPolicy,
    reportOnly: process.env.NODE_ENV !== 'production'
  }
};

// Security middleware setup
const setupSecurity = (app) => {
  // Trust proxy for rate limiting behind reverse proxy
  app.set('trust proxy', 1);
  
  // Apply helmet for security headers
  app.use(helmet(helmetConfig));
  
  // Apply CORS
  app.use(cors(corsOptions));
  
  // General rate limiting
  app.use('/api/', createRateLimiter());
  
  // Stricter rate limiting for auth endpoints
  app.use('/api/auth/', createRateLimiter({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5 // 5 attempts per window
  }));
  
  // Additional security headers
  app.use((req, res, next) => {
    // Prevent clickjacking
    res.setHeader('X-Frame-Options', 'DENY');
    
    // Prevent MIME type sniffing
    res.setHeader('X-Content-Type-Options', 'nosniff');
    
    // Enable XSS protection
    res.setHeader('X-XSS-Protection', '1; mode=block');
    
    // Referrer policy
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    
    // Feature policy
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    
    next();
  });
};

module.exports = {
  setupSecurity,
  createRateLimiter,
  corsOptions,
  helmetConfig
};