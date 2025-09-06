/**
 * Coach Dashboard JavaScript
 * Handles authentication, interactive status grid, and real-time updates
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5
 */

// Application state
let statusGrid = null;
let socket = null;
let lastUpdateTime = null;
let connectionStatus = 'connecting';
let authToken = null;
let currentCoach = null;

/**
 * Initialize the coach dashboard
 */
function initializeCoachDashboard() {
    console.log('Coach Dashboard initializing...');
    
    // Check if already authenticated
    const storedToken = localStorage.getItem('authToken');
    if (storedToken) {
        authToken = storedToken;
        verifyAuthentication();
    } else {
        showAuthSection();
    }
    
    // Initialize login form
    initializeLoginForm();
    
    // Initialize logout functionality
    initializeLogout();
    
    console.log('Coach Dashboard initialized');
}

/**
 * Initialize login form with validation and submission
 */
function initializeLoginForm() {
    const loginForm = document.getElementById('login-form');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const loginButton = document.getElementById('login-button');
    
    if (!loginForm) return;
    
    // Real-time validation
    usernameInput.addEventListener('input', () => validateField('username'));
    passwordInput.addEventListener('input', () => validateField('password'));
    
    // Form submission
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        // Validate all fields
        const isUsernameValid = validateField('username');
        const isPasswordValid = validateField('password');
        
        if (!isUsernameValid || !isPasswordValid) {
            return;
        }
        
        // Perform login
        await performLogin();
    });
    
    // Enter key handling
    [usernameInput, passwordInput].forEach(input => {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                loginForm.dispatchEvent(new Event('submit'));
            }
        });
    });
}

/**
 * Validate individual form fields
 */
function validateField(fieldName) {
    const input = document.getElementById(fieldName);
    const errorElement = document.getElementById(`${fieldName}-error`);
    
    if (!input || !errorElement) return false;
    
    const value = input.value.trim();
    let isValid = true;
    let errorMessage = '';
    
    switch (fieldName) {
        case 'username':
            if (!value) {
                errorMessage = 'Username is required';
                isValid = false;
            } else if (value.length < 3) {
                errorMessage = 'Username must be at least 3 characters';
                isValid = false;
            }
            break;
            
        case 'password':
            if (!value) {
                errorMessage = 'Password is required';
                isValid = false;
            } else if (value.length < 6) {
                errorMessage = 'Password must be at least 6 characters';
                isValid = false;
            }
            break;
    }
    
    // Update UI
    errorElement.textContent = errorMessage;
    input.classList.toggle('invalid', !isValid);
    
    return isValid;
}

/**
 * Perform login authentication
 */
async function performLogin() {
    const loginButton = document.getElementById('login-button');
    const buttonText = loginButton.querySelector('.button-text');
    const buttonSpinner = loginButton.querySelector('.button-spinner');
    const loginError = document.getElementById('login-error');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    
    // Show loading state
    loginButton.disabled = true;
    buttonText.style.display = 'none';
    buttonSpinner.style.display = 'inline-block';
    loginError.textContent = '';
    
    try {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                username: usernameInput.value.trim(),
                password: passwordInput.value
            })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            // Store authentication data
            authToken = data.data.tokens.accessToken;
            currentCoach = data.data.coach;
            localStorage.setItem('authToken', authToken);
            localStorage.setItem('coachData', JSON.stringify(currentCoach));
            
            // Show success feedback
            showUpdateFeedback('Login successful!', 'success');
            
            // Switch to dashboard
            showDashboardSection();
            
        } else {
            // Show error message
            const errorMessage = data.message || 'Login failed. Please try again.';
            loginError.textContent = errorMessage;
            showUpdateFeedback(errorMessage, 'error');
        }
        
    } catch (error) {
        console.error('Login error:', error);
        const errorMessage = 'Network error. Please check your connection and try again.';
        loginError.textContent = errorMessage;
        showUpdateFeedback(errorMessage, 'error');
    } finally {
        // Reset loading state
        loginButton.disabled = false;
        buttonText.style.display = 'inline';
        buttonSpinner.style.display = 'none';
    }
}

/**
 * Verify existing authentication token
 */
async function verifyAuthentication() {
    try {
        const response = await fetch('/api/auth/verify', {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });
        
        if (response.ok) {
            const data = await response.json();
            if (data.success) {
                currentCoach = data.data.coach;
                localStorage.setItem('coachData', JSON.stringify(currentCoach));
                showDashboardSection();
                return;
            }
        }
        
        // Token is invalid, clear storage and show auth
        clearAuthData();
        showAuthSection();
        
    } catch (error) {
        console.error('Auth verification error:', error);
        clearAuthData();
        showAuthSection();
    }
}

