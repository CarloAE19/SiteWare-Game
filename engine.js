const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// --- ASSET LOADER ---
const assets = {
    floor: new Image(),
    worker: new Image(),
    robot: new Image(),
    crate: new Image(),
    forklift: new Image()
};
let assetsLoaded = 0;
const totalAssets = 5;

assets.floor.src = 'assets/tile_floor.png';
assets.worker.src = 'assets/sprite_worker.png';
assets.robot.src = 'assets/sprite_robot.png';
assets.crate.src = 'assets/sprite_crate.png';
assets.forklift.src = 'assets/sprite_forklift.png';

Object.values(assets).forEach(img => {
    img.onload = () => { assetsLoaded++; if(assetsLoaded >= totalAssets) gameLoop(); };
    // If an image fails to load, still increment so game doesn't hang
    img.onerror = () => { assetsLoaded++; if(assetsLoaded >= totalAssets) gameLoop(); };
});

// --- GAME STATE ---
const GameState = {
    money: 1500,
    day: 1,
    dayTimer: 60, // 60 seconds per day cycle
    dayTimerMax: 60,
    inventory: 0,
    maxInventory: 100,
    isEditMode: false,
    zones: [
        { type: 'receiving', x: 0, y: 0, width: 3, height: 3, color: 'rgba(52, 152, 219, 0.4)' },
        { type: 'storage', x: 3, y: 0, width: 4, height: 4, color: 'rgba(155, 89, 182, 0.4)' },
        { type: 'shipping', x: 3, y: 4, width: 3, height: 2, color: 'rgba(46, 204, 113, 0.4)' }
    ],
    entities: [],
    crates: []
};

// Day Progression Interval
setInterval(() => {
    if (GameState.isEditMode) return; // Pause time in edit mode
    
    GameState.dayTimer--;
    if (GameState.dayTimer <= 0) {
        GameState.dayTimer = GameState.dayTimerMax;
        GameState.day++;
        
        // Calculate daily expenses
        let workerCount = GameState.entities.filter(e => e.type === 'worker').length;
        let robotCount = GameState.entities.filter(e => e.type === 'robot').length;
        let forkliftCount = GameState.entities.filter(e => e.type === 'forklift').length;
        
        let wages = (workerCount * 20) + (robotCount * 10) + (forkliftCount * 40);
        let rent = GameState.zones.length * 10;
        let totalExpenses = wages + rent;
        
        GameState.money -= totalExpenses;
        
        notify(`Day ${GameState.day - 1} ended! Paid $${wages} wages, $${rent} rent.`);
        
        if (GameState.money < 0) {
            notify(`🚨 WARNING: Company is in debt! Balance: -$${Math.abs(GameState.money)}`);
        }
    }
}, 1000);

// --- ENTITIES & LOGIC ---
class Entity {
    constructor(id, type, x, y) {
        this.id = id;
        this.type = type;
        this.x = x;
        this.y = y;
        this.targetX = x;
        this.targetY = y;
        this.speed = type === 'robot' ? 0.05 : type === 'forklift' ? 0.08 : 0.03;
        this.state = 'idle'; 
        this.carryingCrate = null;
        this.color = type === 'worker' ? '#3498db' : type === 'robot' ? '#9b59b6' : type === 'forklift' ? '#f1c40f' : '#e74c3c';
        this.workSearchCooldown = 0;
    }

    update() {
        if(GameState.isEditMode) return; // Pause movement during edit mode

        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0.1) {
            this.x += (dx / dist) * this.speed;
            this.y += (dy / dist) * this.speed;
        } else {
            this.x = this.targetX;
            this.y = this.targetY;
            if (this.state !== 'idle') this.onReachTarget();
            else this.findWork();
        }

