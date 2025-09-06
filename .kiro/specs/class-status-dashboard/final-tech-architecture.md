# Class Status Dashboard - Final Technical Architecture

## 🏗️ **System Overview**

The Class Status Dashboard is a real-time web application deployed on AWS that enables football training companies to manage and display class statuses across multiple locations and time slots.

### **Live Application**
- **Production URL**: http://ec2-23-20-255-220.compute-1.amazonaws.com
- **Coach Dashboard**: http://ec2-23-20-255-220.compute-1.amazonaws.com/coach.html
- **Deployment Date**: September 6, 2025
- **Status**: ✅ Fully Operational

---

## 🌐 **High-Level Architecture**

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   End Users     │    │   AWS Cloud      │    │   Application   │
│                 │    │                  │    │                 │
│ Parents/Coaches │◄──►│ EC2 + Nginx      │◄──►│ Node.js Server  │
│   (Browsers)    │    │ Load Balancer    │    │   + Socket.io   │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                │                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │   CloudWatch     │    │   SQLite DB     │
                       │   Monitoring     │    │   + File System │
                       └──────────────────┘    └─────────────────┘
```

---

## 🖥️ **Infrastructure Architecture**

### **AWS Components**

#### **Compute & Networking**
- **EC2 Instance**: t3.micro (1 vCPU, 1GB RAM)
  - **Instance ID**: i-059c0e1e552cda670
  - **Public IP**: 23.20.255.220
  - **Region**: us-east-1
  - **OS**: Amazon Linux 2

#### **Security**
- **Security Groups**: 
  - HTTP (80), HTTPS (443), SSH (22)
  - Application port (3000) for internal communication
- **IAM Roles**: EC2 instance profile with CloudWatch and S3 permissions
- **Key Pair**: class-status-dashboard-key.pem

#### **Storage & Backup**
- **S3 Bucket**: class-status-dashboard-deployments-892485119948-us-east-1
  - Deployment artifacts storage
  - Database backups
  - Versioning enabled

#### **Infrastructure as Code**
- **CloudFormation Stack**: class-status-dashboard
- **Template**: aws/cloudformation/simple-infrastructure.yaml

---

## 🔧 **Application Architecture**

### **Technology Stack**

#### **Backend**
- **Runtime**: Node.js v16.20.2
- **Framework**: Express.js v4.18.2
- **Process Manager**: PM2 (cluster mode, 2 instances)
- **Database**: SQLite v5.1.6
- **Authentication**: JWT (JSON Web Tokens)
- **Real-time**: Socket.io v4.7.2

#### **Frontend**
- **Technology**: Vanilla JavaScript (ES6+)
- **Styling**: CSS3 with responsive design
- **Real-time Updates**: Socket.io client
- **Build**: Minified assets for production

#### **Reverse Proxy**
- **Web Server**: Nginx v1.28.0
- **SSL Termination**: HTTP (upgradeable to HTTPS)
- **Static File Serving**: CSS, JS, HTML
- **API Proxying**: Backend API requests
- **WebSocket Support**: Socket.io connections

---

## 📁 **Directory Structure**

```
/var/www/class-status-dashboard/
├── backend/
│   ├── database/
│   │   ├── connection.js          # Database connection pool
│   │   ├── schema.js              # Database schema definition
│   │   ├── classStatusRepository.js
│   │   ├── coachRepository.js
│   │   └── seed.js                # Initial data seeding
│   ├── middleware/
│   │   ├── auth.js                # JWT authentication
│   │   ├── security.js            # CORS & security headers
│   │   ├── validation.js          # Request validation
│   │   ├── errorHandler.js        # Error handling
│   │   └── performance.js         # Performance monitoring
│   ├── routes/
│   │   ├── auth.js                # Authentication endpoints
│   │   ├── status.js              # Class status CRUD
│   │   └── health.js              # Health check endpoints
│   ├── services/
│   │   ├── webSocketService.js    # Real-time communication
│   │   ├── resetService.js        # Daily reset functionality
│   │   └── cacheService.js        # In-memory caching
│   ├── utils/
│   │   ├── jwtUtils.js            # JWT token management
│   │   ├── logger.js              # Structured logging
│   │   └── timeUtils.js           # Time formatting utilities
│   └── server.js                  # Main application entry point
├── frontend/
│   ├── css/
│   │   ├── styles.css             # Main stylesheet
│   │   └── coach.css              # Coach dashboard styles
│   ├── js/
│   │   ├── app.js                 # Parent dashboard logic
│   │   ├── coach.js               # Coach dashboard logic
│   │   ├── components/            # Reusable UI components
│   │   └── utils/                 # Frontend utilities
│   ├── index.html                 # Parent dashboard
│   └── coach.html                 # Coach dashboard
├── data/
│   ├── class_status.db            # SQLite database file
│   └── backups/                   # Database backups
├── logs/                          # Application logs
├── ecosystem.config.js            # PM2 configuration
├── package.json                   # Node.js dependencies
└── .env                           # Environment variables
```

---

## 🔄 **Data Flow Architecture**

### **Request Flow**

```
1. User Request
   ↓
