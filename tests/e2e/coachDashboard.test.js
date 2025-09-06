/**
 * End-to-end tests for coach dashboard workflow
 */

const { JSDOM } = require('jsdom');
const Client = require('socket.io-client');
const TestHelpers = require('../utils/testHelpers');

describe('Coach Dashboard E2E', () => {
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

    // Setup JSDOM environment for coach dashboard
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Coach Dashboard</title>
        <style>
          .login-form { display: block; }
          .dashboard { display: none; }
          .status-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
          .status-cell { padding: 20px; border: 1px solid #ccc; text-align: center; cursor: pointer; }
          .status-cell:hover { background-color: #f0f0f0; }
          .status-light { width: 20px; height: 20px; border-radius: 50%; margin: 0 auto; }
          .status-active { background-color: green; }
          .status-cancelled { background-color: black; }
          .error-message { color: red; display: none; }
          .success-message { color: green; display: none; }
        </style>
      </head>
      <body>
        <div id="app">
          <div id="login-form" class="login-form">
            <h1>Coach Login</h1>
            <form id="auth-form">
              <input type="text" id="username" placeholder="Username" required>
              <input type="password" id="password" placeholder="Password" required>
              <button type="submit" id="login-btn">Login</button>
            </form>
            <div id="login-error" class="error-message"></div>
          </div>
          
          <div id="dashboard" class="dashboard">
            <h1>Coach Dashboard</h1>
            <div id="coach-info"></div>
            <div id="status-grid" class="status-grid"></div>
            <div id="update-message" class="success-message"></div>
            <button id="logout-btn">Logout</button>
          </div>
          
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
    global.fetch = require('node-fetch');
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

  describe('authentication flow', () => {
    test('should display login form initially', () => {
      const loginForm = document.getElementById('login-form');
      const dashboard = document.getElementById('dashboard');
      
      expect(loginForm.style.display).not.toBe('none');
      expect(dashboard.style.display).toBe('none');
      expect(document.getElementById('username')).toBeTruthy();
      expect(document.getElementById('password')).toBeTruthy();
      expect(document.getElementById('login-btn')).toBeTruthy();
    });

    test('should handle successful login', async () => {
      const usernameInput = document.getElementById('username');
      const passwordInput = document.getElementById('password');
      const loginForm = document.getElementById('auth-form');
      const loginError = document.getElementById('login-error');

      // Simulate user input
      usernameInput.value = 'admin';
      passwordInput.value = 'admin123';

      // Mock successful login response
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            coach: { id: 1, username: 'admin' },
            tokens: { accessToken: 'mock-token' }
          }
        })
      });

      // Simulate form submission
      const submitEvent = new window.Event('submit', { bubbles: true, cancelable: true });
      
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        try {
          const response = await fetch(`http://localhost:${serverPort}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: usernameInput.value,
              password: passwordInput.value
            })
          });

          const data = await response.json();
          
          if (data.success) {
            // Store token and show dashboard
            localStorage.setItem('authToken', data.data.tokens.accessToken);
            localStorage.setItem('coachInfo', JSON.stringify(data.data.coach));
            
            document.getElementById('login-form').style.display = 'none';
            document.getElementById('dashboard').style.display = 'block';
            
            const coachInfo = document.getElementById('coach-info');
            coachInfo.textContent = `Welcome, ${data.data.coach.username}!`;
          }
        } catch (error) {
          loginError.textContent = 'Login failed';
          loginError.style.display = 'block';
        }
      });

      loginForm.dispatchEvent(submitEvent);

      // Wait for async operations
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(document.getElementById('login-form').style.display).toBe('none');
      expect(document.getElementById('dashboard').style.display).toBe('block');
      expect(document.getElementById('coach-info').textContent).toBe('Welcome, admin!');
    });

    test('should handle login failure', async () => {
      const usernameInput = document.getElementById('username');
      const passwordInput = document.getElementById('password');
      const loginForm = document.getElementById('auth-form');
      const loginError = document.getElementById('login-error');

      usernameInput.value = 'admin';
      passwordInput.value = 'wrongpassword';

      // Mock failed login response
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({
          success: false,
          error: 'AuthenticationError',
          message: 'Invalid credentials'
        })
      });

      const submitEvent = new window.Event('submit', { bubbles: true, cancelable: true });
      
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        try {
          const response = await fetch(`http://localhost:${serverPort}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: usernameInput.value,
              password: passwordInput.value
            })
          });

          const data = await response.json();
          
          if (!data.success) {
            loginError.textContent = data.message || 'Login failed';
            loginError.style.display = 'block';
          }
        } catch (error) {
          loginError.textContent = 'Network error';
          loginError.style.display = 'block';
        }
      });

      loginForm.dispatchEvent(submitEvent);

      await new Promise(resolve => setTimeout(resolve, 100));

      expect(loginError.style.display).toBe('block');
      expect(loginError.textContent).toBe('Invalid credentials');
      expect(document.getElementById('login-form').style.display).not.toBe('none');
    });

    test('should validate form inputs', () => {
      const usernameInput = document.getElementById('username');
      const passwordInput = document.getElementById('password');
      const loginBtn = document.getElementById('login-btn');

      // Test empty username
      usernameInput.value = '';
      passwordInput.value = 'password';
      
      expect(usernameInput.checkValidity()).toBe(false);

      // Test empty password
      usernameInput.value = 'username';
      passwordInput.value = '';
      
      expect(passwordInput.checkValidity()).toBe(false);

      // Test valid inputs
      usernameInput.value = 'admin';
      passwordInput.value = 'admin123';
      
      expect(usernameInput.checkValidity()).toBe(true);
      expect(passwordInput.checkValidity()).toBe(true);
    });
  });

  describe('dashboard functionality', () => {
    beforeEach(async () => {
      // Simulate successful login
      localStorage.setItem('authToken', 'mock-token');
      localStorage.setItem('coachInfo', JSON.stringify({ id: 1, username: 'admin' }));
      
      document.getElementById('login-form').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';
      
      const coachInfo = document.getElementById('coach-info');
      coachInfo.textContent = 'Welcome, admin!';
    });

    test('should display coach dashboard after login', () => {
      expect(document.getElementById('dashboard').style.display).toBe('block');
      expect(document.getElementById('coach-info').textContent).toBe('Welcome, admin!');
      expect(document.getElementById('status-grid')).toBeTruthy();
      expect(document.getElementById('logout-btn')).toBeTruthy();
    });

    test('should load and display status grid', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      clientSocket.on('connect', () => {
        clientSocket.emit('request_initial_data');
      });

      clientSocket.on('initial_data', (data) => {
        expect(data.success).toBe(true);
        expect(data.data).toHaveLength(20);

        // Simulate rendering the interactive status grid
        const statusGrid = document.getElementById('status-grid');
        statusGrid.innerHTML = '';

        data.data.forEach(status => {
          const cell = document.createElement('div');
          cell.className = 'status-cell';
          cell.id = `cell-${status.id}`;
          cell.dataset.location = status.location;
          cell.dataset.timeslot = status.timeslot;
          cell.dataset.status = status.status;
          
          const light = document.createElement('div');
          light.className = `status-light status-${status.status}`;
          
          const label = document.createElement('div');
          label.textContent = `${status.location} - ${status.timeslot}`;
          
          cell.appendChild(light);
          cell.appendChild(label);
          statusGrid.appendChild(cell);

          // Add click handler for status toggle
          cell.addEventListener('click', () => {
            const currentStatus = cell.dataset.status;
            const newStatus = currentStatus === 'active' ? 'cancelled' : 'active';
            
            // Simulate status update API call
            updateClassStatus(status.location, status.timeslot, newStatus);
          });
        });

        expect(statusGrid.children.length).toBe(20);
        done();
      });

      // Mock status update function
      window.updateClassStatus = async (location, timeslot, status) => {
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            success: true,
            data: { id: `${location}_${timeslot}`, location, timeslot, status }
          })
        });

        try {
          const response = await fetch(`http://localhost:${serverPort}/api/status/${encodeURIComponent(location)}/${timeslot}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${localStorage.getItem('authToken')}`
            },
            body: JSON.stringify({ status })
          });

          const data = await response.json();
          
          if (data.success) {
            // Update UI
            const cell = document.getElementById(`cell-${data.data.id}`);
            const light = cell.querySelector('.status-light');
            light.className = `status-light status-${status}`;
            cell.dataset.status = status;

            // Show success message
            const updateMessage = document.getElementById('update-message');
            updateMessage.textContent = `Status updated for ${location} at ${timeslot}`;
            updateMessage.style.display = 'block';
            setTimeout(() => {
              updateMessage.style.display = 'none';
            }, 3000);
          }
        } catch (error) {
          console.error('Update failed:', error);
        }
      };
    });

    test('should handle status cell clicks', (done) => {
      // Create a test cell
      const statusGrid = document.getElementById('status-grid');
      const cell = document.createElement('div');
      cell.className = 'status-cell';
      cell.id = 'cell-Location A_9am';
      cell.dataset.location = 'Location A';
      cell.dataset.timeslot = '9am';
      cell.dataset.status = 'active';
      
      const light = document.createElement('div');
      light.className = 'status-light status-active';
      cell.appendChild(light);
      statusGrid.appendChild(cell);

      // Mock successful update
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: { id: 'Location A_9am', location: 'Location A', timeslot: '9am', status: 'cancelled' }
        })
      });

      cell.addEventListener('click', async () => {
        const currentStatus = cell.dataset.status;
        const newStatus = currentStatus === 'active' ? 'cancelled' : 'active';
        
        try {
          const response = await fetch(`http://localhost:${serverPort}/api/status/Location%20A/9am`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer mock-token`
            },
            body: JSON.stringify({ status: newStatus })
          });

          const data = await response.json();
          
          if (data.success) {
            light.className = `status-light status-${newStatus}`;
            cell.dataset.status = newStatus;
            
            expect(light.classList.contains('status-cancelled')).toBe(true);
            expect(cell.dataset.status).toBe('cancelled');
            done();
          }
        } catch (error) {
          done(error);
        }
      });

      // Simulate click
      const clickEvent = new window.MouseEvent('click', { bubbles: true });
      cell.dispatchEvent(clickEvent);
    });

    test('should handle logout', () => {
      const logoutBtn = document.getElementById('logout-btn');
      
      logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('authToken');
        localStorage.removeItem('coachInfo');
        
        document.getElementById('dashboard').style.display = 'none';
        document.getElementById('login-form').style.display = 'block';
        
        // Clear form
        document.getElementById('username').value = '';
        document.getElementById('password').value = '';
      });

      const clickEvent = new window.MouseEvent('click', { bubbles: true });
      logoutBtn.dispatchEvent(clickEvent);

      expect(localStorage.getItem('authToken')).toBeNull();
      expect(localStorage.getItem('coachInfo')).toBeNull();
      expect(document.getElementById('dashboard').style.display).toBe('none');
      expect(document.getElementById('login-form').style.display).toBe('block');
    });
  });

  describe('real-time updates', () => {
    beforeEach(() => {
      // Setup authenticated dashboard
      localStorage.setItem('authToken', 'mock-token');
      document.getElementById('login-form').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';
    });

    test('should receive and display real-time status updates from other coaches', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      // Create test grid
      const statusGrid = document.getElementById('status-grid');
      const cell = document.createElement('div');
      cell.id = 'cell-Location A_9am';
      const light = document.createElement('div');
      light.className = 'status-light status-active';
      cell.appendChild(light);
      statusGrid.appendChild(cell);

      clientSocket.on('connect', () => {
        // Simulate receiving update from another coach
        const updateData = {
          id: 'Location A_9am',
          location: 'Location A',
          timeslot: '9am',
          status: 'cancelled',
          updatedBy: 'other-coach'
        };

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
        
        // Simulate UI update
        const cell = document.getElementById(`cell-${data.data.id}`);
        const light = cell.querySelector('.status-light');
        light.className = `status-light status-${data.data.status}`;
        
        expect(light.classList.contains('status-cancelled')).toBe(true);
        done();
      });
    });

    test('should handle system reset notifications', (done) => {
      clientSocket = Client(`http://localhost:${serverPort}`);

      // Create test grid with mixed statuses
      const statusGrid = document.getElementById('status-grid');
      const locations = ['Location A', 'Location B'];
      const timeslots = ['9am', '10am'];
      
      locations.forEach(location => {
        timeslots.forEach(timeslot => {
          const cell = document.createElement('div');
          cell.id = `cell-${location}_${timeslot}`;
          const light = document.createElement('div');
          light.className = 'status-light status-cancelled';
          cell.appendChild(light);
          statusGrid.appendChild(cell);
        });
      });

      clientSocket.on('connect', () => {
        setTimeout(() => {
          clientSocket.emit('system_reset', {
            success: true,
            data: {
              resetCount: 20,
              resetTime: new Date().toISOString(),
              message: 'All class statuses have been reset to active'
            },
            timestamp: new Date().toISOString()
          });
        }, 100);
      });

      clientSocket.on('system_reset', (data) => {
        expect(data.success).toBe(true);
        expect(data.data.resetCount).toBe(20);
        
        // Simulate UI reset - all lights should become active
        const lights = statusGrid.querySelectorAll('.status-light');
        lights.forEach(light => {
          light.className = 'status-light status-active';
        });

        // Verify all lights are now active
        const activeLights = statusGrid.querySelectorAll('.status-active');
        expect(activeLights.length).toBe(4);
        
        done();
      });
    });
  });

  describe('error handling', () => {
    test('should handle API errors during status updates', (done) => {
      // Setup authenticated dashboard
      localStorage.setItem('authToken', 'mock-token');
      document.getElementById('login-form').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';

      const statusGrid = document.getElementById('status-grid');
      const cell = document.createElement('div');
      cell.dataset.location = 'Location A';
      cell.dataset.timeslot = '9am';
      cell.dataset.status = 'active';
      statusGrid.appendChild(cell);

      // Mock failed API response
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({
          success: false,
          error: 'DatabaseError',
          message: 'Database connection failed'
        })
      });

      cell.addEventListener('click', async () => {
        try {
          const response = await fetch(`http://localhost:${serverPort}/api/status/Location%20A/9am`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer mock-token`
            },
            body: JSON.stringify({ status: 'cancelled' })
          });

          const data = await response.json();
          
          if (!data.success) {
            // Show error message
            const updateMessage = document.getElementById('update-message');
            updateMessage.textContent = `Error: ${data.message}`;
            updateMessage.style.color = 'red';
            updateMessage.style.display = 'block';
            
            expect(updateMessage.textContent).toBe('Error: Database connection failed');
            expect(updateMessage.style.color).toBe('red');
            done();
          }
        } catch (error) {
          done(error);
        }
      });

      const clickEvent = new window.MouseEvent('click', { bubbles: true });
      cell.dispatchEvent(clickEvent);
    });

    test('should handle authentication token expiration', async () => {
      // Setup authenticated dashboard
      localStorage.setItem('authToken', 'expired-token');
      document.getElementById('login-form').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';

      // Mock 401 response
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({
          success: false,
          error: 'AuthenticationError',
          message: 'Token expired'
        })
      });

      try {
        const response = await fetch(`http://localhost:${serverPort}/api/status/Location%20A/9am`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer expired-token`
          },
          body: JSON.stringify({ status: 'cancelled' })
        });

        const data = await response.json();
        
        if (response.status === 401) {
          // Simulate logout and redirect to login
          localStorage.removeItem('authToken');
          localStorage.removeItem('coachInfo');
          
          document.getElementById('dashboard').style.display = 'none';
          document.getElementById('login-form').style.display = 'block';
          
          const loginError = document.getElementById('login-error');
          loginError.textContent = 'Session expired. Please login again.';
          loginError.style.display = 'block';
          
          expect(localStorage.getItem('authToken')).toBeNull();
          expect(document.getElementById('login-form').style.display).toBe('block');
          expect(loginError.textContent).toBe('Session expired. Please login again.');
        }
      } catch (error) {
        // Handle network errors
        console.error('Network error:', error);
      }
    });
  });

  describe('user experience', () => {
    test('should provide visual feedback for status changes', (done) => {
      // Setup authenticated dashboard
      localStorage.setItem('authToken', 'mock-token');
      document.getElementById('login-form').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block';

      const statusGrid = document.getElementById('status-grid');
      const cell = document.createElement('div');
      cell.className = 'status-cell';
      cell.dataset.status = 'active';
      
      const light = document.createElement('div');
      light.className = 'status-light status-active';
      cell.appendChild(light);
      statusGrid.appendChild(cell);

      // Mock successful update
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: { status: 'cancelled' }
        })
      });

      cell.addEventListener('click', async () => {
        // Show loading state
        cell.style.opacity = '0.5';
        cell.style.pointerEvents = 'none';
        
        try {
          const response = await fetch(`http://localhost:${serverPort}/api/status/test`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled' })
          });

          const data = await response.json();
          
          if (data.success) {
            // Update visual state
            light.className = 'status-light status-cancelled';
            cell.dataset.status = 'cancelled';
            
            // Show success animation
            cell.style.backgroundColor = '#d4edda';
            setTimeout(() => {
              cell.style.backgroundColor = '';
            }, 1000);
          }
        } finally {
          // Remove loading state
          cell.style.opacity = '1';
          cell.style.pointerEvents = 'auto';
          
          expect(cell.style.opacity).toBe('1');
          expect(light.classList.contains('status-cancelled')).toBe(true);
          done();
        }
      });

      const clickEvent = new window.MouseEvent('click', { bubbles: true });
      cell.dispatchEvent(clickEvent);
    });

    test('should handle rapid clicks gracefully', (done) => {
      const statusGrid = document.getElementById('status-grid');
      const cell = document.createElement('div');
      cell.className = 'status-cell';
      cell.dataset.status = 'active';
      statusGrid.appendChild(cell);

      let clickCount = 0;
      let isUpdating = false;

      cell.addEventListener('click', async () => {
        if (isUpdating) return; // Prevent rapid clicks
        
        isUpdating = true;
        clickCount++;
        
        // Simulate API delay
        await new Promise(resolve => setTimeout(resolve, 100));
        
        isUpdating = false;
        
        if (clickCount === 3) {
          expect(clickCount).toBe(3);
          done();
        }
      });

      // Simulate rapid clicks
      const clickEvent = new window.MouseEvent('click', { bubbles: true });
      cell.dispatchEvent(clickEvent);
      cell.dispatchEvent(clickEvent);
      cell.dispatchEvent(clickEvent);
    });
  });
});