        if (this.carryingCrate) {
            this.carryingCrate.x = this.x;
            this.carryingCrate.y = this.y;
        }
    }

    onReachTarget() {
        if (this.state === 'moving_to_pickup' && this.targetCrate) {
            this.carryingCrate = this.targetCrate;
            this.carryingCrate.isCarried = true;
            this.targetCrate = null;
            this.state = 'moving_to_dropoff';
            
            let zoneType = this.carryingCrate.state === 'received' ? 'storage' : 'shipping';
            const matchingZones = GameState.zones.filter(z => z.type === zoneType);
            if (matchingZones.length > 0) {
                // Select a random zone to support multiple zones of the same type
                const zone = matchingZones[Math.floor(Math.random() * matchingZones.length)];
                this.targetX = zone.x + Math.random() * (zone.width - 1);
                this.targetY = zone.y + Math.random() * (zone.height - 1);
            }
        } else if (this.state === 'moving_to_dropoff' && this.carryingCrate) {
            this.carryingCrate.isCarried = false;
            
            if (this.carryingCrate.state === 'received') {
                this.carryingCrate.state = 'stored';
                GameState.inventory++;
            } else if (this.carryingCrate.state === 'stored') {
                GameState.inventory--;
                GameState.money += 150; 
                notify(`Order shipped! +$150`);
                GameState.crates = GameState.crates.filter(c => c !== this.carryingCrate);
            }
            this.carryingCrate = null;
            this.state = 'idle';
        }
    }

    findWork() {
        // Throttled search for idle workers to prevent high CPU overhead
        if (this.workSearchCooldown > 0) {
            this.workSearchCooldown--;
            return;
        }

        const unassigned = GameState.crates.filter(c => !c.isCarried && !c.isTargeted);
        let target = unassigned.find(c => c.state === 'stored');
        if (!target) target = unassigned.find(c => c.state === 'received');

        if (target) {
            this.state = 'moving_to_pickup';
            this.targetCrate = target;
            target.isTargeted = true;
            this.targetX = target.x;
            this.targetY = target.y;
        } else {
            // Set search cooldown so worker doesn't run filter checks every frame
            this.workSearchCooldown = 30;
            
            // Subtle idle wandering (5% chance when idle and in cooldown)
            if (Math.random() < 0.05) {
                this.targetX = Math.max(0, Math.min(GRID_SIZE - 1, this.x + (Math.random() * 4 - 2)));
                this.targetY = Math.max(0, Math.min(GRID_SIZE - 1, this.y + (Math.random() * 4 - 2)));
            }
        }
    }
}

GameState.entities.push(new Entity(1, 'worker', 5, 5));
GameState.entities.push(new Entity(2, 'robot', 6, 6));

setInterval(() => {
    if(GameState.isEditMode) return;
    const receivingZones = GameState.zones.filter(z => z.type === 'receiving');
    if (receivingZones.length > 0 && GameState.inventory < GameState.maxInventory) {
        // Spawn stock at a random receiving dock if multiple exist
        const receiving = receivingZones[Math.floor(Math.random() * receivingZones.length)];
        GameState.crates.push({
            x: receiving.x + Math.random() * (receiving.width - 1),
            y: receiving.y + Math.random() * (receiving.height - 1),
            state: 'received',
            isCarried: false,
            isTargeted: false
        });
        notify(`New stock arrived at receiving.`);
    }
}, 4000);

function notify(message) {
    const container = document.querySelector('.bottom-notifications');
    const pill = document.createElement('div');
    pill.className = 'notification-pill';
    pill.innerHTML = `<span class="icon">📦</span> ${message}`;
    container.appendChild(pill);
    setTimeout(() => {
        pill.style.opacity = '0';
        setTimeout(() => pill.remove(), 300);
    }, 3000);
}

