
"use strict";

// ==========================================
// DOCKER MONITORING DASHBOARD
// ==========================================

const MONITORING_API = "/api/monitoring";

const containerStatus = document.getElementById("containerStatus");
const logOutput = document.getElementById("logOutput");
const refreshMonitoring = document.getElementById("refreshMonitoring");

const serviceTabs = document.getElementById("serviceTabs");
const logCategoryTabs = document.getElementById("logCategoryTabs");

// Add Container elements
const addContainerBtn = document.getElementById("addContainerBtn");
const addContainerModal = document.getElementById("addContainerModal");
const closeContainerModal = document.getElementById("closeContainerModal");
const cancelContainerBtn = document.getElementById("cancelContainerBtn");
const addContainerForm = document.getElementById("addContainerForm");

const dockerContainerName = document.getElementById("dockerContainerName");
const containerDisplayName = document.getElementById("containerDisplayName");
const containerFormMessage = document.getElementById("containerFormMessage");
const submitContainerBtn = document.getElementById("submitContainerBtn");

// Dashboard state
let monitoredContainers = [];
let selectedService = null;
let selectedCategory = "success";

const serviceLogs = new Map();


// ==========================================
// LOAD CONTAINER STATUS
// ==========================================

async function loadContainerStatus() {
    try {
        const response = await fetch(`${MONITORING_API}/containers`);

        if (!response.ok) {
            throw new Error("Unable to retrieve container status");
        }

        const data = await response.json();
        monitoredContainers = data.containers || [];

        const activeNames = new Set(
            monitoredContainers.map(container => container.container)
        );

        // Remove cached logs for unregistered containers
        for (const name of serviceLogs.keys()) {
            if (!activeNames.has(name)) {
                serviceLogs.delete(name);
            }
        }

        containerStatus.innerHTML = "";

        if (monitoredContainers.length === 0) {
            containerStatus.textContent =
                "No containers are configured for monitoring.";

            serviceTabs.textContent =
                "No monitored containers available.";

            logOutput.textContent = "No logs available.";
            selectedService = null;
            return;
        }

        monitoredContainers.forEach(container => {
            const card = document.createElement("div");
            card.className = "container-item";

            const name = document.createElement("span");
            name.textContent =
                container.display_name || container.container;

            const status = document.createElement("span");
            status.className = `container-badge ${
                container.status === "running" ? "online" : "offline"
            }`;

            status.textContent = container.status.toUpperCase();

            card.appendChild(name);
            card.appendChild(status);
            containerStatus.appendChild(card);
        });

        if (
            !selectedService ||
            !activeNames.has(selectedService)
        ) {
            selectedService = monitoredContainers[0].container;
        }

        renderServiceTabs();

    } catch (error) {
        containerStatus.textContent =
            `Monitoring error: ${error.message}`;

        console.error("Container status error:", error);
    }
}


// ==========================================
// DYNAMIC SERVICE TABS
// ==========================================

function renderServiceTabs() {
    serviceTabs.innerHTML = "";

    monitoredContainers.forEach(container => {
        const button = document.createElement("button");

        button.className = "service-tab";
        button.dataset.service = container.container;

        button.textContent =
            container.display_name || container.container;

        button.classList.toggle(
            "active",
            container.container === selectedService
        );

        serviceTabs.appendChild(button);
    });
}


// ==========================================
// FETCH SELECTED CONTAINER LOGS
// ==========================================

async function loadSelectedServiceLogs() {
    if (!selectedService) {
        displaySelectedLogs();
        return;
    }

    try {
        logOutput.textContent = "Loading logs...";

        const response = await fetch(
            `${MONITORING_API}/logs/${encodeURIComponent(selectedService)}?tail=200`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.detail || "Unable to retrieve logs"
            );
        }

        serviceLogs.set(selectedService, data.logs || []);

    } catch (error) {
        serviceLogs.set(selectedService, [
            `Log retrieval failed: ${error.message}`
        ]);

        console.error("Log retrieval error:", error);
    }

    displaySelectedLogs();
}


// ==========================================
// LOG CLASSIFICATION
// ==========================================

function isErrorLog(log) {
    return /\b(ERROR|CRITICAL|FAILED|400 Bad Request|500 Internal Server Error)\b/i.test(log);
}


// ==========================================
// DISPLAY FILTERED LOGS
// ==========================================

