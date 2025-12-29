// DOM Elements
const setupPanel = document.getElementById('setup-panel');
const chatPanel = document.getElementById('chat-panel');
const messagesContainer = document.getElementById('messages-container');
const messageInput = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const disconnectBtn = document.getElementById('disconnect-btn');
const setupStatus = document.getElementById('setup-status');
const chatStatus = document.getElementById('chat-status');
const pingText = document.getElementById('ping-text');
const pingGraph = document.getElementById('ping-graph');
const ctx = pingGraph.getContext('2d');

// State
let peer;
let conn;
const STATIC_ROOM_ID = 'abc-text-secure-static-channel-v99482';

// Ping/Graph State
let pingHistory = new Array(20).fill(0);
let lastPingTime = 0;
let connectionCheckInterval;
let pingInterval;
let reconnectTimer;
let lastHeartbeatReceived = 0;
const RECONNECT_TIMEOUT = 60000; // 60 seconds

function initializeAutoConnection() {
    setupStatus.textContent = 'Initializing protocol...';
    setupStatus.style.color = '#666';

    peer = new Peer(STATIC_ROOM_ID);

    peer.on('open', (id) => {
        console.log('Registered as Host with ID:', id);
        setupStatus.textContent = 'Waiting for peer...';

        peer.on('connection', (connection) => {
            console.log('Incoming connection from Guest...');
            handleConnection(connection);
        });
    });

    peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
            console.log('Host exists. Connecting as Guest...');
            setupStatus.textContent = 'Peer found. Connecting...';
            peer.destroy();

            peer = new Peer();
            peer.on('open', () => {
                const connection = peer.connect(STATIC_ROOM_ID);
                handleConnection(connection);
            });
            peer.on('error', (err2) => {
                console.error('Guest Error:', err2);
                handleDisconnect();
            });

        } else {
            console.error('Peer Error:', err);
            handleDisconnect();
        }
    });
}

function handleConnection(connection) {
    if (conn) {
        connection.close();
        return;
    }

    conn = connection;

    conn.on('open', () => {
        console.log('Connection established!');
        showChatInterface();
        setupStatus.textContent = '';
        startHeartbeat();
    });

    conn.on('data', (data) => {
        if (typeof data === 'object' && data.type) {
            handleSystemMessage(data);
        } else {
            console.log('Received:', data);
            appendMessage(data, 'received');
        }
        lastHeartbeatReceived = Date.now();
    });

    conn.on('close', () => {
        console.log('Connection closed');
        handleDisconnect();
    });

    conn.on('error', (err) => {
        console.error('Connection error:', err);
        handleDisconnect();
    });
}

// Data Handling
function handleSystemMessage(data) {
    if (data.type === 'ping') {
        // Reply with pong
        if (conn && conn.open) {
            conn.send({ type: 'pong', time: data.time });
        }
    } else if (data.type === 'pong') {
        // Calculate latency
        const rtt = Date.now() - data.time;
        updatePingStats(rtt);
    }
}

// Heartbeat Logic
function startHeartbeat() {
    lastHeartbeatReceived = Date.now();

    // Clear any existing intervals
    if (pingInterval) clearInterval(pingInterval);
    if (connectionCheckInterval) clearInterval(connectionCheckInterval);

    // Send Ping every 2 seconds
    pingInterval = setInterval(() => {
        if (conn && conn.open) {
            conn.send({ type: 'ping', time: Date.now() });
        }
    }, 2000);

    // Check connection health every 1 second
    connectionCheckInterval = setInterval(() => {
        const timeSinceLastHeartbeat = Date.now() - lastHeartbeatReceived;

        if (timeSinceLastHeartbeat > 5000) {
            chatStatus.textContent = 'Connection Unstable...';
            chatStatus.style.color = '#e37400';
            updatePingStats(timeSinceLastHeartbeat, true); // Show high latency visually
        }

        if (timeSinceLastHeartbeat > 10000) { // 10s no data
            // Consider disconnected
            // Note: peerJS usually fires 'close', but this covers network drops
        }

    }, 1000);
}

// Graph and Stats
function updatePingStats(rtt, isEstimate = false) {
    pingText.textContent = `${rtt} ms`;

    // Update Graph Data
    pingHistory.push(rtt);
    pingHistory.shift();

    drawGraph();

    // Status text color
    if (rtt < 100) {
        pingText.style.color = '#34a853'; // Green
        chatStatus.textContent = 'Connected';
        chatStatus.style.color = 'var(--text-color)';
    } else if (rtt < 300) {
        pingText.style.color = '#fbbc04'; // Yellow
    } else {
        pingText.style.color = '#d93025'; // Red
    }
}

function drawGraph() {
    const width = pingGraph.width;
    const height = pingGraph.height;

    ctx.clearRect(0, 0, width, height);

    const barWidth = width / pingHistory.length;
    const maxPing = Math.max(...pingHistory, 200); // Scale based on max, min 200ms

    pingHistory.forEach((ping, index) => {
        const x = index * barWidth;
        const barHeight = (ping / maxPing) * height;
        const y = height - barHeight;

        // Color based on value
        if (ping < 100) ctx.fillStyle = '#34a853';
        else if (ping < 300) ctx.fillStyle = '#fbbc04';
        else ctx.fillStyle = '#d93025';

        ctx.fillRect(x, y, barWidth - 1, barHeight);
    });
}

function handleDisconnect() {
    if (reconnectTimer) return; // Already handling

    // Stop intervals
    clearInterval(pingInterval);
    clearInterval(connectionCheckInterval);

    chatStatus.textContent = 'Disconnected';
    chatStatus.style.color = '#d93025';
    setupStatus.textContent = 'Lost connection.';

    let countdown = 60;

    // Show overlay or update UI
    const countdownInterval = setInterval(() => {
        countdown--;
        chatStatus.textContent = `Retrying in ${countdown}s...`;

        if (countdown <= 0) {
            clearInterval(countdownInterval);
            location.reload(); // Reload to restart session
        }
    }, 1000);

    // If user wants to try immediately
    // We stick to the reload logic as requested "reconnect avanam veendum new session pole"
}


function sendMessage() {
    const msg = messageInput.value.trim();
    if (!msg || !conn) return;

    conn.send(msg); // Send text
    appendMessage(msg, 'sent');
    messageInput.value = '';
}

function appendMessage(text, type) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message');
    msgDiv.classList.add(type);
    msgDiv.textContent = text;
    messagesContainer.appendChild(msgDiv);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function showChatInterface() {
    setupPanel.classList.add('hidden');
    chatPanel.classList.remove('hidden');
    messageInput.focus();
}

// Event Listeners
sendBtn.addEventListener('click', sendMessage);

messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

disconnectBtn.addEventListener('click', () => {
    if (confirm('End secure session?')) {
        location.reload();
    }
});

// Start
initializeAutoConnection();
