/**
 * Main Application JavaScript
 * Initializes the Class Status Dashboard
 */

// Application state
let statusGrid = null;
let socket = null;
let lastUpdateTime = null;
let connectionStatus = 'connecting';

/**
 * Initialize the application
 */
function initializeApp() {
    console.log('Class Status Dashboard initializing...');
    
    // Check if we're on the parent or coach dashboard
    const isCoachDashboard = window.location.pathname.includes('coach');
    
    // Find the grid container
    const gridContainer = document.getElementById('status-grid-container') || 
                         document.querySelector('.status-grid-container') ||
                         document.body;
    
    // Create status grid
    statusGrid = new StatusGrid(gridContainer, {
        isInteractive: isCoachDashboard,
        onStatusChange: handleStatusChange
    });
    
    // Initialize connection status display
    updateConnectionStatus('connecting');
    
    // Load initial status data
    loadStatusData();
    
    // Initialize WebSocket connection (when available)
    if (typeof io !== 'undefined') {
        initializeWebSocket();
    } else {
        // If Socket.IO is not available, show disconnected status
        updateConnectionStatus('disconnected');
    }
    
    // Update last updated time periodically
    setInterval(updateLastUpdatedDisplay, 30000); // Update every 30 seconds
    
    console.log('Class Status Dashboard loaded successfully');
}

/**
 * Handle status changes from the grid
 */
function handleStatusChange(location, timeSlot, newStatus) {
    console.log(`Status change requested: ${location} ${timeSlot} -> ${newStatus}`);
    
    // Send update to server (when API is available)
    updateStatusOnServer(location, timeSlot, newStatus);
}

/**
 * Load status data from server with error handling and retry logic
 */
async function loadStatusData() {
    try {
        const response = await fetch('/api/status');
        if (response.ok) {
            const statusData = await response.json();
            
            if (statusData.success) {
                statusGrid.updateAllStatuses(statusData.data || statusData);
                
                // Find the most recent update time
                const data = statusData.data || statusData;
                const mostRecentUpdate = data.reduce((latest, status) => {
                    const statusTime = new Date(status.lastUpdated || status.last_updated);
                    return statusTime > latest ? statusTime : latest;
                }, new Date(0));
                
                updateLastUpdatedTime(mostRecentUpdate.toISOString());
                
                // Clear any previous error notifications
                if (statusData.fallback) {
                    showNotification('Using cached data - real-time updates may be limited', 'warning', 5000);
                }
            } else {
                throw new Error(statusData.message || 'Invalid response format');
            }
        } else {
            const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
            error.status = response.status;
            throw error;
        }
    } catch (error) {
        console.warn('Error loading status data:', error);
        
        // Use error handler for graceful degradation
        if (window.ErrorHandler) {
            const fallbackData = await window.ErrorHandler.handleApiError('/api/status', error);
            
            if (fallbackData && fallbackData.data) {
                statusGrid.updateAllStatuses(fallbackData.data);
                updateLastUpdatedTime(DateUtils.getTodayAt6AM().toISOString());
                
                if (fallbackData.fallback) {
                    showNotification(fallbackData.message || 'Using default data - server unavailable', 'warning', 0);
                }
            }
        } else {
            // Fallback without error handler
            const defaultStatuses = StatusUtils.generateAllDefaultStatuses();
            statusGrid.updateAllStatuses(defaultStatuses);
            updateLastUpdatedTime(DateUtils.getTodayAt6AM().toISOString());
            showNotification('Server unavailable - showing default status', 'error', 0);
        }
    }
}

/**
 * Update status on server with comprehensive error handling
 */
