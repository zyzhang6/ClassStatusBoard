#!/bin/bash

# Setup CloudWatch monitoring for the application
# This script configures CloudWatch agent and custom metrics

set -e

LOG_FILE="/var/log/setup-monitoring.log"

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] ERROR: $1" | tee -a "$LOG_FILE"
    exit 1
}

log "Setting up CloudWatch monitoring..."

# Install CloudWatch agent if not present
if ! command -v /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl &> /dev/null; then
    log "Installing CloudWatch agent..."
    yum install -y amazon-cloudwatch-agent
fi

# Create CloudWatch agent configuration
log "Creating CloudWatch agent configuration..."
cat > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json << 'EOF'
{
    "agent": {
        "metrics_collection_interval": 60,
        "run_as_user": "cwagent"
    },
    "logs": {
        "logs_collected": {
            "files": {
                "collect_list": [
                    {
                        "file_path": "/var/log/class-status-dashboard/*.log",
                        "log_group_name": "/aws/ec2/class-status-dashboard/application",
                        "log_stream_name": "{instance_id}/application",
                        "timezone": "UTC",
                        "multi_line_start_pattern": "^\\d{4}-\\d{2}-\\d{2}"
                    },
                    {
                        "file_path": "/var/log/nginx/access.log",
                        "log_group_name": "/aws/ec2/class-status-dashboard/nginx",
                        "log_stream_name": "{instance_id}/access",
                        "timezone": "UTC"
                    },
                    {
                        "file_path": "/var/log/nginx/error.log",
                        "log_group_name": "/aws/ec2/class-status-dashboard/nginx",
                        "log_stream_name": "{instance_id}/error",
                        "timezone": "UTC"
                    },
                    {
                        "file_path": "/var/log/codedeploy-agent/*.log",
                        "log_group_name": "/aws/ec2/class-status-dashboard/codedeploy",
                        "log_stream_name": "{instance_id}/codedeploy",
                        "timezone": "UTC"
                    }
                ]
            }
        }
    },
    "metrics": {
        "namespace": "ClassStatusDashboard",
        "metrics_collected": {
            "cpu": {
                "measurement": [
                    "cpu_usage_idle",
                    "cpu_usage_iowait",
                    "cpu_usage_user",
                    "cpu_usage_system"
                ],
                "metrics_collection_interval": 60,
                "totalcpu": false
            },
            "disk": {
                "measurement": [
                    "used_percent"
                ],
                "metrics_collection_interval": 60,
                "resources": [
                    "*"
                ]
            },
            "diskio": {
                "measurement": [
                    "io_time",
                    "read_bytes",
                    "write_bytes",
                    "reads",
                    "writes"
                ],
                "metrics_collection_interval": 60,
                "resources": [
                    "*"
                ]
            },
            "mem": {
                "measurement": [
                    "mem_used_percent"
                ],
                "metrics_collection_interval": 60
            },
            "netstat": {
                "measurement": [
                    "tcp_established",
                    "tcp_time_wait"
                ],
                "metrics_collection_interval": 60
            },
            "swap": {
                "measurement": [
                    "swap_used_percent"
                ],
                "metrics_collection_interval": 60
            }
        }
    }
}
EOF

# Start CloudWatch agent
log "Starting CloudWatch agent..."
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
    -a fetch-config \
    -m ec2 \
    -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json \
    -s

# Enable CloudWatch agent to start on boot
systemctl enable amazon-cloudwatch-agent

# Create custom metrics script
log "Creating custom metrics script..."
cat > /usr/local/bin/send-custom-metrics.sh << 'EOF'
#!/bin/bash

# Send custom application metrics to CloudWatch

