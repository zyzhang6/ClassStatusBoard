#!/bin/bash

# Production Server Setup Script
# This script prepares a fresh server for the Class Status Dashboard application

set -e

# Configuration
APP_NAME="class-status-dashboard"
APP_USER="www-data"
NODE_VERSION="18"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() {
    echo -e "${GREEN}[$(date +'%Y-%m-%d %H:%M:%S')] $1${NC}"
}

error() {
    echo -e "${RED}[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}"
    exit 1
}

warn() {
    echo -e "${YELLOW}[$(date +'%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}"
}

# Check if running as root
check_root() {
    if [[ $EUID -ne 0 ]]; then
        error "This script must be run as root"
    fi
}

# Update system packages
update_system() {
    log "Updating system packages..."
    apt-get update
    apt-get upgrade -y
    apt-get install -y curl wget git build-essential software-properties-common
}

# Install Node.js
install_nodejs() {
    log "Installing Node.js $NODE_VERSION..."
    
    # Install NodeSource repository
    curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
    apt-get install -y nodejs
    
    # Verify installation
    node_version=$(node --version)
    npm_version=$(npm --version)
    
    log "Node.js installed: $node_version"
    log "npm installed: $npm_version"
}

# Install PM2
install_pm2() {
    log "Installing PM2..."
    npm install -g pm2
    
    # Setup PM2 logrotate
    pm2 install pm2-logrotate
    pm2 set pm2-logrotate:max_size 10M
    pm2 set pm2-logrotate:retain 30
    pm2 set pm2-logrotate:compress true
}

# Install and configure Nginx
install_nginx() {
    log "Installing and configuring Nginx..."
    
    apt-get install -y nginx
    
    # Create Nginx configuration
    cat > "/etc/nginx/sites-available/$APP_NAME" << 'EOF'
server {
    listen 80;
    server_name _;
    
    # Security headers
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";
    add_header Referrer-Policy strict-origin-when-cross-origin;
    
    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;
    
    # Static files
    location /css/ {
        alias /var/www/class-status-dashboard/frontend/css/;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
    
    location /js/ {
        alias /var/www/class-status-dashboard/frontend/js/;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
    
    # Proxy to Node.js application
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Timeouts
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
    
    # WebSocket support
    location /socket.io/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
    
    # Enable site
    ln -sf "/etc/nginx/sites-available/$APP_NAME" "/etc/nginx/sites-enabled/"
    rm -f /etc/nginx/sites-enabled/default
    
    # Test configuration
    nginx -t
    
    # Start and enable Nginx
    systemctl start nginx
    systemctl enable nginx
    
    log "Nginx installed and configured"
}

# Setup SSL with Let's Encrypt
setup_ssl() {
    log "Setting up SSL with Let's Encrypt..."
    
    # Install Certbot
    apt-get install -y certbot python3-certbot-nginx
    
    warn "To complete SSL setup, run: certbot --nginx -d yourdomain.com"
    warn "Make sure your domain points to this server before running certbot"
}

# Configure firewall
setup_firewall() {
    log "Configuring UFW firewall..."
    
    # Install UFW if not present
    apt-get install -y ufw
    
    # Reset to defaults
    ufw --force reset
    
    # Default policies
    ufw default deny incoming
    ufw default allow outgoing
    
    # Allow SSH (be careful!)
    ufw allow 22/tcp
    
    # Allow HTTP and HTTPS
    ufw allow 80/tcp
    ufw allow 443/tcp
    
    # Enable firewall
    ufw --force enable
    
    log "Firewall configured"
}

# Setup system monitoring
setup_monitoring() {
    log "Setting up system monitoring..."
    
    # Install htop for system monitoring
    apt-get install -y htop iotop nethogs
    
    # Setup basic system monitoring with PM2
    pm2 install pm2-server-monit
    
    log "System monitoring tools installed"
}

# Create application user and directories
setup_app_structure() {
    log "Setting up application structure..."
    
    # Create directories
    mkdir -p /var/www/$APP_NAME
    mkdir -p /var/log/$APP_NAME
    mkdir -p /var/backups/$APP_NAME
    
    # Set ownership
    chown -R $APP_USER:$APP_USER /var/www/$APP_NAME
    chown -R $APP_USER:$APP_USER /var/log/$APP_NAME
    chown -R $APP_USER:$APP_USER /var/backups/$APP_NAME
    
    # Set permissions
    chmod -R 755 /var/www/$APP_NAME
    chmod -R 755 /var/log/$APP_NAME
    chmod -R 755 /var/backups/$APP_NAME
    
    log "Application structure created"
}

# Setup automatic security updates
setup_security_updates() {
    log "Setting up automatic security updates..."
    
    apt-get install -y unattended-upgrades
    
    # Configure automatic updates
    cat > /etc/apt/apt.conf.d/50unattended-upgrades << 'EOF'
Unattended-Upgrade::Allowed-Origins {
    "${distro_id}:${distro_codename}-security";
    "${distro_id}ESMApps:${distro_codename}-apps-security";
    "${distro_id}ESM:${distro_codename}-infra-security";
};

Unattended-Upgrade::AutoFixInterruptedDpkg "true";
Unattended-Upgrade::MinimalSteps "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "false";
EOF
    
    # Enable automatic updates
    cat > /etc/apt/apt.conf.d/20auto-upgrades << 'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
    
    log "Automatic security updates configured"
}

# Main setup function
main() {
    log "Starting production server setup for $APP_NAME..."
    
    check_root
    update_system
    install_nodejs
    install_pm2
    install_nginx
    setup_ssl
    setup_firewall
    setup_monitoring
    setup_app_structure
    setup_security_updates
    
    log "Production server setup completed!"
    log ""
    log "Next steps:"
    log "1. Clone your application repository to /var/www/$APP_NAME"
    log "2. Configure your domain name in Nginx"
    log "3. Run certbot to setup SSL certificates"
    log "4. Run the deployment script: ./scripts/deploy.sh"
    log ""
    log "Useful commands:"
    log "- Check Nginx status: systemctl status nginx"
    log "- Check PM2 processes: pm2 status"
    log "- View application logs: pm2 logs $APP_NAME"
    log "- Monitor system: htop"
}

# Run main function
main "$@"