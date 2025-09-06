#!/bin/bash

# CodeDeploy Validate Service Hook
# This script validates that the application is running correctly

set -e

LOG_FILE="/var/log/codedeploy-agent/validate-service.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1" | tee -a "$LOG_FILE"
    exit 1
}

log "Starting validate-service hook..."

# Wait for application to fully start
log "Waiting for application to fully initialize..."
sleep 15

# Check if PM2 processes are running
log "Checking PM2 processes..."
if ! pm2 list | grep -q "online"; then
    error "No PM2 processes are online"
fi

# Check if nginx is running
log "Checking nginx status..."
if ! systemctl is-active --quiet nginx; then
    error "Nginx is not running"
fi

# Test application health endpoint
log "Testing application health endpoint..."
max_attempts=30
attempt=1

while [ $attempt -le $max_attempts ]; do
    if curl -f -s http://localhost:3000/api/health > /dev/null; then
        log "Health check passed on attempt $attempt"
        break
    fi
    
    if [ $attempt -eq $max_attempts ]; then
        error "Health check failed after $max_attempts attempts"
    fi
    
    log "Health check attempt $attempt failed, retrying in 5 seconds..."
    sleep 5
    ((attempt++))
done

# Test through nginx proxy
log "Testing nginx proxy..."
if ! curl -f -s http://localhost/api/health > /dev/null; then
    error "Nginx proxy test failed"
fi

# Check application logs for errors
log "Checking application logs for critical errors..."
if pm2 logs --lines 50 | grep -i "error\|exception\|failed" | grep -v "Health check" | head -5; then
    log "Found some errors in logs (this may be normal during startup)"
fi

# Test WebSocket connection (basic test)
log "Testing WebSocket functionality..."
if ! curl -f -s http://localhost:3000/socket.io/ > /dev/null; then
    log "WebSocket endpoint test failed (this may be expected for basic curl test)"
fi

# Check database connectivity
log "Testing database connectivity..."
cd /var/www/class-status-dashboard
if ! timeout 10 node -e "
const ClassStatusRepository = require('./backend/database/classStatusRepository');
const repo = new ClassStatusRepository();
repo.getAll().then(() => {
    console.log('Database connection successful');
    process.exit(0);
}).catch(err => {
    console.error('Database connection failed:', err.message);
    process.exit(1);
});
"; then
    error "Database connectivity test failed"
fi

# Check disk space
log "Checking disk space..."
disk_usage=$(df / | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$disk_usage" -gt 90 ]; then
    error "Disk usage is too high: ${disk_usage}%"
fi

# Check memory usage
log "Checking memory usage..."
memory_usage=$(free | awk 'NR==2{printf "%.0f", $3*100/$2}')
if [ "$memory_usage" -gt 90 ]; then
    log "Warning: Memory usage is high: ${memory_usage}%"
fi

# Final comprehensive test
log "Performing final comprehensive test..."
response=$(curl -s -w "%{http_code}" http://localhost/api/health)
http_code="${response: -3}"
response_body="${response%???}"

if [ "$http_code" != "200" ]; then
    error "Final health check failed with HTTP code: $http_code"
fi

# Parse health check response
if echo "$response_body" | grep -q '"status":"healthy"'; then
    log "Application is healthy and ready to serve traffic"
else
    log "Application health check response: $response_body"
    error "Application is not reporting as healthy"
fi

log "Validate-service hook completed successfully"
log "Application is ready to serve traffic"