/**
 * Initialize logout functionality
 */
function initializeLogout() {
    const logoutButton = document.getElementById('logout-button');
    
    if (logoutButton) {
        logoutButton.addEventListener('click', async () => {
            await performLogout();
        });
    }
}

/**
 * Perform logout
 */
async function performLogout() {
    try {
        // Call logout endpoint (optional with JWT)
        if (authToken) {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${authToken}`
                }
            });
        }
    } catch (error) {
        console.warn('Logout API call failed:', error);
    } finally {
        // Clear local data and show auth section
        clearAuthData();
        showAuthSection();
        showUpdateFeedback('Logged out successfully', 'success');
    }
}

/**
 * Clear authentication data
 */
function clearAuthData() {
    authToken = null;
    currentCoach = null;
    localStorage.removeItem('authToken');
    localStorage.removeItem('coachData');
    
    // Disconnect WebSocket
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}

/**
 * Show authentication section
 */
function showAuthSection() {
    const authSection = document.getElementById('auth-section');
    const dashboardSection = document.getElementById('dashboard-section');
    
    if (authSection) authSection.style.display = 'block';
    if (dashboardSection) dashboardSection.style.display = 'none';
    
    // Clear form
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.reset();
        document.querySelectorAll('.error-message').forEach(el => el.textContent = '');
        document.querySelectorAll('input').forEach(input => input.classList.remove('invalid'));
    }
}

/**
 * Show dashboard section and initialize interactive features
 */
function showDashboardSection() {
    const authSection = document.getElementById('auth-section');
    const dashboardSection = document.getElementById('dashboard-section');
    
    if (authSection) authSection.style.display = 'none';
    if (dashboardSection) dashboardSection.style.display = 'block';
    
    // Update coach info
    const coachUsernameElement = document.getElementById('coach-username');
    if (coachUsernameElement && currentCoach) {
        coachUsernameElement.textContent = currentCoach.username;
    }
    
    // Initialize dashboard features
    initializeDashboard();
}

/**
 * Initialize dashboard features
 */
function initializeDashboard() {
    // Initialize connection status display
    updateConnectionStatus('connecting');
    
    // Create interactive status grid
    const gridContainer = document.getElementById('status-grid-container');
    if (gridContainer) {
        statusGrid = new StatusGrid(gridContainer, {
            isInteractive: true,
            onStatusChange: handleStatusChange
        });
    }
    
    // Load initial status data
    loadStatusData();
    
    // Initialize WebSocket connection
    initializeWebSocket();
    
    // Update last updated time periodically
    setInterval(updateLastUpdatedDisplay, 30000); // Update every 30 seconds
}

/**
 * Handle status changes from the interactive grid
 */
async function handleStatusChange(location, timeSlot, newStatus) {
    console.log(`Status change requested: ${location} ${timeSlot} -> ${newStatus}`);
    
    // Show updating state
    const cellKey = `${location}_${timeSlot}`;
    const statusCell = statusGrid.statusCells[cellKey];
    if (statusCell) {
        statusCell.element.classList.add('updating');
    }
    
    try {
        // Send update to server
        const response = await fetch(`/api/status/${encodeURIComponent(location)}/${timeSlot}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ status: newStatus })
        });
        
        if (response.ok) {
            const data = await response.json();
            if (data.success) {
                // Update will come through WebSocket, but update locally as fallback
                statusGrid.updateStatus(
                    location,
                    timeSlot,
                    data.data.status,
                    data.data.lastUpdated,
                    data.data.updatedBy
                );
                
                // Show success feedback
                showUpdateFeedback(`${location} ${timeSlot} updated to ${newStatus}`, 'success');
                
                // Update last updated time
                updateLastUpdatedTime(data.data.lastUpdated);
            } else {
                throw new Error(data.message || 'Update failed');
            }
        } else {
            const errorData = await response.json();
            throw new Error(errorData.message || 'Update failed');
        }
        
    } catch (error) {
        console.error('Status update error:', error);
        
        // Show error feedback
        showUpdateFeedback(`Failed to update ${location} ${timeSlot}: ${error.message}`, 'error');
        
        // Revert the change in the UI
        await loadStatusData();
        
    } finally {
        // Remove updating state
        if (statusCell) {
            statusCell.element.classList.remove('updating');
        }
    }
}

/**
 * Load status data from server
 */
