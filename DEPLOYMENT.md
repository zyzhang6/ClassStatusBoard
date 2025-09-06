# Production Deployment Guide

This guide covers the complete deployment process for the Class Status Dashboard application in a production environment.

## Prerequisites

- Ubuntu 20.04+ or similar Linux distribution
- Root or sudo access
- Domain name (optional, for SSL certificates)
- Minimum 1GB RAM, 1 CPU core, 10GB disk space

## Quick Start

For a fresh server setup, run the automated setup script:

```bash
# Download and run the setup script
curl -fsSL https://raw.githubusercontent.com/your-repo/class-status-dashboard/main/scripts/setup-production.sh | sudo bash
```

For deployment on an already configured server:

```bash
# Clone the repository
git clone https://github.com/your-repo/class-status-dashboard.git /var/www/class-status-dashboard

# Run deployment script
cd /var/www/class-status-dashboard
sudo ./scripts/deploy.sh
```

## Manual Setup Process

### 1. Server Preparation

#### Update System
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl wget git build-essential software-properties-common
```

#### Install Node.js 18+
```bash
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs
```

#### Install PM2
```bash
sudo npm install -g pm2
pm2 install pm2-logrotate
```

#### Install and Configure Nginx
```bash
sudo apt install -y nginx
sudo systemctl start nginx
sudo systemctl enable nginx
```

### 2. Application Setup

#### Clone Repository
```bash
sudo mkdir -p /var/www/class-status-dashboard
sudo chown -R www-data:www-data /var/www/class-status-dashboard
cd /var/www/class-status-dashboard
git clone https://github.com/your-repo/class-status-dashboard.git .
```

#### Install Dependencies
```bash
npm ci --production
```

#### Configure Environment
```bash
# Copy production environment file
cp .env.production .env

# Edit environment variables
sudo nano .env
```

Required environment variables:
```bash
NODE_ENV=production
PORT=3000
JWT_SECRET=your-super-secure-jwt-secret-key
DB_PATH=./data/class_status.db
CORS_ORIGIN=https://yourdomain.com
SSL_CERT_PATH=./ssl/cert.pem
SSL_KEY_PATH=./ssl/key.pem
```

### 3. Database Setup

```bash
# Create database directory
mkdir -p data/backups
sudo chown -R www-data:www-data data

# Initialize database
node backend/database/schema.js
node backend/database/seed.js
```

### 4. SSL Certificate Setup

#### Option A: Self-signed certificates (Development/Testing)
```bash
cd backend/ssl
node generate-ssl.js
```

#### Option B: Let's Encrypt (Production)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

### 5. Nginx Configuration

Create `/etc/nginx/sites-available/class-status-dashboard`:

```nginx
server {
    listen 80;
    server_name yourdomain.com;
    
    # Redirect HTTP to HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name yourdomain.com;
    
    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384:DHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    
    # Security Headers
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;
    add_header X-XSS-Protection "1; mode=block";
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    
    # Gzip Compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;
    
    # Static Files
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
    
    # Proxy to Node.js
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
    }
    
    # WebSocket Support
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
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/class-status-dashboard /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

### 6. Start Application with PM2

```bash
# Start application
pm2 start ecosystem.config.js --env production

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup systemd -u www-data --hp /var/www
```

### 7. Firewall Configuration

```bash
sudo ufw allow 22/tcp   # SSH
sudo ufw allow 80/tcp   # HTTP
sudo ufw allow 443/tcp  # HTTPS
sudo ufw enable
```

## Monitoring and Maintenance

### PM2 Commands
```bash
# Check application status
pm2 status

# View logs
pm2 logs class-status-dashboard

# Restart application
pm2 restart class-status-dashboard

# Monitor resources
pm2 monit
```

### Log Files
- Application logs: `/var/log/class-status-dashboard/`
- PM2 logs: `~/.pm2/logs/`
- Nginx logs: `/var/log/nginx/`

### Database Backup
```bash
# Manual backup
cp /var/www/class-status-dashboard/data/class_status.db /var/backups/class-status-dashboard/backup-$(date +%Y%m%d).db

# Automated backup (add to crontab)
0 2 * * * cp /var/www/class-status-dashboard/data/class_status.db /var/backups/class-status-dashboard/backup-$(date +\%Y\%m\%d).db
```

## Updates and Deployment

### Automated Deployment
```bash
cd /var/www/class-status-dashboard
sudo ./scripts/deploy.sh
```

### Manual Update Process
```bash
# Stop application
pm2 stop class-status-dashboard

# Backup current version
sudo cp -r /var/www/class-status-dashboard /var/backups/class-status-dashboard/backup-$(date +%Y%m%d)

# Pull latest changes
git pull origin main

# Install dependencies
npm ci --production

# Restart application
pm2 start class-status-dashboard
```

## Security Considerations

### Regular Updates
```bash
# System updates
sudo apt update && sudo apt upgrade -y

# Node.js security updates
npm audit fix

# PM2 updates
npm update -g pm2
```

### SSL Certificate Renewal
```bash
# Test renewal
sudo certbot renew --dry-run

# Setup automatic renewal
sudo crontab -e
# Add: 0 12 * * * /usr/bin/certbot renew --quiet
```

### Security Headers
The Nginx configuration includes security headers:
- X-Frame-Options: DENY
- X-Content-Type-Options: nosniff
- X-XSS-Protection: 1; mode=block
- Strict-Transport-Security (HSTS)

## Troubleshooting

### Common Issues

#### Application Won't Start
```bash
# Check PM2 logs
pm2 logs class-status-dashboard

# Check system resources
htop

# Check disk space
df -h
```

#### Database Issues
```bash
# Check database file permissions
ls -la /var/www/class-status-dashboard/data/

# Test database connection
node -e "const db = require('./backend/database/connection'); db.connect().then(() => console.log('OK')).catch(console.error)"
```

#### SSL Certificate Issues
```bash
# Check certificate status
sudo certbot certificates

# Test SSL configuration
openssl s_client -connect yourdomain.com:443
```

### Performance Optimization

#### Enable Gzip Compression
Already configured in Nginx configuration above.

#### Database Optimization
```bash
# Analyze database
sqlite3 /var/www/class-status-dashboard/data/class_status.db "ANALYZE;"

# Vacuum database
sqlite3 /var/www/class-status-dashboard/data/class_status.db "VACUUM;"
```

#### PM2 Cluster Mode
The ecosystem.config.js is already configured for cluster mode with `instances: 'max'`.

## Support

For issues and support:
1. Check application logs: `pm2 logs class-status-dashboard`
2. Check system logs: `sudo journalctl -u nginx`
3. Monitor system resources: `htop`
4. Review this documentation
5. Check the project repository for updates

## Environment Variables Reference

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| NODE_ENV | Environment mode | development | Yes |
| PORT | Application port | 3000 | No |
| JWT_SECRET | JWT signing secret | - | Yes |
| DB_PATH | Database file path | ./data/class_status.db | No |
| DB_BACKUP_PATH | Backup directory | ./data/backups/ | No |
| CORS_ORIGIN | Allowed CORS origins | * | No |
| SSL_CERT_PATH | SSL certificate path | ./ssl/cert.pem | No |
| SSL_KEY_PATH | SSL private key path | ./ssl/key.pem | No |
| LOG_LEVEL | Logging level | info | No |
| LOG_FILE_PATH | Log file directory | ./logs/ | No |
| RATE_LIMIT_WINDOW_MS | Rate limit window | 900000 | No |
| RATE_LIMIT_MAX_REQUESTS | Max requests per window | 100 | No |