// State Management
let db = null;
let activeTab = 'tab-cockpit';
let activeRanking = 'stores'; // 'stores' or 'commissions'

// Chart instances tracker (to destroy before update)
const charts = {
    billingHistory: null,
    hourlyVolume: null,
    weeklyVolume: null,
    paymentType: null,
    paymentFlag: null,
    paymentInstallments: null,
    compareHistory: null
};

// Global Filters State
const filters = {
    search: '',
    store: 'ALL',      // 'ALL' or storeIndex (number)
    period: 'ALL',     // 'ALL' or monthIndex (number)
    product: 'ALL',    // 'ALL' or productIndex (number)
    state: 'ALL',      // 'ALL' or stateIndex (number)
    city: 'ALL'        // 'ALL' or cityIndex (number)
};

// Meta target configuration (R$ 50,000 per store per month)
const MONTHLY_GOAL_PER_STORE = 50000;

// Fetch and load Database
document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    loadDatabase();
});

function initTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn[data-tab]');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            switchTab(tabId);
        });
    });
    
    // Ranking toggle buttons
    document.getElementById('rank-btn-stores').addEventListener('click', (e) => {
        toggleRanking('stores', e.target);
    });
    document.getElementById('rank-btn-comm').addEventListener('click', (e) => {
        toggleRanking('commissions', e.target);
    });

    // Reset filters button
    document.getElementById('btn-reset-filters').addEventListener('click', resetFilters);
}

function switchTab(tabId) {
    activeTab = tabId;
    
    // Update navigation styles
    document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
        if (btn.getAttribute('data-tab') === tabId) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    // Update visibility of content blocks
    document.querySelectorAll('.tab-content').forEach(content => {
        if (content.id === tabId) {
            content.classList.add('active');
        } else {
            content.classList.remove('active');
        }
    });

    // Redraw charts for the active tab (prevents rendering bugs on hidden canvas)
    setTimeout(() => {
        updateChartsForTab();
    }, 50);
}

function toggleRanking(type, element) {
    activeRanking = type;
    document.getElementById('rank-btn-stores').classList.remove('active');
    document.getElementById('rank-btn-comm').classList.remove('active');
    element.classList.add('active');
    renderRankings();
}

async function loadDatabase() {
    try {
        const response = await fetch('data.json');
        db = await response.json();
        
        // Sort months chronologically for select items and timeline calculations
        db.months_sorted = [...db.months].sort();
        
        populateFilters();
        registerFilterEvents();
        updateDashboard();
    } catch (error) {
        console.error('Erro ao carregar o banco de dados:', error);
        alert('Erro ao carregar o banco de dados do Dashboard.');
    }
}

// Populate sidebar filter selectors dynamically
function populateFilters() {
    const filterStore = document.getElementById('filter-store');
    const filterPeriod = document.getElementById('filter-period');
    const filterProduct = document.getElementById('filter-product');
    const filterState = document.getElementById('filter-state');
    const filterCity = document.getElementById('filter-city');

    // Stores
    db.stores.forEach((st, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = st[0];
        filterStore.appendChild(opt);
    });

    // Periods (Months sorted)
    db.months_sorted.forEach(m => {
        const opt = document.createElement('option');
        opt.value = db.months.indexOf(m);
        opt.textContent = formatMonthYear(m);
        filterPeriod.appendChild(opt);
    });

    // Products
    db.products.forEach((p, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = p;
        filterProduct.appendChild(opt);
    });

    // States
    db.states.forEach((s, idx) => {
        if (s !== '-') {
            const opt = document.createElement('option');
            opt.value = idx;
            opt.textContent = s;
            filterState.appendChild(opt);
        }
    });

    // Populate comparison selectors (Tab 3)
    for (let i = 1; i <= 4; i++) {
        const select = document.getElementById(`comp-select-${i}`);
        if (select) {
            db.stores.forEach((st, idx) => {
                const opt = document.createElement('option');
                opt.value = idx;
                opt.textContent = st[0];
                select.appendChild(opt);
            });
            
            // Set defaults to make it look interesting on first load
            if (i <= 2) {
                select.value = i - 1; // Default select first two stores
            }

            select.addEventListener('change', () => updateComparisonColumn(i));
        }
    }
}

function formatMonthYear(ymStr) {
    if (!ymStr || ymStr === '-') return '-';
    const [year, month] = ymStr.split('-');
    const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    return `${monthNames[parseInt(month) - 1]} / ${year}`;
}

