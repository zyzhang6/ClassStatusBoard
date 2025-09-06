/**
 * Compression middleware for optimizing response sizes
 */

const compression = require('compression');
const logger = require('../utils/logger');

/**
 * Create compression middleware with optimized settings
 */
function createCompressionMiddleware() {
  return compression({
    // Compression level (1-9, 6 is default, good balance of speed/compression)
    level: 6,
    
    // Minimum response size to compress (in bytes)
    threshold: 1024, // 1KB
    
    // Filter function to determine what to compress
    filter: (req, res) => {
      // Don't compress if client doesn't support it
      if (req.headers['x-no-compression']) {
        return false;
      }
      
      // Don't compress already compressed content
      const contentType = res.getHeader('content-type');
      if (contentType && (
        contentType.includes('image/') ||
        contentType.includes('video/') ||
        contentType.includes('audio/') ||
        contentType.includes('application/zip') ||
        contentType.includes('application/gzip')
      )) {
        return false;
      }
      
      // Compress text-based content
      return compression.filter(req, res);
    },
    
    // Memory level (1-9, affects memory usage vs compression speed)
    memLevel: 8,
    
    // Window size (affects compression ratio)
    windowBits: 15,
    
    // Compression strategy (use zlib constants)
    strategy: require('zlib').constants.Z_DEFAULT_STRATEGY
  });
}

/**
 * Add cache headers for static assets
 */
function addCacheHeaders(req, res, next) {
  const url = req.url;
  
  // Cache static assets for longer periods
  if (url.match(/\.(css|js|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$/)) {
    // Cache for 1 year for versioned assets, 1 hour for others
    const cacheTime = url.includes('?v=') || url.includes('.min.') ? 
      31536000 : // 1 year
      3600;      // 1 hour
    
    res.setHeader('Cache-Control', `public, max-age=${cacheTime}`);
    res.setHeader('Expires', new Date(Date.now() + cacheTime * 1000).toUTCString());
    
    // Add ETag for better caching
    res.setHeader('ETag', `"${Date.now()}"`);
  } else if (url.match(/\.(html|htm)$/)) {
    // Cache HTML files for shorter periods
    res.setHeader('Cache-Control', 'public, max-age=300'); // 5 minutes
  } else {
    // No cache for API endpoints and dynamic content
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  
  next();
}

/**
 * Add security headers
 */
function addSecurityHeaders(req, res, next) {
  // Content Security Policy
  res.setHeader('Content-Security-Policy', 
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' cdnjs.cloudflare.com; " +
    "style-src 'self' 'unsafe-inline' fonts.googleapis.com; " +
    "font-src 'self' fonts.gstatic.com; " +
    "connect-src 'self' ws: wss:; " +
    "img-src 'self' data:; " +
    "frame-ancestors 'none';"
  );
  
  // Other security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Remove server header for security
  res.removeHeader('X-Powered-By');
  
  next();
}

/**
 * Log compression statistics
 */
function logCompressionStats(req, res, next) {
  const originalWrite = res.write;
  const originalEnd = res.end;
  let originalSize = 0;
  let compressedSize = 0;
  
  res.write = function(chunk, encoding) {
    if (chunk) {
      originalSize += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, encoding);
    }
    return originalWrite.call(this, chunk, encoding);
  };
  
  res.end = function(chunk, encoding) {
    if (chunk) {
      originalSize += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk, encoding);
    }
    
    const contentEncoding = res.getHeader('content-encoding');
    compressedSize = parseInt(res.getHeader('content-length')) || originalSize;
    
    if (contentEncoding && originalSize > 0) {
      const compressionRatio = ((originalSize - compressedSize) / originalSize * 100).toFixed(1);
      
      logger.debug('Response compression stats', {
        url: req.url,
        method: req.method,
        originalSize,
        compressedSize,
        compressionRatio: `${compressionRatio}%`,
        encoding: contentEncoding
      });
    }
    
    return originalEnd.call(this, chunk, encoding);
  };
  
  next();
}

module.exports = {
  createCompressionMiddleware,
  addCacheHeaders,
  addSecurityHeaders,
  logCompressionStats
};