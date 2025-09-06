# Design Document

## Overview

The Class Status Dashboard is a real-time web application that provides football training class status information across multiple locations and time slots. The system consists of two main interfaces: a public parent dashboard for viewing class status and an administrative coach interface for updating status information. The architecture emphasizes real-time updates, data persistence, and responsive design.

## Architecture

### System Architecture

```mermaid
graph TB
    subgraph "Client Layer"
        PD[Parent Dashboard]
        CD[Coach Dashboard]
    end
    
    subgraph "Application Layer"
        WS[Web Server]
        API[REST API]
        WSS[WebSocket Server]
        AUTH[Authentication Service]
    end
    
    subgraph "Data Layer"
        DB[(SQLite Database)]
        CACHE[In-Memory Cache]
    end
    
    PD --> WS
    CD --> WS
    PD <--> WSS
    CD <--> WSS
    WS --> API
    API --> AUTH
    API --> DB
    WSS --> CACHE
    CACHE <--> DB
```

### Technology Stack

- **Frontend**: HTML5, CSS3, JavaScript (Vanilla or lightweight framework)
- **Backend**: Node.js with Express.js
- **Real-time Communication**: WebSocket (Socket.IO)
- **Database**: SQLite for simplicity and portability
- **Authentication**: JWT-based session management
- **Deployment**: Single server deployment with PM2 process management

## Components and Interfaces

### Frontend Components

#### Parent Dashboard Component
- **Purpose**: Display read-only class status grid
- **Features**:
  - 5x4 grid layout (locations × time slots)
  - Visual status indicators (green/black lights)
  - Hover tooltips with timestamp information
  - Responsive design for mobile/desktop
  - Real-time updates via WebSocket

#### Coach Dashboard Component
- **Purpose**: Administrative interface for status management
- **Features**:
  - Same grid layout as parent dashboard
  - Clickable cells for status toggling
  - Visual feedback for updates
  - Authentication-protected access
  - Real-time synchronization

#### Shared UI Components
- **StatusGrid**: Reusable grid component
- **StatusCell**: Individual cell with light indicator
- **Tooltip**: Hover information display
- **AuthForm**: Login interface for coaches

### Backend Components

#### API Endpoints
```
GET /api/status - Retrieve all class statuses
PUT /api/status/:location/:timeslot - Update specific class status
POST /api/auth/login - Coach authentication
GET /api/auth/verify - Verify authentication token
```

#### WebSocket Events
```
'status_update' - Broadcast status changes to all clients
'connection' - Handle new client connections
'disconnect' - Clean up client connections
```

#### Services
- **StatusService**: Business logic for status management
- **AuthService**: Authentication and authorization
- **DatabaseService**: Data persistence operations
- **WebSocketService**: Real-time communication management

## Data Models

### Class Status Model
```javascript
{
  id: String,           // Unique identifier (location_timeslot)
  location: String,     // Location A, B, C, D, E
  timeslot: String,     // 9am, 10am, 11am, 12pm
  status: String,       // 'active' or 'cancelled'
  lastUpdated: Date,    // Timestamp of last update
  updatedBy: String     // 'system' or coach identifier
}
```

### Database Schema
```sql
CREATE TABLE class_status (
  id TEXT PRIMARY KEY,
  location TEXT NOT NULL,
  timeslot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  last_updated DATETIME NOT NULL,
  updated_by TEXT NOT NULL,
  UNIQUE(location, timeslot)
);

CREATE TABLE coaches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Default Data Initialization
- 20 records (5 locations × 4 time slots)
- All statuses default to 'active'
- Daily reset at 6:00 AM with 'system' as updater
- Automatic timestamp generation

## Error Handling

### Client-Side Error Handling
- **Network Connectivity**: Display offline indicator when WebSocket disconnects
- **Authentication Failures**: Redirect to login with error message
- **Update Failures**: Show temporary error notification, retry mechanism
- **Loading States**: Display loading indicators during data fetching

### Server-Side Error Handling
- **Database Errors**: Log errors, return appropriate HTTP status codes
- **Authentication Errors**: Return 401/403 with clear error messages
- **Validation Errors**: Return 400 with field-specific error details
- **WebSocket Errors**: Graceful connection handling and reconnection

### Error Recovery Strategies
- **Automatic Retry**: Failed updates retry up to 3 times with exponential backoff
- **Graceful Degradation**: System functions without real-time updates if WebSocket fails
- **Data Consistency**: Database transactions ensure atomic updates
- **Logging**: Comprehensive error logging for debugging and monitoring

## Testing Strategy

### Unit Testing
- **Frontend**: Test individual components and utility functions
- **Backend**: Test API endpoints, services, and data models
- **Database**: Test CRUD operations and data integrity
- **Authentication**: Test login, token validation, and authorization

### Integration Testing
- **API Integration**: Test complete request/response cycles
- **WebSocket Communication**: Test real-time update propagation
- **Database Integration**: Test data persistence and retrieval
- **Authentication Flow**: Test complete login and session management

### End-to-End Testing
- **Parent Dashboard**: Test complete user journey for viewing status
- **Coach Dashboard**: Test authentication and status update workflows
- **Real-time Updates**: Test status changes propagating to all connected clients
- **Mobile Responsiveness**: Test functionality across different screen sizes

### Performance Testing
- **Load Testing**: Test system behavior with multiple concurrent users
- **WebSocket Scalability**: Test real-time updates with many connected clients
- **Database Performance**: Test query performance with historical data
- **Response Time**: Ensure sub-3-second page load times

### Test Data Management
- **Seed Data**: Automated creation of test class status records
- **Test Isolation**: Each test uses independent data sets
- **Cleanup**: Automated cleanup of test data after test runs
- **Mock Services**: Mock external dependencies for reliable testing

## Security Considerations

### Authentication Security
- **Password Hashing**: Use bcrypt for secure password storage
- **JWT Tokens**: Short-lived tokens with secure signing keys
- **Session Management**: Proper token expiration and refresh handling
- **Brute Force Protection**: Rate limiting on login attempts

### Data Security
- **Input Validation**: Sanitize all user inputs
- **SQL Injection Prevention**: Use parameterized queries
- **XSS Protection**: Escape output and use Content Security Policy
- **HTTPS**: Enforce secure connections in production

### Access Control
- **Role-Based Access**: Separate parent and coach access levels
- **API Protection**: Authenticate all administrative endpoints
- **WebSocket Security**: Validate client connections
- **CORS Configuration**: Restrict cross-origin requests appropriately