// Dynamic filters population based on state/city relationship
function updateCitiesDropdown(stateIdx) {
    const filterCity = document.getElementById('filter-city');
    filterCity.innerHTML = '<option value="ALL">Todas as Cidades</option>';
    
    if (stateIdx === 'ALL') {
        db.cities.forEach((c, idx) => {
            if (c !== '-') {
                const opt = document.createElement('option');
                opt.value = idx;
                opt.textContent = c;
                filterCity.appendChild(opt);
            }
        });
        return;
    }
    
    const stateName = db.states[stateIdx];
    // Find cities belonging to stores in the selected state
    const matchedCities = new Set();
    db.stores.forEach(st => {
        const stState = db.states[st[2]];
        if (stState === stateName) {
            matchedCities.add(st[1]); // city index
        }
    });
    
    matchedCities.forEach(cIdx => {
        const cityName = db.cities[cIdx];
        if (cityName !== '-') {
            const opt = document.createElement('option');
            opt.value = cIdx;
            opt.textContent = cityName;
            filterCity.appendChild(opt);
        }
    });
}

function registerFilterEvents() {
    // Search input
    const storeSearch = document.getElementById('store-search');
    storeSearch.addEventListener('input', (e) => {
        filters.search = e.target.value.toLowerCase();
        // If searching, let's reset select store
        if (filters.search) {
            filters.store = 'ALL';
            document.getElementById('filter-store').value = 'ALL';
        }
        updateDashboard();
    });

    // Store select
    document.getElementById('filter-store').addEventListener('change', (e) => {
        filters.store = e.target.value;
        if (filters.store !== 'ALL') {
            filters.search = '';
            storeSearch.value = '';
        }
        updateDashboard();
    });

    // State select
    document.getElementById('filter-state').addEventListener('change', (e) => {
        filters.state = e.target.value;
        filters.city = 'ALL';
        updateCitiesDropdown(filters.state);
        updateDashboard();
    });

    // City select
    document.getElementById('filter-city').addEventListener('change', (e) => {
        filters.city = e.target.value;
        updateDashboard();
    });

    // Period select
    document.getElementById('filter-period').addEventListener('change', (e) => {
        filters.period = e.target.value;
        updateDashboard();
    });

    // Product select
    document.getElementById('filter-product').addEventListener('change', (e) => {
        filters.product = e.target.value;
        updateDashboard();
    });
}

function resetFilters() {
    filters.search = '';
    filters.store = 'ALL';
    filters.period = 'ALL';
    filters.product = 'ALL';
    filters.state = 'ALL';
    filters.city = 'ALL';

    document.getElementById('store-search').value = '';
    document.getElementById('filter-store').value = 'ALL';
    document.getElementById('filter-period').value = 'ALL';
    document.getElementById('filter-product').value = 'ALL';
    document.getElementById('filter-state').value = 'ALL';
    
    updateCitiesDropdown('ALL');
    document.getElementById('filter-city').value = 'ALL';
    
    updateDashboard();
}

// Core Filtering Pipeline
// Returns filtered array of rows from db.main
function getFilteredMainData() {
    if (!db) return [];
    
    return db.main.filter(row => {
        // [store_idx, month_idx, prod_idx, meio_idx, bandeira_idx, parcelas, faturamento, comissao, transacoes]
        const stIdx = row[0];
        const mIdx = row[1];
        const pIdx = row[2];
        
        const storeInfo = db.stores[stIdx];
        const stName = storeInfo[0].toLowerCase();
        const cityIdx = storeInfo[1];
        const stateIdx = storeInfo[2];
        
        // Search filter
        if (filters.search && !stName.includes(filters.search)) {
            return false;
        }
        
        // Store filter
        if (filters.store !== 'ALL' && parseInt(filters.store) !== stIdx) {
            return false;
        }
        
        // Period filter
        if (filters.period !== 'ALL' && parseInt(filters.period) !== mIdx) {
            return false;
        }
        
        // Product filter
        if (filters.product !== 'ALL' && parseInt(filters.product) !== pIdx) {
            return false;
        }
        
        // State filter
        if (filters.state !== 'ALL' && parseInt(filters.state) !== stateIdx) {
            return false;
        }
        
        // City filter
        if (filters.city !== 'ALL' && parseInt(filters.city) !== cityIdx) {
            return false;
        }
        
        return true;
    });
}