// --- CAMERA, GRID, EDIT MODE ---
const Camera = { x: 0, y: 0, zoom: 1, isDragging: false, lastMouseX: 0, lastMouseY: 0, draggingZone: null };
const TILE_WIDTH = 64;
const TILE_HEIGHT = 32;
const GRID_SIZE = 20;

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    if (Camera.x === 0 && Camera.y === 0) {
        Camera.x = canvas.width / 2;
        Camera.y = canvas.height / 4;
    }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function isoToCartesian(screenX, screenY) {
    const adjX = screenX - Camera.x;
    const adjY = screenY - Camera.y - (TILE_HEIGHT/2); // Adjust for anchor
    const gridX = (adjX / (TILE_WIDTH / 2) + adjY / (TILE_HEIGHT / 2)) / 2;
    const gridY = (adjY / (TILE_HEIGHT / 2) - adjX / (TILE_WIDTH / 2)) / 2;
    return { x: Math.floor(gridX), y: Math.floor(gridY) };
}

canvas.addEventListener('mousedown', (e) => { 
    if (GameState.isEditMode) {
        // Find if we clicked a zone
        const gridPos = isoToCartesian(e.clientX, e.clientY);
        Camera.draggingZone = GameState.zones.find(z => 
            gridPos.x >= z.x && gridPos.x < z.x + z.width &&
            gridPos.y >= z.y && gridPos.y < z.y + z.height
        );
        if(!Camera.draggingZone) {
            // If no zone clicked, fallback to panning
            Camera.isDragging = true;
        }
    } else {
        Camera.isDragging = true; 
    }
    Camera.lastMouseX = e.clientX; 
    Camera.lastMouseY = e.clientY; 
});

window.addEventListener('mouseup', () => {
    Camera.isDragging = false;
    Camera.draggingZone = null;
});

window.addEventListener('mousemove', (e) => {
    if (Camera.draggingZone && GameState.isEditMode) {
        // Drag the zone
        const gridPos = isoToCartesian(e.clientX, e.clientY);
        // Ensure it stays fully on the grid bounds
        Camera.draggingZone.x = Math.max(0, Math.min(GRID_SIZE - Camera.draggingZone.width, gridPos.x));
        Camera.draggingZone.y = Math.max(0, Math.min(GRID_SIZE - Camera.draggingZone.height, gridPos.y));
    } else if (Camera.isDragging) {
        // Pan camera
        Camera.x += e.clientX - Camera.lastMouseX;
        Camera.y += e.clientY - Camera.lastMouseY;
        Camera.lastMouseX = e.clientX;
        Camera.lastMouseY = e.clientY;
    }
});

// --- ISOMETRIC MATH ---
function cartesianToIso(gridX, gridY) {
    return {
        x: (gridX - gridY) * (TILE_WIDTH / 2),
        y: (gridX + gridY) * (TILE_HEIGHT / 2)
    };
}

// --- RENDERING ---
function drawTile(gridX, gridY) {
    const pos = cartesianToIso(gridX, gridY);
    const x = pos.x + Camera.x;
    const y = pos.y + Camera.y;

    if (assets.floor.complete && assets.floor.naturalWidth > 0) {
        // Draw generated sprite
        // Image usually needs offset depending on its bounds. Assuming 128x128 bounding box for a 64x32 tile
        const imgW = 128;
        const imgH = 128;
        ctx.drawImage(assets.floor, x - imgW/2, y - imgH/2, imgW, imgH);
    } else {
        // Fallback drawing
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + TILE_WIDTH / 2, y + TILE_HEIGHT / 2);
        ctx.lineTo(x, y + TILE_HEIGHT);
        ctx.lineTo(x - TILE_WIDTH / 2, y + TILE_HEIGHT / 2);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.stroke();
    }
}

function drawGrid() {
    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) drawTile(x, y);
    }
}

