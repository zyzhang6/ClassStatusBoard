# Authentication System Documentation

## Overview

The Class Status Dashboard uses JWT (JSON Web Token) based authentication to secure administrative endpoints. Only authenticated coaches can update class statuses.

## Components

### 1. Coach Repository (`backend/database/coachRepository.js`)
- Handles coach data persistence in SQLite database
- Provides password hashing using bcrypt (12 salt rounds)
- Methods for creating, finding, and verifying coaches

### 2. JWT Utilities (`backend/utils/jwtUtils.js`)
- Token generation and verification
- Support for both access tokens (24h) and refresh tokens (7d)
- Secure token extraction from Authorization headers

### 3. Authentication Middleware (`backend/middleware/auth.js`)
- `authenticateToken`: Requires valid JWT token
- `optionalAuth`: Adds coach data if token is valid, but doesn't require it
- `requireAuth`: Ensures user is authenticated (use after authenticateToken)
- `validateLoginRequest`: Validates login request body

### 4. Authentication Routes (`backend/routes/auth.js`)
- `POST /api/auth/login`: Coach login with username/password
- `GET /api/auth/verify`: Verify JWT token validity
- `POST /api/auth/refresh`: Refresh access token using refresh token
- `POST /api/auth/logout`: Logout endpoint (client-side token removal)
- `GET /api/auth/profile`: Get authenticated coach profile

## API Endpoints

### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "admin123"
}
```

**Response (Success):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "coach": {
      "id": 1,
      "username": "admin",
      "createdAt": "2025-09-06T09:21:06.000Z"
    },
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "tokenType": "Bearer",
      "expiresIn": "24h"
    }
  }
}
```

### Verify Token
```http
GET /api/auth/verify
Authorization: Bearer <access_token>
```

**Response (Success):**
```json
{
  "success": true,
  "message": "Token is valid",
  "data": {
    "coach": {
      "id": 1,
      "username": "admin",
      "createdAt": "2025-09-06T09:21:06.000Z"
    },
    "authenticated": true
  }
}
```

### Refresh Token
```http
POST /api/auth/refresh
Content-Type: application/json

{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

## Protected Routes

The following routes require authentication:
- `PUT /api/status/:location/:timeslot` - Update class status

To access protected routes, include the JWT token in the Authorization header:
```http
Authorization: Bearer <access_token>
```

## Default Coaches

The system comes with these default coaches for testing:
- **admin** / admin123
- **coach1** / coach123  
- **coach2** / coach456

## Security Features

1. **Password Hashing**: Uses bcrypt with 12 salt rounds
2. **JWT Security**: Tokens are signed and include expiration
3. **Input Validation**: All inputs are validated and sanitized
4. **Error Handling**: Secure error messages that don't leak sensitive information
5. **Token Verification**: Tokens are verified on each protected request

## Environment Variables

- `JWT_SECRET`: Secret key for signing JWT tokens (default: development key)
- `JWT_EXPIRES_IN`: Token expiration time (default: 24h)

## Testing

Run the authentication tests:
```bash
# Test core authentication functionality
node backend/test-auth.js

# Test API endpoints
node backend/test-auth-api.js

# Seed default coaches
node backend/database/seedCoaches.js
```

## Usage in Frontend

```javascript
// Login
const response = await fetch('/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
});

const { data } = await response.json();
const token = data.tokens.accessToken;

// Store token (localStorage, sessionStorage, or secure cookie)
localStorage.setItem('authToken', token);

// Use token for protected requests
const updateResponse = await fetch('/api/status/Location%20A/9am', {
  method: 'PUT',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({ status: 'cancelled' })
});
```