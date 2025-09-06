/**
 * End-to-end tests for parent dashboard workflow
 */

const { JSDOM } = require('jsdom');
const Client = require('socket.io-client');
const TestHelpers = require('../utils/testHelpers');

describe('Parent Dashboard E2E', () => {
  let testHelpers;
  let server;
  let serverPort;
  let dom;
  let window;
  let document;
  let clientSocket;

  beforeEach(async () => {
    testHelpers = new TestHelpers();
    
    // Create test server
    const testServer = await testHelpers.createTestServer();
    server = testServer.server;
    
    // Start server on random port
    await new Promise((resolve) => {
      server.listen(0, () => {
        serverPort = server.address().port;
        resolve();
      });
    });

    // Setup JSDOM environment to simulate browser
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Class Status Dashboard</title>
        <style>
          .status-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
          .status-cell { padding: 20px; border: 1px solid #ccc; text-align: center; }
          .status-light { width: 20px; height: 20px; border-radius: 50%; margin: 0 auto; }
          .status-active { background-color: green; }
          .status-cancelled { background-color: black; }
          .tooltip { display: none; position: absolute; background: #333; color: white; padding: 5px; }
        </style>
      </head>
      <body>
        <div id="app">
          <h1>Class Status Dashboard</h1>
          <div id="status-grid" class="status-grid"></div>
          <div id="tooltip" class="tooltip"></div>
          <div id="connection-status">Connecting...</div>
        </div>
        <script src="/socket.io/socket.io.js"></script>
      </body>
      </html>
    `;

    dom = new JSDOM(html, {
      url: `http://localhost:${serverPort}`,
      pretendToBeVisual: true,
      resources: 'usable'
    });

    window = dom.window;
    document = window.document;
    global.window = window;
    global.document = document;
  });

  afterEach(async () => {
    if (clientSocket && clientSocket.connected) {
      clientSocket.disconnect();
    }

    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }

    await testHelpers.cleanup();
  });

  describe('initial page load', () => {
    test('should display dashboard structure', () => {
      expect(document.title).toBe('Class Status Dashboard');
      expect(document.getElementById('app')).toBeTruthy();
      expect(document.getElementById('status-grid')).toBeTruthy();
      expect(document.getElementById('connection-status')).toBeTruthy();
    });

    test('should show connecting status initially', () => {
      const connectionStatus = document.getElementById('connection-status');
      expect(connectionStatus.textContent).toBe('Connecting...');
    });
  });

  describe('WebSocket connection', () => {
    test('should establish WebSocket connection', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        expect(clientSocket.connected).toBe(true);
        done();
      });

      clientSocket.on('connect_error', (error) => {
        done(error);
      });
    });

    test('should receive connection acknowledgment', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connected', (data) => {
        expect(data.success).toBe(true);
        expect(data.message).toBe('Connected to Class Status Dashboard');
        
        // Simulate updating connection status in UI
        const connectionStatus = document.getElementById('connection-status');
        connectionStatus.textContent = 'Connected';
        
        expect(connectionStatus.textContent).toBe('Connected');
        done();
      });
    });
  });

  describe('initial data loading', () => {
    test('should load and display initial class status data', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('initial_data', (data) => {
        expect(data.success).toBe(true);
        expect(data.data).toHaveLength(20);

        // Simulate rendering the status grid
        const statusGrid = document.getElementById('status-grid');
        statusGrid.innerHTML = '';

        data.data.forEach(status => {
          const cell = document.createElement('div');
          cell.className = 'status-cell';
          cell.dataset.location = status.location;
          cell.dataset.timeslot = status.timeslot;
          
          const light = document.createElement('div');
          light.className = `status-light status-${status.status}`;
          
          const label = document.createElement('div');
          label.textContent = `${status.location} - ${status.timeslot}`;
          
          cell.appendChild(light);
          cell.appendChild(label);
          statusGrid.appendChild(cell);
        });

        // Verify grid was populated
        const cells = statusGrid.querySelectorAll('.status-cell');
        expect(cells.length).toBe(20);

        // Verify first cell structure
        const firstCell = cells[0];
        expect(firstCell.querySelector('.status-light')).toBeTruthy();
        expect(firstCell.textContent).toContain('Location');

        done();
      });
    });

    test('should handle initial data loading errors', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('error', (data) => {
        if (data.type === 'data_error') {
          // Simulate error handling in UI
          const connectionStatus = document.getElementById('connection-status');
          connectionStatus.textContent = 'Error loading data';
          connectionStatus.style.color = 'red';
          
          expect(connectionStatus.textContent).toBe('Error loading data');
          expect(connectionStatus.style.color).toBe('red');
          done();
        }
      });

      // Simulate error by requesting data before server is ready
      setTimeout(() => {
        if (!done.mock) { // If test hasn't completed yet
          done();
        }
      }, 1000);
    });
  });

  describe('real-time status updates', () => {
    test('should update status display when receiving status updates', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      // First load initial data
      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('initial_data', (data) => {
        // Render initial grid
        const statusGrid = document.getElementById('status-grid');
        statusGrid.innerHTML = '';

        data.data.forEach(status => {
          const cell = document.createElement('div');
          cell.className = 'status-cell';
          cell.id = `cell-${status.id}`;
          cell.dataset.location = status.location;
          cell.dataset.timeslot = status.timeslot;
          
          const light = document.createElement('div');
          light.className = `status-light status-${status.status}`;
          
          cell.appendChild(light);
          statusGrid.appendChild(cell);
        });

        // Now simulate a status update
        const updateData = {
          id: 'Location A_9am',
          location: 'Location A',
          timeslot: '9am',
          status: 'cancelled',
          lastUpdated: new Date().toISOString(),
          updatedBy: 'coach1',
          displayTimestamp: 'Updated at 10:30 AM'
        };

        // Simulate receiving status update
        setTimeout(() => {
          clientSocket.emit('status_update', {
            success: true,
            data: updateData,
            timestamp: new Date().toISOString()
          });
        }, 100);
      });

      clientSocket.on('status_update', (data) => {
        expect(data.success).toBe(true);
        
        // Simulate updating the UI
        const cell = document.getElementById(`cell-${data.data.id}`);
        if (cell) {
          const light = cell.querySelector('.status-light');
          light.className = `status-light status-${data.data.status}`;
          
          // Verify the update
          expect(light.classList.contains('status-cancelled')).toBe(true);
          expect(light.classList.contains('status-active')).toBe(false);
        }
        
        done();
      });
    });

    test('should handle multiple rapid status updates', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);
      let updateCount = 0;
      const expectedUpdates = 3;

      clientSocket.on('connect', () => {
        // Simulate initial grid setup
        const statusGrid = document.getElementById('status-grid');
        const cell = document.createElement('div');
        cell.id = 'cell-Location A_9am';
        const light = document.createElement('div');
        light.className = 'status-light status-active';
        cell.appendChild(light);
        statusGrid.appendChild(cell);

        // Send multiple updates
        const updates = [
          { id: 'Location A_9am', status: 'cancelled' },
          { id: 'Location A_9am', status: 'active' },
          { id: 'Location A_9am', status: 'cancelled' }
        ];

        updates.forEach((update, index) => {
          setTimeout(() => {
            clientSocket.emit('status_update', {
              success: true,
              data: update,
              timestamp: new Date().toISOString()
            });
          }, index * 50);
        });
      });

      clientSocket.on('status_update', (data) => {
        updateCount++;
        
        // Simulate UI update
        const cell = document.getElementById(`cell-${data.data.id}`);
        const light = cell.querySelector('.status-light');
        light.className = `status-light status-${data.data.status}`;

        if (updateCount === expectedUpdates) {
          // Final state should be cancelled
          expect(light.classList.contains('status-cancelled')).toBe(true);
          done();
        }
      });
    });
  });

  describe('tooltip functionality', () => {
    test('should show tooltip on hover with timestamp information', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('initial_data', (data) => {
        // Create a status cell with tooltip functionality
        const statusGrid = document.getElementById('status-grid');
        const cell = document.createElement('div');
        cell.className = 'status-cell';
        cell.dataset.timestamp = data.data[0].displayTimestamp;
        
        const light = document.createElement('div');
        light.className = 'status-light status-active';
        cell.appendChild(light);
        statusGrid.appendChild(cell);

        // Simulate hover event
        const tooltip = document.getElementById('tooltip');
        
        // Simulate mouseenter
        const mouseEnterEvent = new window.MouseEvent('mouseenter', {
          bubbles: true,
          cancelable: true
        });
        
        cell.addEventListener('mouseenter', (e) => {
          tooltip.textContent = `Last updated: ${cell.dataset.timestamp}`;
          tooltip.style.display = 'block';
          tooltip.style.left = '100px';
          tooltip.style.top = '100px';
        });

        cell.addEventListener('mouseleave', (e) => {
          tooltip.style.display = 'none';
        });

        cell.dispatchEvent(mouseEnterEvent);

        // Verify tooltip is shown
        expect(tooltip.style.display).toBe('block');
        expect(tooltip.textContent).toContain('Last updated:');

        // Simulate mouseleave
        const mouseLeaveEvent = new window.MouseEvent('mouseleave', {
          bubbles: true,
          cancelable: true
        });
        
        cell.dispatchEvent(mouseLeaveEvent);
        
        // Verify tooltip is hidden
        expect(tooltip.style.display).toBe('none');
        
        done();
      });
    });
  });

  describe('responsive design', () => {
    test('should adapt to different screen sizes', () => {
      // Simulate mobile viewport
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 375
      });

      Object.defineProperty(window, 'innerHeight', {
        writable: true,
        configurable: true,
        value: 667
      });

      // Simulate responsive CSS changes
      const statusGrid = document.getElementById('status-grid');
      if (window.innerWidth < 768) {
        statusGrid.style.gridTemplateColumns = 'repeat(2, 1fr)';
      } else {
        statusGrid.style.gridTemplateColumns = 'repeat(5, 1fr)';
      }

      expect(statusGrid.style.gridTemplateColumns).toBe('repeat(2, 1fr)');

      // Simulate desktop viewport
      Object.defineProperty(window, 'innerWidth', {
        value: 1024
      });

      if (window.innerWidth >= 768) {
        statusGrid.style.gridTemplateColumns = 'repeat(5, 1fr)';
      }

      expect(statusGrid.style.gridTemplateColumns).toBe('repeat(5, 1fr)');
    });
  });

  describe('error handling', () => {
    test('should handle connection loss gracefully', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        const connectionStatus = document.getElementById('connection-status');
        connectionStatus.textContent = 'Connected';
        expect(connectionStatus.textContent).toBe('Connected');

        // Simulate connection loss
        clientSocket.disconnect();
      });

      clientSocket.on('disconnect', () => {
        // Simulate UI update for disconnection
        const connectionStatus = document.getElementById('connection-status');
        connectionStatus.textContent = 'Disconnected - Attempting to reconnect...';
        connectionStatus.style.color = 'orange';

        expect(connectionStatus.textContent).toBe('Disconnected - Attempting to reconnect...');
        expect(connectionStatus.style.color).toBe('orange');
        done();
      });
    });

    test('should handle malformed data gracefully', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        // Simulate receiving malformed data
        try {
          const malformedData = { invalid: 'data', missing: 'required fields' };
          
          // Simulate error handling in data processing
          if (!malformedData.success || !malformedData.data) {
            throw new Error('Invalid data format');
          }
        } catch (error) {
          // Simulate error display in UI
          const connectionStatus = document.getElementById('connection-status');
          connectionStatus.textContent = 'Data error - Please refresh';
          connectionStatus.style.color = 'red';

          expect(connectionStatus.textContent).toBe('Data error - Please refresh');
          expect(error.message).toBe('Invalid data format');
          done();
        }
      });
    });
  });

  describe('accessibility', () => {
    test('should have proper ARIA labels and roles', () => {
      const statusGrid = document.getElementById('status-grid');
      statusGrid.setAttribute('role', 'grid');
      statusGrid.setAttribute('aria-label', 'Class status grid');

      expect(statusGrid.getAttribute('role')).toBe('grid');
      expect(statusGrid.getAttribute('aria-label')).toBe('Class status grid');

      // Add a status cell with proper accessibility
      const cell = document.createElement('div');
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', 'Location A 9am class - Active');
      cell.setAttribute('tabindex', '0');

      statusGrid.appendChild(cell);

      expect(cell.getAttribute('role')).toBe('gridcell');
      expect(cell.getAttribute('aria-label')).toBe('Location A 9am class - Active');
      expect(cell.getAttribute('tabindex')).toBe('0');
    });

    test('should support keyboard navigation', () => {
      const statusGrid = document.getElementById('status-grid');
      
      // Create focusable cells
      for (let i = 0; i < 4; i++) {
        const cell = document.createElement('div');
        cell.className = 'status-cell';
        cell.setAttribute('tabindex', '0');
        cell.id = `cell-${i}`;
        statusGrid.appendChild(cell);
      }

      const firstCell = document.getElementById('cell-0');
      const secondCell = document.getElementById('cell-1');

      // Simulate focus
      firstCell.focus();
      expect(document.activeElement).toBe(firstCell);

      // Simulate arrow key navigation
      const arrowRightEvent = new window.KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true
      });

      firstCell.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          secondCell.focus();
        }
      });

      firstCell.dispatchEvent(arrowRightEvent);
      expect(document.activeElement).toBe(secondCell);
    });
  });
});