// Core rendering cycle
function updateDashboard() {
    updateFilterSummaryBadge();
    
    // 1. Calculate General statistics
    const filteredRows = getFilteredMainData();
    
    let totalFaturamento = 0;
    let totalComissao = 0;
    let totalVendas = 0;
    
    const activeStoresSet = new Set();
    const activeMonthsSet = new Set();
    
    filteredRows.forEach(row => {
        totalFaturamento += row[6];
        totalComissao += row[7];
        totalVendas += row[8];
        
        activeStoresSet.add(row[0]);
        activeMonthsSet.add(row[1]);
    });
    
    // Populate General KPIs
    document.getElementById('kpi-faturamento').textContent = formatCurrency(totalFaturamento);
    document.getElementById('kpi-comissao').textContent = formatCurrency(totalComissao);
    document.getElementById('kpi-vendas').textContent = formatNumber(totalVendas);
    
    const comissaoPercent = totalFaturamento > 0 ? (totalComissao / totalFaturamento) * 100 : 0;
    document.getElementById('kpi-comissao-percent').textContent = `${comissaoPercent.toFixed(1)}% do Faturamento`;
    
    // Meta Calculation
    // Total stores selected * total months selected * target
    const numStores = activeStoresSet.size || 1;
    const numMonths = activeMonthsSet.size || 1;
    const computedGoal = numStores * numMonths * MONTHLY_GOAL_PER_STORE;
    
    const goalPercentage = computedGoal > 0 ? (totalFaturamento / computedGoal) * 100 : 0;
    document.getElementById('kpi-meta').textContent = `${goalPercentage.toFixed(1)}%`;
    document.getElementById('trend-meta-label').textContent = `Meta: ${formatCurrencyCompact(computedGoal)}`;
    
    const trendMeta = document.getElementById('kpi-meta');
    if (goalPercentage >= 100) {
        trendMeta.style.color = 'var(--color-emerald)';
    } else if (goalPercentage >= 70) {
        trendMeta.style.color = 'var(--color-amber)';
    } else {
        trendMeta.style.color = 'var(--color-rose)';
    }
    
    // 2. Populate Raio-X section
    updateRaioXPanel(activeStoresSet, filteredRows, computedGoal);

    // 3. Render Rankings List
    renderRankings();

    // 4. Trigger charts refresh for active tab
    updateChartsForTab();

    // 5. If we are on Tab 3, update comparison info
    if (activeTab === 'tab-compare') {
        updateAllComparisonColumns();
    }
}

function updateFilterSummaryBadge() {
    const badgeText = document.getElementById('filter-summary-text');
    let summaryParts = [];
    
    if (filters.search) {
        summaryParts.push(`Busca: "${filters.search}"`);
    } else if (filters.store !== 'ALL') {
        summaryParts.push(db.stores[filters.store][0]);
    }
    
    if (filters.period !== 'ALL') {
        summaryParts.push(formatMonthYear(db.months[filters.period]));
    }
    
    if (filters.product !== 'ALL') {
        summaryParts.push(db.products[filters.product]);
    }
    
    if (filters.state !== 'ALL') {
        summaryParts.push(db.states[filters.state]);
    }
    
    if (filters.city !== 'ALL') {
        summaryParts.push(db.cities[filters.city]);
    }
    
    if (summaryParts.length === 0) {
        badgeText.textContent = "Exibindo dados gerais (Consolidado)";
    } else {
        badgeText.textContent = `Filtros: ${summaryParts.join(' | ')}`;
    }
}

