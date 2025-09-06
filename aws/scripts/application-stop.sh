#!/bin/bash

# CodeDeploy Application Stop Hook
# This script stops the application before deployment

set -e

LOG_FILE="/var/log/codedeploy-agent/application-stop.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

log "Starting application-stop hook..."

# Stop PM2 processes gracefully
if command -v pm2 &> /dev/null; then
    log "Stopping PM2 processes..."
    pm2 stop all || log "No PM2 processes to stop"
    pm2 delete all || log "No PM2 processes to delete"
fi

# Stop any remaining Node.js processes
if pgrep -f "node.*server.js" > /dev/null; then
    log "Stopping remaining Node.js processes..."
    pkill -TERM -f "node.*server.js" || true
    
    # Wait for graceful shutdown
    sleep 5
    
    # Force kill if still running
    if pgrep -f "node.*server.js" > /dev/null; then
        log "Force killing Node.js processes..."
        pkill -KILL -f "node.*server.js" || true
    fi
fi

log "Application-stop hook completed successfully"