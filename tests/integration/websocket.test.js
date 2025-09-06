/**
 * Integration tests for WebSocket communication
 */

const http = require('http');
const socketIo = require('socket.io');
const Client = require('socket.io-client');
const WebSocketService = require('../../backend/services/webSocketService');
const TestHelpers = require('../utils/testHelpers');

describe('WebSocket Integration', () => {
  let server;
  let io;
  let webSocketService;
  let testHelpers;
  let classStatusRepo;
  let clientSocket;
  let serverPort;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    const { classStatusRepo: repo } = await testHelpers.initializeTestDb();
    classStatusRepo = repo;

    // Create HTTP server and Socket.IO instance
    server = http.createServer();
    io = socketIo(server, {
      cors: { origin: "*", methods: ["GET", "POST"] }
    });

    // Initialize WebSocket service
    webSocketService = new WebSocketService(io, classStatusRepo);

    // Start server on random port
    await new Promise((resolve) => {
      server.listen(0, () => {
        serverPort = server.address().port;
        resolve();
      });
    });

    // Seed test data
    await testHelpers.seedClassStatuses();
  });

  afterEach(async () => {
    // Clean up client connections
    if (clientSocket && clientSocket.connected) {
      clientSocket.disconnect();
    }

    // Close server
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }

    await testHelpers.cleanup();
  });

  describe('client connection', () => {
    test('should handle client connection successfully', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        expect(clientSocket.connected).toBe(true);
        done();
      });

      clientSocket.on('connect_error', (error) => {
        done(error);
      });
    });

    test('should send connection acknowledgment', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connected', (data) => {
        expect(data.success).toBe(true);
        expect(data.message).toBe('Connected to Class Status Dashboard');
        expect(data.clientId).toBeDefined();
        expect(data.timestamp).toBeDefined();
        done();
      });
    });

    test('should track connected clients', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        const stats = webSocketService.getConnectionStats();
        expect(stats.connectedClients).toBe(1);
        done();
      });
    });
  });

  describe('initial data loading', () => {
    test('should send initial data on request', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('initial_data', (data) => {
        expect(data.success).toBe(true);
        expect(data.data).toHaveLength(20); // 5 locations × 4 timeslots
        expect(data.dataCount).toBe(20);
        expect(data.timestamp).toBeDefined();

        // Verify data structure
        const status = data.data[0];
        expect(status).toHaveProperty('id');
        expect(status).toHaveProperty('location');
        expect(status).toHaveProperty('timeslot');
        expect(status).toHaveProperty('status');
        expect(status).toHaveProperty('displayTimestamp');

        done();
      });
    });

    test('should handle initial data request errors gracefully', (done) => {
      // Close database to simulate error
      classStatusRepo.close().then(() => {
        clientSocket = Client(`http://localhost:${serverPort}`);

        clientSocket.on('connect', () => {
          clientSocket.emit('request_initial_data');
        });

        clientSocket.on('error', (data) => {
          expect(data.success).toBe(false);
          expect(data.type).toBe('data_error');
          expect(data.canRetry).toBe(true);
          done();
        });
      });
    });
  });

  describe('status updates broadcasting', () => {
    test('should broadcast status updates to all connected clients', (done) => {
      const client1 = Client(`http://localhost:${serverPort}`);
      const client2 = Client(`http://localhost:${serverPort}`);
      let receivedCount = 0;

      const statusUpdate = {
        id: 'Location A_9am',
        location: 'Location A',
        timeslot: '9am',
        status: 'cancelled',
        lastUpdated: new Date().toISOString(),
        updatedBy: 'coach1',
        displayTimestamp: 'Updated at 10:30 AM'
      };

      const handleStatusUpdate = (data) => {
        expect(data.success).toBe(true);
        expect(data.data).toMatchObject(statusUpdate);
        expect(data.timestamp).toBeDefined();

        receivedCount++;
        if (receivedCount === 2) {
          client1.disconnect();
          client2.disconnect();
          done();
        }
      };

      client1.on('status_update', handleStatusUpdate);
      client2.on('status_update', handleStatusUpdate);

      // Wait for both clients to connect, then broadcast
      let connectedCount = 0;
      const handleConnect = () => {
        connectedCount++;
        if (connectedCount === 2) {
          // Both clients connected, now broadcast update
          webSocketService.broadcastStatusUpdate(statusUpdate);
        }
      };

      client1.on('connect', handleConnect);
      client2.on('connect', handleConnect);
    });

    test('should handle broadcasting with no connected clients', () => {
      const statusUpdate = {
        id: 'Location A_9am',
        location: 'Location A',
        timeslot: '9am',
        status: 'cancelled'
      };

      // Should not throw error
      expect(() => {
        webSocketService.broadcastStatusUpdate(statusUpdate);
      }).not.toThrow();
    });
  });

  describe('system reset broadcasting', () => {
    test('should broadcast system reset to all clients', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        const resetData = {
          resetCount: 20,
          resetTime: new Date().toISOString(),
          message: 'All class statuses have been reset to active'
        };

        webSocketService.broadcastSystemReset(resetData);
      });

      clientSocket.on('system_reset', (data) => {
        expect(data.success).toBe(true);
        expect(data.data.resetCount).toBe(20);
        expect(data.data.message).toBe('All class statuses have been reset to active');
        expect(data.timestamp).toBeDefined();
        done();
      });
    });
  });

  describe('error broadcasting', () => {
    test('should broadcast errors to all clients', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        webSocketService.broadcastError('Test error message', 'test_error');
      });

      clientSocket.on('error', (data) => {
        expect(data.success).toBe(false);
        expect(data.message).toBe('Test error message');
        expect(data.type).toBe('test_error');
        expect(data.timestamp).toBeDefined();
        done();
      });
    });
  });

  describe('connection health monitoring', () => {
    test('should handle ping/pong for connection health', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        // Simulate ping from server
        setTimeout(() => {
          const stats = webSocketService.getDetailedConnectionStats();
          expect(stats.totalClients).toBe(1);
          expect(stats.healthyClients).toBe(1);
          done();
        }, 100);
      });

      clientSocket.on('ping', (data) => {
        expect(data.timestamp).toBeDefined();
        expect(data.connectedClients).toBe(1);
        // Respond with pong
        clientSocket.emit('pong');
      });
    });

    test('should track client connection statistics', (done) => {
      const client1 = Client(`http://localhost:${serverPort}`);
      const client2 = Client(`http://localhost:${serverPort}`);

      let connectedCount = 0;
      const handleConnect = () => {
        connectedCount++;
        if (connectedCount === 2) {
          const stats = webSocketService.getConnectionStats();
          expect(stats.connectedClients).toBe(2);
          
          client1.disconnect();
          client2.disconnect();
          
          // Check stats after disconnect
          setTimeout(() => {
            const finalStats = webSocketService.getConnectionStats();
            expect(finalStats.connectedClients).toBe(0);
            done();
          }, 100);
        }
      };

      client1.on('connect', handleConnect);
      client2.on('connect', handleConnect);
    });
  });

  describe('connection error handling', () => {
    test('should handle client disconnection gracefully', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        expect(webSocketService.getConnectionStats().connectedClients).toBe(1);
        
        clientSocket.disconnect();
        
        setTimeout(() => {
          expect(webSocketService.getConnectionStats().connectedClients).toBe(0);
          done();
        }, 100);
      });
    });

    test('should handle multiple rapid connections and disconnections', (done) => {
      const clients = [];
      const numClients = 5;
      let connectedCount = 0;
      let disconnectedCount = 0;

      for (let i = 0; i < numClients; i++) {
        const client = Client(`http://localhost:${serverPort}`);
        clients.push(client);

        client.on('connect', () => {
          connectedCount++;
          if (connectedCount === numClients) {
            // All connected, now disconnect all
            clients.forEach(c => c.disconnect());
          }
        });

        client.on('disconnect', () => {
          disconnectedCount++;
          if (disconnectedCount === numClients) {
            // All disconnected
            setTimeout(() => {
              expect(webSocketService.getConnectionStats().connectedClients).toBe(0);
              done();
            }, 100);
          }
        });
      }
    });

    test('should handle socket errors without crashing', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        // Simulate socket error
        clientSocket.emit('error', new Error('Test socket error'));
        
        // Should still be able to receive messages
        setTimeout(() => {
          webSocketService.broadcastStatusUpdate({
            id: 'test',
            location: 'Location A',
            timeslot: '9am',
            status: 'active'
          });
        }, 100);
      });

      clientSocket.on('status_update', (data) => {
        expect(data.success).toBe(true);
        done();
      });
    });
  });

  describe('concurrent client handling', () => {
    test('should handle many concurrent clients', (done) => {
      const numClients = 10;
      const clients = [];
      let connectedCount = 0;
      let updateCount = 0;

      for (let i = 0; i < numClients; i++) {
        const client = Client(`http://localhost:${serverPort}`);
        clients.push(client);

        client.on('connect', () => {
          connectedCount++;
          if (connectedCount === numClients) {
            // All clients connected, broadcast update
            webSocketService.broadcastStatusUpdate({
              id: 'Location A_9am',
              location: 'Location A',
              timeslot: '9am',
              status: 'cancelled'
            });
          }
        });

        client.on('status_update', (data) => {
          updateCount++;
          if (updateCount === numClients) {
            // All clients received update
            clients.forEach(c => c.disconnect());
            done();
          }
        });
      }
    });

    test('should maintain performance with many clients', (done) => {
      const numClients = 20;
      const clients = [];
      let connectedCount = 0;

      const startTime = Date.now();

      for (let i = 0; i < numClients; i++) {
        const client = Client(`http://localhost:${serverPort}`);
        clients.push(client);

        client.on('connect', () => {
          connectedCount++;
          if (connectedCount === numClients) {
            const connectionTime = Date.now() - startTime;
            expect(connectionTime).toBeLessThan(5000); // Should connect within 5 seconds
            
            clients.forEach(c => c.disconnect());
            done();
          }
        });
      }
    });
  });
});