function updateRaioXPanel(activeStoresSet, filteredRows, computedGoal) {
    const rxStoreName = document.getElementById('raio-x-store-name');
    const rxLocation = document.getElementById('raio-x-location');
    const rxFaturamento = document.getElementById('rx-faturamento');
    const rxComissao = document.getElementById('rx-comissao');
    const rxTransacoes = document.getElementById('rx-transacoes');
    const rxPercentualMeta = document.getElementById('rx-percentual-meta');
    
    // Case 1: A specific store is selected in the sidebar dropdown or search
    if (filters.store !== 'ALL') {
        const storeIdx = parseInt(filters.store);
        const storeInfo = db.stores[storeIdx];
        rxStoreName.textContent = storeInfo[0];
        rxLocation.textContent = `${db.cities[storeInfo[1]]} - ${db.states[storeInfo[2]]}`;
        
        let storeFat = 0;
        let storeCom = 0;
        let storeTrans = 0;
        let monthsCount = new Set();
        
        filteredRows.forEach(row => {
            if (row[0] === storeIdx) {
                storeFat += row[6];
                storeCom += row[7];
                storeTrans += row[8];
                monthsCount.add(row[1]);
            }
        });
        
        rxFaturamento.textContent = formatCurrency(storeFat);
        rxComissao.textContent = formatCurrency(storeCom);
        rxTransacoes.textContent = formatNumber(storeTrans);
        
        const monthsCountSize = monthsCount.size || 1;
        const storeGoal = MONTHLY_GOAL_PER_STORE * monthsCountSize;
        const storeGoalPercent = storeGoal > 0 ? (storeFat / storeGoal) * 100 : 0;
        
        rxPercentualMeta.textContent = `${storeGoalPercent.toFixed(1)}%`;
        stylePercentageElement(rxPercentualMeta, storeGoalPercent);
        
    } else if (activeStoresSet.size === 1) {
        // Case 2: The filter resulted in exactly one store (e.g. search matched one store or only one store active)
        const storeIdx = Array.from(activeStoresSet)[0];
        const storeInfo = db.stores[storeIdx];
        rxStoreName.textContent = storeInfo[0];
        rxLocation.textContent = `${db.cities[storeInfo[1]]} - ${db.states[storeInfo[2]]}`;
        
        let storeFat = 0;
        let storeCom = 0;
        let storeTrans = 0;
        let monthsCount = new Set();
        
        filteredRows.forEach(row => {
            storeFat += row[6];
            storeCom += row[7];
            storeTrans += row[8];
            monthsCount.add(row[1]);
        });
        
        rxFaturamento.textContent = formatCurrency(storeFat);
        rxComissao.textContent = formatCurrency(storeCom);
        rxTransacoes.textContent = formatNumber(storeTrans);
        
        const monthsCountSize = monthsCount.size || 1;
        const storeGoal = MONTHLY_GOAL_PER_STORE * monthsCountSize;
        const storeGoalPercent = storeGoal > 0 ? (storeFat / storeGoal) * 100 : 0;
        
        rxPercentualMeta.textContent = `${storeGoalPercent.toFixed(1)}%`;
        stylePercentageElement(rxPercentualMeta, storeGoalPercent);
        
    } else {
        // Case 3: Multiple stores active (show consolidated average per store)
        rxStoreName.textContent = "Multi-seleção / Geral";
        rxLocation.textContent = `${activeStoresSet.size} Equipamentos Ativos`;
        
        let totalFat = 0;
        let totalCom = 0;
        let totalTrans = 0;
        let activeMonths = new Set();
        
        filteredRows.forEach(row => {
            totalFat += row[6];
            totalCom += row[7];
            totalTrans += row[8];
            activeMonths.add(row[1]);
        });
        
        const activeMonthsSize = activeMonths.size || 1;
        const activeStoresSize = activeStoresSet.size || 1;
        
        // Show averages
        const avgFat = totalFat / activeStoresSize;
        const avgCom = totalCom / activeStoresSize;
        const avgTrans = totalTrans / activeStoresSize;
        
        rxFaturamento.textContent = `${formatCurrency(avgFat)} (Média)`;
        rxComissao.textContent = `${formatCurrency(avgCom)} (Média)`;
        rxTransacoes.textContent = `${formatNumber(Math.round(avgTrans))} (Média)`;
        
        const combinedGoal = activeMonthsSize * MONTHLY_GOAL_PER_STORE;
        const avgGoalPercent = combinedGoal > 0 ? (avgFat / combinedGoal) * 100 : 0;
        
        rxPercentualMeta.textContent = `${avgGoalPercent.toFixed(1)}%`;
        stylePercentageElement(rxPercentualMeta, avgGoalPercent);
    }
}

function stylePercentageElement(element, pct) {
    if (pct >= 100) {
        element.style.color = 'var(--color-emerald)';
    } else if (pct >= 70) {
        element.style.color = 'var(--color-amber)';
    } else {
        element.style.color = 'var(--color-rose)';
    }
}