function drawZone(zone) {
    const top = cartesianToIso(zone.x, zone.y);
    const right = cartesianToIso(zone.x + zone.width, zone.y);
    const bottom = cartesianToIso(zone.x + zone.width, zone.y + zone.height);
    const left = cartesianToIso(zone.x, zone.y + zone.height);
    
    // Draw base floor color overlay
    ctx.beginPath();
    ctx.moveTo(top.x + Camera.x, top.y + Camera.y);
    ctx.lineTo(right.x + Camera.x, right.y + Camera.y);
    ctx.lineTo(bottom.x + Camera.x, bottom.y + Camera.y);
    ctx.lineTo(left.x + Camera.x, left.y + Camera.y);
    ctx.closePath();
    ctx.fillStyle = zone.color;
    ctx.fill();

    // In Edit mode, draw a glowing border if dragging
    if (GameState.isEditMode && Camera.draggingZone === zone) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();
    }
}

function drawCrate(crate) {
    const pos = cartesianToIso(crate.x, crate.y);
    const x = pos.x + Camera.x;
    const y = pos.y + Camera.y;
    
    const zOffset = crate.isCarried ? -15 : 0;

    if (assets.crate.complete && assets.crate.naturalWidth > 0) {
        const imgSize = 48; // Scale down crate
        ctx.drawImage(assets.crate, x - imgSize/2, y - imgSize/2 + zOffset, imgSize, imgSize);
    } else {
        ctx.fillStyle = crate.state === 'received' ? '#e74c3c' : '#8e44ad';
        ctx.beginPath();
        ctx.rect(x - 8, y - 8 + zOffset, 16, 16);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.stroke();
    }
}

