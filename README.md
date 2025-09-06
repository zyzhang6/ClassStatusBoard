# Class Status Dashboard

A real-time web application for displaying football training class status across multiple locations and time slots.

## Features

- Real-time class status updates
- Parent dashboard for viewing class availability
- Coach administrative interface for status management
- Mobile-responsive design
- WebSocket-based real-time communication

## Project Structure

```
├── backend/           # Server-side code
├── frontend/          # Client-side code
├── shared/            # Shared utilities and components
├── package.json       # Project dependencies and scripts
└── README.md         # Project documentation
```

## Installation

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Start the production server:
   ```bash
   npm start
   ```

## Development

- `npm run dev` - Start development server with auto-reload
- `npm test` - Run test suite
- `npm start` - Start production server

## Technology Stack

- **Backend**: Node.js, Express.js, Socket.IO
- **Database**: SQLite
- **Authentication**: JWT, bcrypt
- **Frontend**: HTML5, CSS3, JavaScript
- **Real-time**: WebSocket (Socket.IO)