/**
 * StatusGrid Component
 * Displays a 5x4 grid of class statuses (5 locations × 4 time slots)
 * Requirements: 1.1, 1.2
 */
class StatusGrid {
    constructor(container, options = {}) {
        this.container = container;
        this.isInteractive = options.isInteractive || false;
        this.onStatusChange = options.onStatusChange || null;
        this.locations = ['Location A', 'Location B', 'Location C', 'Location D', 'Location E'];
        this.timeSlots = ['9am', '10am', '11am', '12pm'];
        this.statusData = {};
        this.statusCells = {};
        
        this.init();
    }
    
    init() {
        this.createGridStructure();
        this.attachEventListeners();
    }
    
    createGridStructure() {
        // Clear container
        this.container.innerHTML = '';
        
        // Create grid wrapper
        const gridWrapper = document.createElement('div');
        gridWrapper.className = 'status-grid-wrapper';
        
        // Create table
        const table = document.createElement('table');
        table.className = 'status-grid';
        table.setAttribute('role', 'table');
        table.setAttribute('aria-label', 'Football class status grid showing 5 locations and 4 time slots');
        
        // Create header row
        const headerRow = document.createElement('tr');
        headerRow.className = 'header-row';
        headerRow.setAttribute('role', 'row');
        
        // Empty cell for location column header
        const emptyHeader = document.createElement('th');
        emptyHeader.className = 'location-header';
        emptyHeader.setAttribute('scope', 'col');
        emptyHeader.textContent = 'Location';
        headerRow.appendChild(emptyHeader);
        
        // Time slot headers
        this.timeSlots.forEach(timeSlot => {
            const th = document.createElement('th');
            th.className = 'timeslot-header';
            th.setAttribute('scope', 'col');
            th.textContent = `Class ${timeSlot}`;
            headerRow.appendChild(th);
        });
        
        table.appendChild(headerRow);
        
        // Create location rows
        this.locations.forEach(location => {
            const row = document.createElement('tr');
            row.className = 'location-row';
            row.setAttribute('role', 'row');
            
            // Location header
            const locationHeader = document.createElement('th');
            locationHeader.className = 'location-name';
            locationHeader.setAttribute('scope', 'row');
            locationHeader.textContent = location;
            row.appendChild(locationHeader);
            
            // Status cells for each time slot
            this.timeSlots.forEach(timeSlot => {
                const cellContainer = document.createElement('td');
                cellContainer.className = 'status-cell-container';
                cellContainer.setAttribute('role', 'gridcell');
                
                const statusCell = new StatusCell({
                    location: location,
                    timeSlot: timeSlot,
                    isInteractive: this.isInteractive,
                    onStatusChange: this.handleStatusChange.bind(this)
                });
                
                cellContainer.appendChild(statusCell.element);
                row.appendChild(cellContainer);
                
                // Store reference to status cell
                const cellKey = `${location}_${timeSlot}`;
                this.statusCells[cellKey] = statusCell;
            });
            
            table.appendChild(row);
        });
        
        gridWrapper.appendChild(table);
        this.container.appendChild(gridWrapper);
    }
    
    handleStatusChange(location, timeSlot, newStatus) {
        if (this.onStatusChange) {
            this.onStatusChange(location, timeSlot, newStatus);
        }
    }
    
    updateStatus(location, timeSlot, status, timestamp, updatedBy = 'system') {
        const cellKey = `${location}_${timeSlot}`;
        const statusCell = this.statusCells[cellKey];
        
        if (statusCell) {
            statusCell.updateStatus(status, timestamp, updatedBy);
            
            // Store status data
            this.statusData[cellKey] = {
                location,
                timeSlot,
                status,
                timestamp,
                updatedBy
            };
        }
    }
    
    updateAllStatuses(statusArray) {
        statusArray.forEach(statusItem => {
            this.updateStatus(
                statusItem.location,
                statusItem.timeslot,
                statusItem.status,
                statusItem.last_updated,
                statusItem.updated_by
            );
        });
    }
    
    attachEventListeners() {
        // Add any grid-level event listeners here if needed
    }
    
    getStatusData() {
        return this.statusData;
    }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = StatusGrid;
} else {
    window.StatusGrid = StatusGrid;
}