function displaySelectedLogs() {
    const logs = selectedService
        ? serviceLogs.get(selectedService) || []
        : [];

    const filteredLogs = logs.filter(log => {
        const isError = isErrorLog(log);

        return selectedCategory === "errors"
            ? isError
            : !isError;
    });

    logOutput.className = "log-output";

    logOutput.classList.add(
        selectedCategory === "success"
            ? "success-logs"
            : "error-logs"
    );

    if (filteredLogs.length === 0) {
        logOutput.classList.add("empty-logs");

        logOutput.textContent =
            selectedCategory === "success"
                ? "No successful operations available."
                : "No errors recorded for this container.";

        return;
    }

    logOutput.textContent = filteredLogs.join("\n");
    logOutput.scrollTop = logOutput.scrollHeight;
}


// ==========================================
// SERVICE TAB SELECTION
// ==========================================

serviceTabs.addEventListener("click", async event => {
    const button = event.target.closest(".service-tab");

    if (!button || !serviceTabs.contains(button)) {
        return;
    }

    selectedService = button.dataset.service;

    document.querySelectorAll(".service-tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
    });

    await loadSelectedServiceLogs();
});


// ==========================================
// SUCCESS / ERROR FILTERS
// ==========================================

logCategoryTabs.addEventListener("click", event => {
    const button = event.target.closest(".log-category-tab");

    if (!button || !logCategoryTabs.contains(button)) {
        return;
    }

    selectedCategory = button.dataset.category;

    document.querySelectorAll(".log-category-tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
    });

    displaySelectedLogs();
});


// ==========================================
// REFRESH DASHBOARD
// ==========================================

async function refreshDashboard() {
    refreshMonitoring.disabled = true;
    refreshMonitoring.textContent = "Refreshing...";

    try {
        await loadContainerStatus();
        await loadSelectedServiceLogs();

    } finally {
        refreshMonitoring.disabled = false;
        refreshMonitoring.textContent = "Refresh Logs";
    }
}

refreshMonitoring.addEventListener("click", refreshDashboard);


// ==========================================
// ADD CONTAINER MODAL
// ==========================================

function openContainerModal() {
    addContainerForm.reset();

    containerFormMessage.textContent = "";
    containerFormMessage.className = "form-message";

    addContainerModal.classList.remove("hidden");
    dockerContainerName.focus();
}

function closeContainerModalWindow() {
    addContainerModal.classList.add("hidden");
}

addContainerBtn.addEventListener("click", openContainerModal);

closeContainerModal.addEventListener(
    "click",
    closeContainerModalWindow
);

cancelContainerBtn.addEventListener(
    "click",
    closeContainerModalWindow
);

addContainerModal.addEventListener("click", event => {
    if (event.target === addContainerModal) {
        closeContainerModalWindow();
    }
});


// ==========================================
// REGISTER NEW DOCKER CONTAINER
// ==========================================

addContainerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const name = dockerContainerName.value.trim();
    const displayName = containerDisplayName.value.trim();

    if (!name || !displayName) {
        containerFormMessage.textContent =
            "Please enter both container name and display name.";

        containerFormMessage.className = "form-message error";
        return;
    }

    submitContainerBtn.disabled = true;
    submitContainerBtn.textContent = "Adding...";

    containerFormMessage.textContent =
        "Validating Docker container...";

    containerFormMessage.className = "form-message";

    try {
        const response = await fetch(
            `${MONITORING_API}/containers`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name,
                    display_name: displayName
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.detail || "Unable to register container."
            );
        }

        containerFormMessage.textContent = data.message;
        containerFormMessage.className = "form-message success";

        // Reload the container registry
        await loadContainerStatus();

        // Select the newly registered container
        selectedService = name;

        renderServiceTabs();

        // Fetch its logs
        await loadSelectedServiceLogs();

        // Close after successful registration
        setTimeout(() => {
            closeContainerModalWindow();
        }, 800);

    } catch (error) {
        containerFormMessage.textContent = error.message;
        containerFormMessage.className = "form-message error";

    } finally {
        submitContainerBtn.disabled = false;
        submitContainerBtn.textContent = "Add Container";
    }
});


// ==========================================
// INITIALIZE DASHBOARD
// ==========================================

refreshDashboard();

// Automatically refresh every 10 seconds
setInterval(refreshDashboard, 10000);