async function loadStatusData() {
    try {
        const response = await fetch('/api/status');
        if (response.ok) {
            const data = await response.json();
            if (data.success && statusGrid) {
                statusGrid.updateAllStatuses(data.data);
                
                // Find the most recent update time
                const mostRecentUpdate = data.data.reduce((latest, status) => {
                    const statusTime = new Date(status.lastUpdated);
                    return statusTime > latest ? statusTime : latest;
                }, new Date(0));
                
                updateLastUpdatedTime(mostRecentUpdate.toISOString());
            }
        } else {
            console.warn('Failed to load status data');
        }
    } catch (error) {
        console.error('Error loading status data:', error);
    }
}

/**
 * Initialize WebSocket connection for real-time updates
 */
function initializeWebSocket() {
    if (typeof io === 'undefined') {
        console.warn('Socket.IO not available');
        updateConnectionStatus('disconnected');
        return;
    }
    
    socket = io();
    
    socket.on('connect', () => {
        console.log('WebSocket connected');
        updateConnectionStatus('connected');
    });
    
    socket.on('disconnect', () => {
        console.log('WebSocket disconnected');
        updateConnectionStatus('disconnected');
    });
    
    socket.on('status_update', (data) => {
        console.log('Received status update:', data);
        if (statusGrid) {
            statusGrid.updateStatus(
                data.location,
                data.timeslot,
                data.status,
                data.lastUpdated,
                data.updatedBy
            );
            
            // Update last updated time
            updateLastUpdatedTime(data.lastUpdated);
            
            // Show notification if update was from another coach
            if (data.updatedBy !== currentCoach?.username) {
                showUpdateFeedback(`${data.location} ${data.timeslot} updated by ${data.updatedBy}`, 'success');
            }
        }
    });
    
    socket.on('connect_error', (error) => {
        console.warn('WebSocket connection error:', error);
        updateConnectionStatus('disconnected');
    });
    
    socket.on('reconnect', () => {
        console.log('WebSocket reconnected');
        updateConnectionStatus('connected');
        // Reload data after reconnection
        loadStatusData();
    });
    
    socket.on('reconnect_attempt', () => {
        console.log('WebSocket attempting to reconnect');
        updateConnectionStatus('connecting');
    });
}

/**
 * Update connection status display
 */
function updateConnectionStatus(status) {
    connectionStatus = status;
    
    const indicator = document.getElementById('connection-indicator');
    const text = document.getElementById('connection-text');
    
    if (indicator && text) {
        // Remove existing status classes
        indicator.classList.remove('connected', 'connecting', 'disconnected');
        
        // Add current status class and update text
        switch (status) {
            case 'connected':
                indicator.classList.add('connected');
                text.textContent = 'Connected - Live updates active';
                break;
            case 'connecting':
                indicator.classList.add('connecting');
                text.textContent = 'Connecting...';
                break;
            case 'disconnected':
                indicator.classList.add('disconnected');
                text.textContent = 'Disconnected - Updates may be delayed';
                break;
        }
    }
}

/**
 * Update last updated time
 */
function updateLastUpdatedTime(timestamp) {
    if (timestamp) {
        lastUpdateTime = timestamp;
    }
    updateLastUpdatedDisplay();
}

/**
 * Update last updated display
 */
function updateLastUpdatedDisplay() {
    const lastUpdatedElement = document.getElementById('last-updated-time');
    
    if (lastUpdatedElement) {
        if (lastUpdateTime) {
            lastUpdatedElement.textContent = DateUtils.formatTimestamp(lastUpdateTime);
        } else {
            lastUpdatedElement.textContent = 'Loading...';
        }
    }
}

/**
 * Show update feedback notification
 */
function showUpdateFeedback(message, type = 'success') {
    const feedbackElement = document.getElementById('update-feedback');
    const messageElement = feedbackElement?.querySelector('.feedback-message');
    
    if (!feedbackElement || !messageElement) return;
    
    // Clear existing classes and set new type
    feedbackElement.className = `update-feedback ${type}`;
    messageElement.textContent = message;
    
    // Show feedback
    feedbackElement.style.display = 'block';
    
    // Hide after 4 seconds
    setTimeout(() => {
        feedbackElement.style.display = 'none';
    }, 4000);
}

/**
 * Initialize when DOM is ready
 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCoachDashboard);
} else {
    initializeCoachDashboard();
}

// Export for testing
if (typeof window !== 'undefined') {
    window.CoachDashboard = {
        initializeCoachDashboard,
        performLogin,
        performLogout,
        handleStatusChange,
        loadStatusData,
        getStatusGrid: () => statusGrid,
        getCurrentCoach: () => currentCoach
    };
}