NAMESPACE="ClassStatusDashboard"
INSTANCE_ID=$(curl -s http://169.254.169.254/latest/meta-data/instance-id)

# Function to send metric
send_metric() {
    local metric_name=$1
    local value=$2
    local unit=$3
    local dimensions=$4
    
    aws cloudwatch put-metric-data \
        --namespace "$NAMESPACE" \
        --metric-data MetricName="$metric_name",Value="$value",Unit="$unit",Dimensions="$dimensions" \
        --region $(curl -s http://169.254.169.254/latest/meta-data/placement/region)
}

# Check if application is running
if pm2 list | grep -q "online"; then
    send_metric "ApplicationStatus" 1 "Count" "InstanceId=$INSTANCE_ID"
    
    # Get PM2 process count
    pm2_processes=$(pm2 list | grep -c "online" || echo 0)
    send_metric "PM2ProcessCount" "$pm2_processes" "Count" "InstanceId=$INSTANCE_ID"
    
    # Check application health
    if curl -f -s http://localhost:3000/api/health > /dev/null; then
        send_metric "HealthCheckStatus" 1 "Count" "InstanceId=$INSTANCE_ID"
        
        # Get response time
        response_time=$(curl -w "%{time_total}" -s -o /dev/null http://localhost:3000/api/health)
        response_time_ms=$(echo "$response_time * 1000" | bc)
        send_metric "HealthCheckResponseTime" "$response_time_ms" "Milliseconds" "InstanceId=$INSTANCE_ID"
    else
        send_metric "HealthCheckStatus" 0 "Count" "InstanceId=$INSTANCE_ID"
    fi
    
    # Database size
    if [ -f "/var/www/class-status-dashboard/data/class_status.db" ]; then
        db_size=$(stat -c%s "/var/www/class-status-dashboard/data/class_status.db")
        send_metric "DatabaseSize" "$db_size" "Bytes" "InstanceId=$INSTANCE_ID"
    fi
    
else
    send_metric "ApplicationStatus" 0 "Count" "InstanceId=$INSTANCE_ID"
fi

# Nginx status
if systemctl is-active --quiet nginx; then
    send_metric "NginxStatus" 1 "Count" "InstanceId=$INSTANCE_ID"
else
    send_metric "NginxStatus" 0 "Count" "InstanceId=$INSTANCE_ID"
fi

# Log file sizes
if [ -d "/var/log/class-status-dashboard" ]; then
    log_size=$(du -sb /var/log/class-status-dashboard | cut -f1)
    send_metric "LogDirectorySize" "$log_size" "Bytes" "InstanceId=$INSTANCE_ID"
fi
EOF

chmod +x /usr/local/bin/send-custom-metrics.sh

# Install bc for calculations
yum install -y bc

# Setup cron job for custom metrics
log "Setting up cron job for custom metrics..."
(crontab -l 2>/dev/null; echo "*/5 * * * * /usr/local/bin/send-custom-metrics.sh") | crontab -

# Create CloudWatch dashboard
log "Creating CloudWatch dashboard..."
cat > /tmp/dashboard.json << EOF
{
    "widgets": [
        {
            "type": "metric",
            "x": 0,
            "y": 0,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "ClassStatusDashboard", "ApplicationStatus" ],
                    [ ".", "HealthCheckStatus" ],
                    [ ".", "NginxStatus" ]
                ],
                "period": 300,
                "stat": "Average",
                "region": "$(curl -s http://169.254.169.254/latest/meta-data/placement/region)",
                "title": "Application Status"
            }
        },
        {
            "type": "metric",
            "x": 12,
            "y": 0,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "ClassStatusDashboard", "HealthCheckResponseTime" ]
                ],
                "period": 300,
                "stat": "Average",
                "region": "$(curl -s http://169.254.169.254/latest/meta-data/placement/region)",
                "title": "Response Time"
            }
        },
        {
            "type": "metric",
            "x": 0,
            "y": 6,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "AWS/EC2", "CPUUtilization", "InstanceId", "$(curl -s http://169.254.169.254/latest/meta-data/instance-id)" ]
                ],
                "period": 300,
                "stat": "Average",
                "region": "$(curl -s http://169.254.169.254/latest/meta-data/placement/region)",
                "title": "CPU Utilization"
            }
        },
        {
            "type": "metric",
            "x": 12,
            "y": 6,
            "width": 12,
            "height": 6,
            "properties": {
                "metrics": [
                    [ "ClassStatusDashboard", "DatabaseSize" ],
                    [ ".", "LogDirectorySize" ]
                ],
                "period": 300,
                "stat": "Average",
                "region": "$(curl -s http://169.254.169.254/latest/meta-data/placement/region)",
                "title": "Storage Usage"
            }
        }
    ]
}
EOF

# Create the dashboard
aws cloudwatch put-dashboard \
    --dashboard-name "ClassStatusDashboard" \
    --dashboard-body file:///tmp/dashboard.json \
    --region $(curl -s http://169.254.169.254/latest/meta-data/placement/region) || log "Failed to create dashboard (may not have permissions)"

rm /tmp/dashboard.json

log "CloudWatch monitoring setup completed"