function drawEntity(entity) {
    const pos = cartesianToIso(entity.x, entity.y);
    const x = pos.x + Camera.x;
    const y = pos.y + Camera.y;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 5, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Select the correct image asset
    let img = null;
    if (entity.type === 'worker') img = assets.worker;
    else if (entity.type === 'robot') img = assets.robot;
    else if (entity.type === 'forklift') img = assets.forklift;
    
    if (img && img.complete && img.naturalWidth > 0) {
        const imgSize = 64;
        ctx.drawImage(img, x - imgSize/2, y - imgSize + 10, imgSize, imgSize);
    } else {
        // High fidelity fallback drawing for entities
        ctx.fillStyle = entity.color || '#e74c3c';
        ctx.beginPath();
        if (entity.type === 'forklift') {
            // Draw an isometric-like yellow forklift block
            ctx.rect(x - 12, y - 16, 24, 16);
            ctx.fill();
            ctx.fillStyle = '#111';
            // Wheels
            ctx.fillRect(x - 10, y, 6, 4);
            ctx.fillRect(x + 4, y, 6, 4);
        } else {
            ctx.arc(x, y - 10, 8, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
}

function updateTasksPanel() {
    const tasksList = document.getElementById('tasks-list');
    if (!tasksList) return;
    
    // Only update DOM if the tab is visible to optimize performance
    const tasksTab = document.getElementById('tab-content-tasks');
    if (tasksTab && tasksTab.style.display === 'none') return;
    
    let html = '';
    if (GameState.entities.length === 0) {
        html = '<li style="color: #888; padding: 10px; text-align: center;">No crew hired yet.</li>';
    } else {
        GameState.entities.forEach(entity => {
            let taskText = 'Idle';
            let icon = '🧑‍💼';
            if (entity.type === 'robot') icon = '🤖';
            if (entity.type === 'forklift') icon = '🚜';

            if (entity.state === 'moving_to_pickup') {
                taskText = `Moving to pick up cargo`;
            } else if (entity.state === 'moving_to_dropoff') {
                const action = entity.carryingCrate && entity.carryingCrate.state === 'received' ? 'storing' : 'shipping';
                taskText = `${action === 'storing' ? 'Storing' : 'Shipping'} cargo`;
            }

            html += `
                <li style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255,255,255,0.03); border-radius: 6px; margin-bottom: 6px; border: 1px solid rgba(255,255,255,0.05);">
                    <span style="font-weight: 600; font-size: 0.8rem;">${icon} ${entity.type.toUpperCase()} #${entity.id}</span>
                    <span style="color: #f39c12; font-size: 0.75rem; font-weight: bold;">${taskText}</span>
                </li>
            `;
        });
    }
    tasksList.innerHTML = html;
}

function updateHUD() {
    document.getElementById('money-display').innerText = `$${GameState.money.toLocaleString()}`;
    document.getElementById('inventory-display').innerText = `${GameState.inventory}/${GameState.maxInventory}`;
    document.getElementById('day-display').innerText = `Day ${GameState.day} (${GameState.dayTimer}s)`;
    updateTasksPanel();
}

// --- MAIN GAME LOOP ---
function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawGrid();
    
    // Sort zones by Y so they overlap correctly if we add walls back
    const sortedZones = [...GameState.zones].sort((a,b) => a.y - b.y);
    sortedZones.forEach(drawZone);
    
    GameState.crates.forEach(drawCrate);

    const sortedEntities = [...GameState.entities].sort((a, b) => a.y - b.y);
    sortedEntities.forEach(entity => {
        entity.update();
        drawEntity(entity);
    });

    updateHUD();
    requestAnimationFrame(gameLoop);
}

// --- UI EVENT LISTENERS ---
document.addEventListener('DOMContentLoaded', () => {
    // Edit Mode Toggle
    const editBtn = document.getElementById('edit-mode-btn');
    if(editBtn) {
        editBtn.addEventListener('click', () => {
            GameState.isEditMode = !GameState.isEditMode;
            if (GameState.isEditMode) {
                editBtn.style.background = '#2ecc71';
                editBtn.innerText = 'EDIT MODE: ON';
                notify('Edit Mode Enabled. Drag zones to move them.');
            } else {
                editBtn.style.background = '#e74c3c';
                editBtn.innerText = 'EDIT MODE: OFF';
                notify('Edit Mode Disabled. Logistics resumed.');
            }
        });
    }

    // Tab Switching
    const tabs = ['build', 'staff', 'tasks'];
    tabs.forEach(tab => {
        const btn = document.getElementById(`tab-btn-${tab}`);
        if(btn) {
            btn.addEventListener('click', (e) => {
                tabs.forEach(t => {
                    document.getElementById(`tab-btn-${t}`).classList.remove('active');
                    document.getElementById(`tab-content-${t}`).style.display = 'none';
                });
                e.target.classList.add('active');
                document.getElementById(`tab-content-${tab}`).style.display = 'block';
            });
        }
    });

    // Building Zones
    document.querySelectorAll('.build-item').forEach(item => {
        item.addEventListener('click', () => {
            const type = item.getAttribute('data-type');
            const cost = parseInt(item.getAttribute('data-cost'));
            
            if (GameState.money >= cost) {
                GameState.money -= cost;
                let newX = 8 + (GameState.zones.length % 3) * 4;
                let newY = 8 + Math.floor(GameState.zones.length / 3) * 4;
                let color = type === 'receiving' ? 'rgba(52, 152, 219, 0.4)' : 
                            type === 'storage' ? 'rgba(155, 89, 182, 0.4)' : 'rgba(46, 204, 113, 0.4)';

                GameState.zones.push({
                    type: type,
                    x: newX,
                    y: newY,
                    width: 3,
                    height: 3,
                    color: color
                });
                
                if (type === 'storage') GameState.maxInventory += 50;
                notify(`Constructed new ${type} zone! Use Edit Mode to move it.`);
            } else {
                notify(`Not enough money! Need $${cost}`);
            }
        });
    });

    // Hiring Staff
    document.querySelectorAll('.hire-item').forEach(item => {
        item.addEventListener('click', () => {
            const type = item.getAttribute('data-type');
            const cost = parseInt(item.getAttribute('data-cost'));
            
            if (GameState.money >= cost) {
                GameState.money -= cost;
                const newId = GameState.entities.length + 1;
                GameState.entities.push(new Entity(newId, type, 5, 5));
                notify(`Hired new ${type}!`);
            } else {
                notify(`Not enough money! Need $${cost}`);
            }
        });
    });
});