async function updateStatusOnServer(location, timeSlot, newStatus) {
    const url = `/api/status/${encodeURIComponent(location)}/${timeSlot}`;
    const options = {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${getAuthToken()}`
        },
        body: JSON.stringify({ status: newStatus })
    };
    
    try {
        const response = await fetch(url, options);
        
        if (response.ok) {
            const result = await response.json();
            
            if (result.success && result.data) {
                // Update will come through WebSocket, but update locally as fallback
                statusGrid.updateStatus(
                    location, 
                    timeSlot, 
                    result.data.status, 
                    result.data.lastUpdated || result.data.last_updated,
                    result.data.updatedBy || result.data.updated_by
                );
                
                showNotification(`${location} ${timeSlot} updated successfully`, 'success', 3000);
            } else {
                throw new Error(result.message || 'Update failed');
            }
        } else {
            const errorData = await response.json().catch(() => ({}));
            const error = new Error(errorData.message || `HTTP ${response.status}: ${response.statusText}`);
            error.status = response.status;
            throw error;
        }
    } catch (error) {
        console.error('Error updating status:', error);
        
        // Use error handler for retry logic
        if (window.ErrorHandler) {
            try {
                const result = await window.ErrorHandler.handleApiError(url, error, options);
                
                if (result && result.success && result.data) {
                    statusGrid.updateStatus(
                        location, 
                        timeSlot, 
                        result.data.status, 
                        result.data.lastUpdated || result.data.last_updated,
                        result.data.updatedBy || result.data.updated_by
                    );
                    showNotification(`${location} ${timeSlot} updated after retry`, 'success', 3000);
                } else {
                    throw error; // Trigger fallback
                }
            } catch (retryError) {
                showNotification(`Failed to update ${location} ${timeSlot}: ${retryError.message}`, 'error', 5000);
                // Revert the change in the UI
                loadStatusData();
            }
        } else {
            showNotification(`Failed to update ${location} ${timeSlot}: ${error.message}`, 'error', 5000);
            // Revert the change in the UI
            loadStatusData();
        }
    }
}

/**
 * Initialize WebSocket connection for real-time updates with comprehensive error handling
 */
function initializeWebSocket() {
    try {
        socket = io({
            timeout: 20000,
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            maxReconnectionAttempts: 5
        });
        
        socket.on('connect', () => {
            console.log('WebSocket connected');
            updateConnectionStatus('connected');
            
            // Request initial data
            socket.emit('request_initial_data');
        });
        
        socket.on('disconnect', (reason) => {
            console.log('WebSocket disconnected:', reason);
            updateConnectionStatus('disconnected');
            
            if (window.ErrorHandler) {
                window.ErrorHandler.handleWebSocketDisconnect(reason, socket);
            }
        });
        
        socket.on('status_update', (response) => {
            console.log('Received status update:', response);
            
            if (response.success && response.data && statusGrid) {
                const data = response.data;
                statusGrid.updateStatus(
                    data.location,
                    data.timeslot,
                    data.status,
                    data.lastUpdated || data.last_updated,
                    data.updatedBy || data.updated_by
                );
                
                // Update last updated time
                updateLastUpdatedTime(data.lastUpdated || data.last_updated);
            }
        });
        
        socket.on('initial_data', (response) => {
            console.log('Received initial data:', response);
            
            if (response.success && response.data && statusGrid) {
                statusGrid.updateAllStatuses(response.data);
                
                // Find the most recent update time
                const mostRecentUpdate = response.data.reduce((latest, status) => {
                    const statusTime = new Date(status.lastUpdated || status.last_updated);
                    return statusTime > latest ? statusTime : latest;
                }, new Date(0));
                
                updateLastUpdatedTime(mostRecentUpdate.toISOString());
            }
        });
        
        socket.on('connect_error', (error) => {
            console.warn('WebSocket connection error:', error);
            updateConnectionStatus('disconnected');
            
            if (window.ErrorHandler) {
                window.ErrorHandler.handleWebSocketError(error, socket);
            }
        });
        
        socket.on('error', (error) => {
            console.error('WebSocket error:', error);
            
            if (window.ErrorHandler) {
                window.ErrorHandler.handleWebSocketError(error, socket);
            }
            
            if (error.canRetry && error.retryAfter) {
                setTimeout(() => {
                    if (socket.disconnected) {
                        socket.connect();
                    }
                }, error.retryAfter);
            }
        });
        
        socket.on('system_reset', (response) => {
            console.log('Received system reset:', response);
            
            if (statusGrid) {
                // Reload all data after system reset
                loadStatusData();
                
                // Show notification about the reset
                const message = response.data?.message || 'All class statuses have been reset to active at 6:00 AM';
                showNotification(message, 'info', 5000);
            }
        });
        
        socket.on('reconnect', (attemptNumber) => {
            console.log('WebSocket reconnected after', attemptNumber, 'attempts');
            updateConnectionStatus('connected');
            
            // Reload data after reconnection
            loadStatusData();
            
            showNotification('Connection restored - real-time updates active', 'success', 3000);
        });
        
        socket.on('reconnect_attempt', (attemptNumber) => {
            console.log('WebSocket attempting to reconnect, attempt:', attemptNumber);
            updateConnectionStatus('connecting');
        });
        
        socket.on('reconnect_failed', () => {
            console.error('WebSocket failed to reconnect after all attempts');
            updateConnectionStatus('disconnected');
            
            showNotification('Unable to establish real-time connection - showing last known data', 'error', 0);
        });
        
        // Handle ping/pong for connection health
        socket.on('ping', (data) => {
            socket.emit('pong', {
                timestamp: new Date().toISOString(),
                clientId: data.clientId
            });
        });
        
    } catch (error) {
        console.error('Failed to initialize WebSocket:', error);
        updateConnectionStatus('disconnected');
        
        if (window.ErrorHandler) {
            window.ErrorHandler.handleWebSocketError(error, null);
        }
    }
}

/**
 * Get authentication token (for coach dashboard)
 */
function getAuthToken() {
    return localStorage.getItem('authToken') || '';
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
                text.textContent = 'Connected - Live updates';
                break;
            case 'connecting':
                indicator.classList.add('connecting');
                text.textContent = 'Connecting...';
                break;
            case 'disconnected':
                indicator.classList.add('disconnected');
                text.textContent = 'Disconnected - Showing last known status';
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
 * Show notification to user
 */
function showNotification(message, type = 'info', duration = 5000) {
    // Create notification element if it doesn't exist
    let notificationContainer = document.getElementById('notification-container');
    if (!notificationContainer) {
        notificationContainer = document.createElement('div');
        notificationContainer.id = 'notification-container';
        notificationContainer.className = 'notification-container';
        document.body.appendChild(notificationContainer);
    }
    
    // Create notification
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <div class="notification-content">
            <span class="notification-message">${message}</span>
            <button class="notification-close" aria-label="Close notification">&times;</button>
        </div>
    `;
    
    // Add close handler
    const closeButton = notification.querySelector('.notification-close');
    closeButton.addEventListener('click', () => {
        removeNotification(notification);
    });
    
    // Add to container
    notificationContainer.appendChild(notification);
    
    // Auto-remove after duration
    setTimeout(() => {
        removeNotification(notification);
    }, duration);
    
    // Animate in
    setTimeout(() => {
        notification.classList.add('notification-show');
    }, 10);
}

/**
 * Remove notification
 */
function removeNotification(notification) {
    if (notification && notification.parentNode) {
        notification.classList.remove('notification-show');
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }
}

/**
 * Handle connection restored event
 */
window.addEventListener('connectionRestored', (event) => {
    console.log('Connection restored event received:', event.detail);
    
    // Reload status data
    loadStatusData();
    
    // Reconnect WebSocket if needed
    if (socket && socket.disconnected) {
        socket.connect();
    }
});

/**
 * Initialize when DOM is ready
 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp);
} else {
    initializeApp();
}

// Export for testing
if (typeof window !== 'undefined') {
    window.ClassStatusApp = {
        initializeApp,
        loadStatusData,
        updateStatusOnServer,
        getStatusGrid: () => statusGrid
    };
}