2. Nginx (Reverse Proxy)
   ├── Static Files → Direct serve
   └── API Requests → Forward to Node.js
   ↓
3. Express.js Application
   ├── Authentication Middleware
   ├── CORS Middleware
   ├── Validation Middleware
   └── Route Handlers
   ↓
4. Business Logic Layer
   ├── Repository Pattern
   ├── Service Layer
   └── Database Operations
   ↓
5. SQLite Database
   ↓
6. Response + WebSocket Broadcast
```

### **Real-time Updates**

```
Coach Update → API Endpoint → Database → WebSocket Broadcast → All Connected Clients
```

---

## 🗄️ **Database Architecture**

### **SQLite Schema**

#### **class_status Table**
```sql
CREATE TABLE class_status (
    id TEXT PRIMARY KEY,
    location TEXT NOT NULL,
    timeslot TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'cancelled')),
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_by TEXT DEFAULT 'system',
    UNIQUE(location, timeslot)
);
```

#### **coaches Table**
```sql
CREATE TABLE coaches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_login DATETIME,
    is_active BOOLEAN DEFAULT 1
);
```

### **Data Model**
- **5 Locations**: Location A, B, C, D, E
- **4 Time Slots**: 9am, 10am, 11am, 12pm
- **Total Records**: 20 class status entries
- **Status Values**: 'active', 'cancelled'

---

## 🔐 **Security Architecture**

### **Authentication & Authorization**
- **JWT Tokens**: Stateless authentication
- **Token Expiry**: 24 hours (configurable)
- **Password Hashing**: bcrypt with salt rounds
- **Session Management**: Client-side token storage

### **Network Security**
- **CORS Policy**: Configured for cross-origin requests
- **Security Headers**: 
  - X-Frame-Options: DENY
  - X-Content-Type-Options: nosniff
  - X-XSS-Protection: 1; mode=block
- **Rate Limiting**: API endpoint protection
- **Input Validation**: Request sanitization

### **Data Security**
- **SQL Injection Prevention**: Parameterized queries
- **XSS Protection**: Input sanitization
- **CSRF Protection**: Token-based validation

---

## 📊 **Monitoring & Logging**

### **Application Monitoring**
- **Health Checks**: /api/health endpoint
- **Performance Metrics**: Response times, memory usage
- **Process Monitoring**: PM2 process management
- **Uptime Monitoring**: Automatic restart on failure

### **Logging Strategy**
- **Structured Logging**: JSON format with timestamps
- **Log Levels**: ERROR, WARN, INFO, DEBUG
- **Log Rotation**: Daily rotation with size limits
- **Log Storage**: Local file system + CloudWatch (configurable)

### **AWS CloudWatch Integration**
- **Custom Metrics**: Application health, response times
- **Log Aggregation**: Centralized log collection
- **Alerting**: Performance threshold monitoring
- **Dashboard**: Real-time metrics visualization

---

## 🚀 **Deployment Architecture**

### **CI/CD Pipeline**
- **Source Control**: Git repository
- **Deployment Method**: Manual deployment scripts
- **Process Management**: PM2 with ecosystem configuration
- **Zero Downtime**: Rolling restart capability

### **Environment Management**
- **Configuration**: Environment-specific .env files
- **Secrets Management**: Environment variables
- **Feature Flags**: Environment-based configuration

### **Backup Strategy**
- **Database Backups**: Automated daily backups to S3
- **Application Backups**: Code deployment artifacts
- **Configuration Backups**: Environment and config files
- **Retention Policy**: 30-day backup retention

---

## ⚡ **Performance Architecture**

### **Optimization Strategies**
- **Clustering**: PM2 cluster mode (2 instances)
- **Caching**: In-memory caching for frequent queries
- **Compression**: Gzip compression for static assets
- **CDN Ready**: Static asset optimization
- **Database Optimization**: Indexed queries, connection pooling

### **Scalability Considerations**
- **Horizontal Scaling**: Load balancer ready
- **Database Scaling**: Migration path to PostgreSQL/MySQL
- **Caching Layer**: Redis integration capability
- **Microservices**: Modular architecture for service separation

---

## 🔧 **Operational Architecture**

### **Process Management**
- **PM2 Configuration**: 
  - Cluster mode with max instances
  - Automatic restart on failure
  - Memory limit monitoring
  - Log management
  - Startup script integration

### **System Administration**
- **SSH Access**: Key-based authentication
- **User Management**: ec2-user with sudo privileges
- **Service Management**: systemd integration
- **Firewall**: UFW with minimal required ports

### **Maintenance Procedures**
- **Application Updates**: PM2 rolling restart
- **Database Maintenance**: Backup and optimization scripts
- **Log Cleanup**: Automated log rotation
- **Security Updates**: System package management

---

## 📈 **Metrics & KPIs**

### **Technical Metrics**
- **Uptime**: 99.9% target availability
- **Response Time**: <200ms average API response
- **Throughput**: 100+ concurrent users supported
- **Error Rate**: <1% application errors

### **Business Metrics**
- **Active Classes**: 20 class sessions monitored
- **Update Frequency**: Real-time status changes
- **User Engagement**: Coach login frequency
- **Data Accuracy**: Status synchronization across clients

---

## 🔮 **Future Architecture Considerations**

### **Scalability Enhancements**
- **Database Migration**: PostgreSQL for better concurrency
- **Caching Layer**: Redis for session and data caching
- **Load Balancing**: Application Load Balancer for multiple instances
- **CDN Integration**: CloudFront for global content delivery

### **Feature Expansions**
- **Mobile API**: REST API for mobile applications
- **Analytics**: Data warehouse integration
- **Notifications**: SMS/Email notification system
- **Multi-tenancy**: Support for multiple training companies

### **Security Improvements**
- **SSL/TLS**: HTTPS with Let's Encrypt certificates
- **WAF Integration**: Web Application Firewall
- **Audit Logging**: Comprehensive audit trail
- **Compliance**: GDPR/privacy regulation compliance

---

## 💰 **Cost Architecture**

### **Current Monthly Costs (Estimated)**
- **EC2 t3.micro**: ~$8.50/month
- **Data Transfer**: ~$1-2/month
- **S3 Storage**: ~$0.50/month
- **CloudWatch**: ~$1-2/month
- **Total**: ~$11-13/month

### **Cost Optimization**
- **Reserved Instances**: 40-60% savings for long-term usage
- **Spot Instances**: Development/testing environments
- **S3 Lifecycle**: Automated backup archival
- **CloudWatch Optimization**: Selective metric collection

---

## ✅ **Production Readiness Checklist**

### **Completed**
- ✅ Application deployment and configuration
- ✅ Database setup and seeding
- ✅ Authentication and authorization
- ✅ Real-time WebSocket communication
- ✅ Error handling and logging
- ✅ Performance monitoring
- ✅ Security hardening (basic)
- ✅ Backup strategy implementation
- ✅ Health check endpoints
- ✅ Process management with PM2

### **Recommended for Production**
- 🔄 SSL/HTTPS implementation
- 🔄 Domain name configuration
- 🔄 Enhanced monitoring and alerting
- 🔄 Automated backup verification
- 🔄 Load testing and performance tuning
- 🔄 Security audit and penetration testing
- 🔄 Disaster recovery procedures
- 🔄 Documentation and runbooks

---

## 📞 **Support & Maintenance**

### **Application Management**
- **Monitoring**: PM2 status, health checks
- **Logs**: Centralized logging with rotation
- **Updates**: Rolling deployment capability
- **Backup**: Automated daily database backups

### **Troubleshooting**
- **Health Endpoint**: /api/health for system status
- **Log Analysis**: Structured logging for debugging
- **Performance Metrics**: Real-time monitoring
- **Error Tracking**: Comprehensive error handling

---

**This architecture provides a robust, scalable, and maintainable foundation for the Class Status Dashboard, successfully deployed and operational on AWS infrastructure.**