// Rankings Rendering Logic
function renderRankings() {
    const container = document.getElementById('rankings-container');
    container.innerHTML = '';
    
    const filteredRows = getFilteredMainData();
    
    // Group by Store index
    const storeStats = {};
    filteredRows.forEach(row => {
        const stIdx = row[0];
        if (!storeStats[stIdx]) {
            storeStats[stIdx] = { fat: 0, comm: 0, count: 0 };
        }
        storeStats[stIdx].fat += row[6];
        storeStats[stIdx].comm += row[7];
        storeStats[stIdx].count += row[8];
    });
    
    // Convert to list
    const statsList = Object.keys(storeStats).map(stIdx => {
        const sId = parseInt(stIdx);
        return {
            id: sId,
            name: db.stores[sId][0],
            city: db.cities[db.stores[sId][1]],
            state: db.states[db.stores[sId][2]],
            fat: storeStats[stIdx].fat,
            comm: storeStats[stIdx].comm,
            count: storeStats[stIdx].count
        };
    });
    
    // Sort
    if (activeRanking === 'stores') {
        statsList.sort((a, b) => b.fat - a.fat);
    } else {
        statsList.sort((a, b) => b.comm - a.comm);
    }
    
    // Take Top 10
    const top10 = statsList.slice(0, 10);
    
    if (top10.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 2rem;">Nenhum dado encontrado</div>';
        return;
    }
    
    top10.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'ranking-item';
        
        let badgeClass = 'other';
        if (index === 0) badgeClass = 'top1';
        else if (index === 1) badgeClass = 'top2';
        else if (index === 2) badgeClass = 'top3';
        
        const rankVal = activeRanking === 'stores' ? item.fat : item.comm;
        
        card.innerHTML = `
            <div class="ranking-left">
                <div class="ranking-badge ${badgeClass}">${index + 1}</div>
                <div>
                    <div class="ranking-name">${item.name}</div>
                    <div class="ranking-subtext">${item.city} - ${item.state}</div>
                </div>
            </div>
            <div class="ranking-value">
                <div>${formatCurrencyCompact(rankVal)}</div>
                <div class="ranking-subtext" style="font-size: 0.65rem;">${item.count} vendas</div>
            </div>
        `;
        
        // Link to other view
        card.addEventListener('click', () => {
            // Set global store filter
            filters.store = item.id;
            document.getElementById('filter-store').value = item.id;
            filters.search = '';
            document.getElementById('store-search').value = '';
            
            // Re-render dashboard
            updateDashboard();
            
            // Visual scroll indicator to Raio X
            document.querySelector('.raio-x-container').scrollIntoView({ behavior: 'smooth' });
        });
        
        container.appendChild(card);
    });
}

// Chart.js global settings for transparent glassmorphism style
const chartGlobals = {
    color: '#a1a1aa',
    font: {
        family: "'Plus Jakarta Sans', sans-serif"
    },
    gridColor: 'rgba(255, 255, 255, 0.05)',
    gridZeroColor: 'rgba(255, 255, 255, 0.1)'
};

function updateChartsForTab() {
    if (!db) return;

    if (activeTab === 'tab-cockpit') {
        renderTab1Charts();
    } else if (activeTab === 'tab-volume') {
        renderTab2Charts();
    } else if (activeTab === 'tab-compare') {
        renderTab3Charts();
    }
}

// TAB 1 CHARTS
function renderTab1Charts() {
    const filteredRows = getFilteredMainData();
    
    // Histórico de Faturamento (Timeline by Month)
    const monthStats = {};
    db.months.forEach(m => {
        monthStats[m] = { fat: 0, comm: 0 };
    });
    
    filteredRows.forEach(row => {
        const ym = db.months[row[1]];
        monthStats[ym].fat += row[6];
        monthStats[ym].comm += row[7];
    });
    
    // Sort months chronologically
    const sortedActiveMonths = db.months_sorted.filter(m => monthStats[m].fat > 0 || monthStats[m].comm > 0);
    // If no months active, fallback to showing all sorted months
    const targetMonths = sortedActiveMonths.length > 0 ? sortedActiveMonths : db.months_sorted;
    
    const fatData = targetMonths.map(m => monthStats[m].fat);
    const commData = targetMonths.map(m => monthStats[m].comm);
    const labels = targetMonths.map(m => formatMonthYear(m));
    
    const ctx = document.getElementById('chart-billing-history').getContext('2d');
    
    if (charts.billingHistory) {
        charts.billingHistory.destroy();
    }
    
    // Create glowing background gradient
    const gradientFat = ctx.createLinearGradient(0, 0, 0, 300);
    gradientFat.addColorStop(0, 'rgba(6, 182, 212, 0.25)');
    gradientFat.addColorStop(1, 'rgba(6, 182, 212, 0.0)');

    const gradientComm = ctx.createLinearGradient(0, 0, 0, 300);
    gradientComm.addColorStop(0, 'rgba(139, 92, 246, 0.25)');
    gradientComm.addColorStop(1, 'rgba(139, 92, 246, 0.0)');
    
    charts.billingHistory = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Faturamento',
                    data: fatData,
                    borderColor: '#06b6d4',
                    borderWidth: 3,
                    pointBackgroundColor: '#06b6d4',
                    pointBorderColor: 'rgba(255,255,255,0.8)',
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    fill: true,
                    backgroundColor: gradientFat,
                    tension: 0.35
                },
                {
                    label: 'Comissão',
                    data: commData,
                    borderColor: '#8b5cf6',
                    borderWidth: 2,
                    borderDash: [5, 5],
                    pointBackgroundColor: '#8b5cf6',
                    pointRadius: 3,
                    fill: true,
                    backgroundColor: gradientComm,
                    tension: 0.35,
                    hidden: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: { color: chartGlobals.color, font: chartGlobals.font }
                },
                tooltip: {
                    backgroundColor: '#09090b',
                    titleColor: '#fff',
                    bodyColor: '#e4e4e7',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            return `${context.dataset.label}: ${formatCurrency(context.raw)}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: chartGlobals.gridColor },
                    ticks: { color: chartGlobals.color, font: chartGlobals.font }
                },
                y: {
                    grid: { color: chartGlobals.gridColor },
                    ticks: {
                        color: chartGlobals.color,
                        font: chartGlobals.font,
                        callback: function(value) { return formatCurrencyCompact(value); }
                    }
                }
            }
        }
    });
}

// TAB 2 CHARTS
function renderTab2Charts() {
    const filteredRows = getFilteredMainData();
    
    // We need to filter and aggregate for payment and hourly breakdowns
    // To filter time aggregates correctly, let's map active store indices and product indices
    const activeStoreIndices = new Set();
    const activeProdIndices = new Set();
    
    filteredRows.forEach(row => {
        activeStoreIndices.add(row[0]);
        activeProdIndices.add(row[2]);
    });
    
    // 1. Hourly & DayOfWeek Volume (aggregated from db.time)
    const hourlyDataMap = Array(24).fill(0);
    const weeklyDataMap = Array(7).fill(0); // 0 = Mon, 6 = Sun in python date weekday
    
    db.time.forEach(row => {
        // [store_idx, prod_idx, hour, day_of_week, faturamento, transacoes]
        const stIdx = row[0];
        const pIdx = row[1];
        
        // Filter store
        if (filters.store !== 'ALL' && parseInt(filters.store) !== stIdx) return;
        if (filters.search && !db.stores[stIdx][0].toLowerCase().includes(filters.search)) return;
        
        // Filter state/city (stores bounds)
        if (filters.state !== 'ALL' && db.stores[stIdx][2] !== parseInt(filters.state)) return;
        if (filters.city !== 'ALL' && db.stores[stIdx][1] !== parseInt(filters.city)) return;
        
        // Filter product
        if (filters.product !== 'ALL' && parseInt(filters.product) !== pIdx) return;
        
        // If filters pass, accumulate
        hourlyDataMap[row[2]] += row[4];
        weeklyDataMap[row[3]] += row[4];
    });
    
    // RENDER HOURLY
    const ctxHr = document.getElementById('chart-hourly-volume').getContext('2d');
    if (charts.hourlyVolume) charts.hourlyVolume.destroy();
    
    const gradHr = ctxHr.createLinearGradient(0, 0, 0, 300);
    gradHr.addColorStop(0, 'rgba(6, 182, 212, 0.2)');
    gradHr.addColorStop(1, 'rgba(6, 182, 212, 0.0)');
    
    charts.hourlyVolume = new Chart(ctxHr, {
        type: 'line',
        data: {
            labels: Array.from({length: 24}, (_, i) => `${String(i).padStart(2, '0')}:00`),
            datasets: [{
                label: 'Faturamento',
                data: hourlyDataMap,
                borderColor: '#06b6d4',
                borderWidth: 3,
                backgroundColor: gradHr,
                fill: true,
                tension: 0.4,
                pointRadius: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) { return `Total: ${formatCurrency(context.raw)}`; }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: chartGlobals.gridColor },
                    ticks: { color: chartGlobals.color }
                },
                y: {
                    grid: { color: chartGlobals.gridColor },
                    ticks: {
                        color: chartGlobals.color,
                        callback: function(v) { return formatCurrencyCompact(v); }
                    }
                }
            }
        }
    });

    // RENDER WEEKLY
    // Convert weekday indices to Portuguese names (Mon=0 -> Seg, Sun=6 -> Dom)
    const weekLabels = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
    const ctxWk = document.getElementById('chart-weekly-volume').getContext('2d');
    if (charts.weeklyVolume) charts.weeklyVolume.destroy();
    
    charts.weeklyVolume = new Chart(ctxWk, {
        type: 'bar',
        data: {
            labels: weekLabels,
            datasets: [{
                label: 'Faturamento',
                data: weeklyDataMap,
                backgroundColor: 'rgba(139, 92, 246, 0.65)',
                borderColor: '#8b5cf6',
                borderWidth: 1.5,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function(context) { return `Total: ${formatCurrency(context.raw)}`; }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: chartGlobals.color }
                },
                y: {
                    grid: { color: chartGlobals.gridColor },
                    ticks: {
                        color: chartGlobals.color,
                        callback: function(v) { return formatCurrencyCompact(v); }
                    }
                }
            }
        }
    });

    // 2. Payments Breakdowns (Type, Brands, Installments from filteredRows)
    const typeStats = {};
    const flagStats = {};
    const installmentStats = {};
    
    filteredRows.forEach(row => {
        // [store_idx, month_idx, prod_idx, meio_idx, bandeira_idx, parcelas, faturamento, comissao, transacoes]
        const mName = db.meios[row[3]];
        const fName = db.bandeiras[row[4]];
        const parcVal = row[5];
        const fat = row[6];
        
        typeStats[mName] = (typeStats[mName] || 0) + fat;
        flagStats[fName] = (flagStats[fName] || 0) + fat;
        installmentStats[parcVal] = (installmentStats[parcVal] || 0) + fat;
    });

    // RENDER SALE TYPE DONUT
    const ctxType = document.getElementById('chart-payment-type').getContext('2d');
    if (charts.paymentType) charts.paymentType.destroy();
    charts.paymentType = new Chart(ctxType, {
        type: 'doughnut',
        data: {
            labels: Object.keys(typeStats),
            datasets: [{
                data: Object.values(typeStats),
                backgroundColor: ['#06b6d4', '#8b5cf6', '#d946ef', '#10b981', '#f59e0b'],
                borderWidth: 2,
                borderColor: '#09090b'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: chartGlobals.color, boxWidth: 12 } }
            }
        }
    });

    // RENDER BANDEIRAS DONUT
    const ctxFlag = document.getElementById('chart-payment-flag').getContext('2d');
    if (charts.paymentFlag) charts.paymentFlag.destroy();
    charts.paymentFlag = new Chart(ctxFlag, {
        type: 'doughnut',
        data: {
            labels: Object.keys(flagStats),
            datasets: [{
                data: Object.values(flagStats),
                backgroundColor: ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#d946ef', '#06b6d4', '#6366f1', '#14b8a6', '#f43f5e', '#a855f7', '#64748b'],
                borderWidth: 2,
                borderColor: '#09090b'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { color: chartGlobals.color, boxWidth: 10, font: { size: 9 } } }
            }
        }
    });

    // RENDER INSTALLMENTS BAR
    const instSortedKeys = Object.keys(installmentStats).sort((a,b) => parseInt(a) - parseInt(b));
    const instSortedVals = instSortedKeys.map(k => installmentStats[k]);
    
    const ctxInst = document.getElementById('chart-payment-installments').getContext('2d');
    if (charts.paymentInstallments) charts.paymentInstallments.destroy();
    charts.paymentInstallments = new Chart(ctxInst, {
        type: 'bar',
        data: {
            labels: instSortedKeys.map(k => `${k}x`),
            datasets: [{
                label: 'Faturamento',
                data: instSortedVals,
                backgroundColor: 'rgba(217, 70, 239, 0.65)',
                borderColor: '#d946ef',
                borderWidth: 1.5,
                borderRadius: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { ticks: { color: chartGlobals.color }, grid: { display: false } },
                y: { grid: { color: chartGlobals.gridColor }, ticks: { color: chartGlobals.color, callback: v => formatCurrencyCompact(v) } }
            }
        }
    });
}

// TAB 3 CHARTS & LOGIC (COMPARATIVO)
function updateAllComparisonColumns() {
    for (let i = 1; i <= 4; i++) {
        updateComparisonColumn(i);
    }
    renderComparisonHistoryChart();
}

function updateComparisonColumn(colIdx) {
    const select = document.getElementById(`comp-select-${colIdx}`);
    const colDiv = document.getElementById(`comp-col-${colIdx}`);
    const valFat = document.getElementById(`comp-val-faturamento-${colIdx}`);
    const valCom = document.getElementById(`comp-val-comissao-${colIdx}`);
    const valTicket = document.getElementById(`comp-val-ticket-${colIdx}`);
    const mixBar = document.getElementById(`comp-mix-bar-${colIdx}`);
    
    if (!select || select.value === 'NONE') {
        colDiv.classList.remove('active');
        valFat.textContent = '-';
        valCom.textContent = '-';
        valTicket.textContent = '-';
        mixBar.innerHTML = '';
        return;
    }
    
    colDiv.classList.add('active');
    const storeIdx = parseInt(select.value);
    
    // Calculate stats for this store (independent of global filters, EXCEPT product/period filters if user expects)
    // To make it a pure store comparison, we only apply state/city bounds but allow comparing across months.
    // Let's calculate based on overall store data.
    let totalFat = 0;
    let totalCom = 0;
    let totalTrans = 0;
    const prodShare = Array(5).fill(0); // TOTENS, SMART, CONSIGNADO, PIX, PAY
    
    db.main.forEach(row => {
        if (row[0] === storeIdx) {
            totalFat += row[6];
            totalCom += row[7];
            totalTrans += row[8];
            prodShare[row[2]] += row[6]; // accumulate faturamento per product
        }
    });
    
    valFat.textContent = formatCurrencyCompact(totalFat);
    valCom.textContent = formatCurrencyCompact(totalCom);
    
    const avgTicket = totalTrans > 0 ? (totalFat / totalTrans) : 0;
    valTicket.textContent = formatCurrency(avgTicket);
    
    // Mix bar creation
    mixBar.innerHTML = '';
    const totalProdFat = prodShare.reduce((a, b) => a + b, 0);
    if (totalProdFat > 0) {
        const prodClasses = ['totens', 'smart', 'consignado', 'pix', 'pay'];
        prodShare.forEach((val, idx) => {
            const pct = (val / totalProdFat) * 100;
            if (pct > 0) {
                const segment = document.createElement('div');
                segment.className = `prod-segment ${prodClasses[idx]}`;
                segment.style.width = `${pct}%`;
                segment.title = `${db.products[idx]}: ${pct.toFixed(1)}%`;
                mixBar.appendChild(segment);
            }
        });
    }
}

function renderComparisonHistoryChart() {
    const selectedStores = [];
    for (let i = 1; i <= 4; i++) {
        const select = document.getElementById(`comp-select-${i}`);
        if (select && select.value !== 'NONE') {
            selectedStores.push({
                idx: parseInt(select.value),
                name: db.stores[parseInt(select.value)][0],
                colIdx: i
            });
        }
    }

    const ctx = document.getElementById('chart-compare-history').getContext('2d');
    if (charts.compareHistory) charts.compareHistory.destroy();

    if (selectedStores.length === 0) {
        // Clear canvas
        return;
    }

    // Build timeline for each selected store
    // Sort months chronologically
    const targetMonths = db.months_sorted;
    const colors = ['#06b6d4', '#8b5cf6', '#d946ef', '#f59e0b'];
    
    const datasets = selectedStores.map((st, colorIdx) => {
        const storeMonthStats = Array(targetMonths.length).fill(0);
        
        db.main.forEach(row => {
            if (row[0] === st.idx) {
                const mIdx = row[1];
                const ym = db.months[mIdx];
                const targetIdx = targetMonths.indexOf(ym);
                if (targetIdx !== -1) {
                    storeMonthStats[targetIdx] += row[6];
                }
            }
        });

        return {
            label: st.name,
            data: storeMonthStats,
            borderColor: colors[colorIdx],
            borderWidth: 2.5,
            pointRadius: 2,
            tension: 0.3,
            fill: false
        };
    });

    charts.compareHistory = new Chart(ctx, {
        type: 'line',
        data: {
            labels: targetMonths.map(m => formatMonthYear(m)),
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: chartGlobals.color } }
            },
            scales: {
                x: { grid: { color: chartGlobals.gridColor }, ticks: { color: chartGlobals.color } },
                y: { grid: { color: chartGlobals.gridColor }, ticks: { color: chartGlobals.color, callback: v => formatCurrencyCompact(v) } }
            }
        }
    });
}

function renderTab3Charts() {
    renderComparisonHistoryChart();
}

// Global Formatting Utilities
function formatCurrency(val) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
}

function formatCurrencyCompact(val) {
    if (val >= 1000000) {
        return `R$ ${(val / 1000000).toFixed(1)}M`;
    }
    if (val >= 1000) {
        return `R$ ${(val / 1000).toFixed(1)}k`;
    }
    return formatCurrency(val);
}

function formatNumber(val) {
    return new Intl.NumberFormat('pt-BR').format(val);
}
