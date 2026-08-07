// === Security Standards DB — App Logic ===

let controls = [];
let fuse = null;
let activeFilters = { standard: '', family: '' };
let selectedControl = null;

// DOM refs
const searchInput = document.getElementById('search-input');
const clearBtn = document.getElementById('clear-search');
const filterStandard = document.getElementById('filter-standard');
const filterFamily = document.getElementById('filter-family');
const toggleEnh = document.getElementById('toggle-enhancements');
const resultsList = document.getElementById('results-list');
const emptyState = document.getElementById('empty-state');
const resultCount = document.getElementById('result-count');
const detailPanel = document.getElementById('detail-panel');
const detailContent = document.getElementById('detail-content');
const closeDetail = document.getElementById('close-detail');
const controlCount = document.getElementById('control-count');
const totalControls = document.getElementById('total-controls');

// Quick filter pills & toolbar
const quickFilters = document.getElementById('quick-filters');
const resultsToolbar = document.getElementById('results-toolbar');
const toolbarCount = document.getElementById('toolbar-count');
const selectionBar = document.getElementById('selection-bar');
const selectionCount = document.getElementById('selection-count');

// Selection state
const selectedControls = new Set();
let currentResults = [];

// Backdrop
const backdrop = document.createElement('div');
backdrop.className = 'backdrop';
document.body.appendChild(backdrop);

// === Load Data ===
async function loadData() {
    try {
        const resp = await fetch('data/web-data.json');
        const data = await resp.json();
        controls = data.controls;
        
        // Init Fuse
        fuse = new Fuse(controls, {
            keys: [
                { name: 'control_id', weight: 3 },
                { name: 'title', weight: 2.5 },
                { name: 'family', weight: 1.5 },
                { name: 'statement', weight: 1 },
                { name: 'guidance', weight: 0.8 },
                { name: 'standard_name', weight: 0.5 }
            ],
            threshold: 0.4,
            distance: 100,
            includeScore: true,
            minMatchCharLength: 2,
            useExtendedSearch: true
        });
        
        // Populate filters
        populateFilters(data);
        
        // Update counters
        controlCount.textContent = `${data.total_controls.toLocaleString()} controls`;
        totalControls.textContent = data.total_controls.toLocaleString() + '+';
        
        // Initial render
        renderResults(controls);
        
    } catch (err) {
        console.error('Failed to load data:', err);
        resultsList.innerHTML = '<div class="loading">Failed to load data. Check console.</div>';
    }
}

function populateFilters(data) {
    // Standards
    const standards = [...new Set(data.controls.map(c => c.standard_name))].sort();
    standards.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s;
        filterStandard.appendChild(opt);
    });
    
    // Families
    const families = [...new Set(data.controls.map(c => c.family))].sort();
    families.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f;
        opt.textContent = f;
        filterFamily.appendChild(opt);
    });
}

// === DeepSeek AI Intro (via Railway Proxy) ===
const PROXY_URL = 'https://security-standards-db-production.up.railway.app';  // Railway: uvicorn server:app --reload --port 8000
// const PROXY_URL = 'https://XXXX.up.railway.app';  // Production (nach Railway-Deploy eintragen)
let aiRequestId = 0;

const aiIntro = document.getElementById('ai-intro');
const aiIntroContent = document.getElementById('ai-intro-content');
const aiIntroTitle = document.getElementById('ai-intro-title');
const aiIntroLoading = document.getElementById('ai-intro-loading');

function mdToHtml(md) {
    // Simple markdown → HTML for DeepSeek output
    let html = md
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Tables — must run before line-break conversion
    html = html.replace(/(?:^\|.+\|[\t ]*\n?)+/gm, function(match) {
        const lines = match.trim().split('\n');
        let tableHtml = '<table><thead>';
        let inHeader = true;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            // Skip separator rows like |---|---| or |:---:| etc.
            if (/^\|[-:\s|]+\|$/.test(line)) {
                tableHtml += '</thead><tbody>';
                inHeader = false;
                continue;
            }
            const cells = line.split('|').slice(1, -1).map(c => c.trim());
            const tag = inHeader ? 'th' : 'td';
            tableHtml += '<tr>' + cells.map(c => `<${tag}>${c}</${tag}>`).join('') + '</tr>';
        }
        tableHtml += '</tbody></table>';
        return tableHtml + '\n\n';
    });

    // Headings
    html = html
        .replace(/^### (.+)$/gm, '<h3>$1</h3>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        // Bold
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        // Inline code
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        // Horizontal rules
        .replace(/^---$/gm, '<hr>')
        // Line breaks (double newline = paragraph)
        .replace(/\n\n/g, '</p><p>')
        .replace(/\n/g, '<br>');

    // Wrap in paragraphs
    html = html.replace(/<h[23]>/, '</p>$&');
    html = '<p>' + html + '</p>';

    // Clean up empty paragraphs
    html = html.replace(/<p>\s*<\/p>/g, '').replace(/<p><br>/g, '<p>');

    return html;
}

async function fetchDeepSeekIntro(query, results) {
    const reqId = ++aiRequestId;

    // Show loading
    aiIntro.style.display = 'block';
    aiIntroLoading.style.display = 'flex';
    aiIntroContent.innerHTML = '';
    aiIntroTitle.textContent = `zu "${query}"`;

    try {
        const resp = await fetch(`${PROXY_URL}/api/ai-intro`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: query,
                results: results.slice(0, 15)
            })
        });

        if (reqId !== aiRequestId) return; // stale request

        if (!resp.ok) {
            throw new Error(`Proxy error: ${resp.status}`);
        }

        const data = await resp.json();
        if (data.content) {
            aiIntroContent.innerHTML = mdToHtml(data.content);
            aiIntroLoading.style.display = 'none';
        } else {
            throw new Error('No content in response');
        }
    } catch (err) {
        if (reqId !== aiRequestId) return;
        console.warn('DeepSeek AI intro failed:', err.message);
        aiIntro.style.display = 'none';
    }
}
// === German→English Query Expansion ===
// When a German cybersecurity term is detected in the query, Fuse.js also
// searches for the English equivalents (OR logic via extended search).
const SYNONYM_MAP = {
    'berechtigung': ['access control', 'authorization', 'IAM', 'RBAC', 'least privilege', 'account management', 'identity', 'permission'],
    'zugriff': ['access control', 'authorization', 'IAM', 'RBAC', 'least privilege', 'account management', 'identity', 'permission'],
    'firewall': ['network security', 'boundary protection', 'packet filter', 'proxy', 'WAF', 'DMZ', 'next-generation firewall'],
    'sdlc': ['software development', 'secure coding', 'devsecops', 'SSDF', 'SAMM', 'SDL'],
    'entwicklung': ['software development', 'secure coding', 'devsecops', 'SSDF', 'SAMM'],
    'verschlüsselung': ['encryption', 'cryptography', 'TLS', 'SSL', 'PKI', 'key management', 'cipher', 'AES', 'RSA'],
    'kryptographie': ['encryption', 'cryptography', 'TLS', 'SSL', 'PKI', 'key management', 'cipher', 'AES', 'RSA'],
    'schwachstelle': ['vulnerability', 'CVE', 'CVSS', 'patch management', 'remediation', 'flaw', 'patching'],
    'backup': ['restore', 'recovery', 'RPO', 'RTO', 'disaster recovery', 'BCM', 'contingency', 'datensicherung'],
    'logging': ['audit', 'SIEM', 'monitoring', 'event log', 'audit trail', 'protokollierung'],
    'schulung': ['training', 'awareness', 'education', 'phishing', 'security awareness', 'sensibilisierung'],
    'notfall': ['incident response', 'disaster recovery', 'BCP', 'contingency', 'emergency', 'BCM'],
    'risiko': ['risk assessment', 'risk management', 'threat', 'impact', 'likelihood', 'risk analysis'],
    'netzwerk': ['network', 'segmentation', 'DMZ', 'VPN', 'firewall', 'microsegmentation', 'network security'],
    'cloud': ['SaaS', 'PaaS', 'IaaS', 'cloud security', 'shared responsibility', 'CASB', 'cloud native'],
    'mobil': ['mobile device', 'BYOD', 'MDM', 'smartphone', 'tablet', 'mobile security'],
    'datenschutz': ['privacy', 'GDPR', 'DSGVO', 'PII', 'personal data', 'data protection', 'privacy by design'],
    'identität': ['identity', 'authentication', 'MFA', 'SSO', 'biometrics', 'password', 'multi-factor'],
    'passwort': ['password', 'authentication', 'MFA', 'credential', 'passkey', 'passwordless'],
    'lieferant': ['supply chain', 'vendor', 'third party', 'procurement', 'outsourcing'],
    'awareness': ['training', 'phishing', 'education', 'security culture', 'human factor'],
    'richtlinie': ['policy', 'standard', 'framework', 'guideline', 'procedure', 'governance'],
    'segmentierung': ['segmentation', 'microsegmentation', 'DMZ', 'network segmentation', 'zone'],
    'monitoring': ['SIEM', 'continuous monitoring', 'detection', 'alerting', 'SOC', 'logging'],
    'penetration': ['penetration test', 'pentest', 'ethical hacking', 'vulnerability assessment', 'red team'],
    'zertifikat': ['certificate', 'PKI', 'X.509', 'TLS', 'SSL', 'digital signature', 'CA'],
};

function expandQuery(query, limit = Infinity) {
    const lower = query.toLowerCase();
    const parts = [query.replace(/\|/g, '\\|')]; // escape literal pipes

    // Collect all matching English keywords
    let expanded = [];
    for (const [de, enList] of Object.entries(SYNONYM_MAP)) {
        if (lower.includes(de)) {
            for (const en of enList) {
                expanded.push(en);
            }
        }
    }

    // Take only the most relevant (first N)
    if (expanded.length > limit) {
        expanded = expanded.slice(0, limit);
    }

    for (const en of expanded) {
        parts.push(en);
    }

    return parts.join(' | ');
}

// Cache for per-standard Fuse instances (avoids rebuilding index on every keystroke)
const fuseCache = new Map();

function getScopedFuse(pool, cacheKey) {
    if (fuseCache.has(cacheKey)) return fuseCache.get(cacheKey);
    const scopedFuse = new Fuse(pool, {
        keys: [
            { name: 'control_id', weight: 3 },
            { name: 'title', weight: 2.5 },
            { name: 'family', weight: 1.5 },
            { name: 'statement', weight: 1 },
            { name: 'guidance', weight: 0.8 },
            { name: 'standard_name', weight: 0.5 }
        ],
        threshold: 0.4,
        distance: 100,
        includeScore: true,
        minMatchCharLength: 2,
        useExtendedSearch: true
    });
    fuseCache.set(cacheKey, scopedFuse);
    return scopedFuse;
}

function doSearch() {
    const query = searchInput.value.trim();
    const showEnh = toggleEnh.checked;

    let pool = controls;

    // Pre-filter: enhancements (cheap, reduces dataset)
    if (!showEnh) {
        pool = pool.filter(c => !c.is_enhancement);
    }

    // Pre-filter: family
    if (activeFilters.family) {
        pool = pool.filter(c => c.family === activeFilters.family);
    }

    // Determine Fuse instance: scoped to standard if filter active
    const cacheKey = activeFilters.standard || '__all__';
    let searchPool = activeFilters.standard
        ? pool.filter(c => c.standard_name === activeFilters.standard)
        : pool;
    const searchFuse = getScopedFuse(searchPool, cacheKey);

    // Search
    if (query.length > 0) {
        // Phase 1: Original query only (no expansion)
        let fuseResults = searchFuse.search(query);

        // Phase 2: If < 5 results, expand with English keywords (max 5)
        if (fuseResults.length < 5) {
            const expanded = expandQuery(query, 5);
            if (expanded !== query) {
                const expandedResults = searchFuse.search(expanded);
                // Merge, prioritizing original hits
                const seen = new Set(fuseResults.map(r => r.item.id));
                for (const r of expandedResults) {
                    if (!seen.has(r.item.id)) {
                        fuseResults.push(r);
                        seen.add(r.item.id);
                    }
                }
            }
        }

        // Build final result set from fuse matches, re-applying filters
        const fuseIds = new Set(fuseResults.map(r => r.item.id));
        const results = pool.filter(c => fuseIds.has(c.id));

        // Sort by fuse score
        const scoreMap = {};
        fuseResults.forEach(r => { scoreMap[r.item.id] = r.score; });
        results.sort((a, b) => (scoreMap[a.id] || 999) - (scoreMap[b.id] || 999));

        renderResults(results);

        // Fetch DeepSeek AI intro (only for meaningful queries)
        if (query.length >= 3 && results.length >= 3) {
            fetchDeepSeekIntro(query, results);
        } else {
            aiIntro.style.display = 'none';
        }
    } else {
        // No query: show all controls matching filters
        let results = activeFilters.standard
            ? pool.filter(c => c.standard_name === activeFilters.standard)
            : pool;
        renderResults(results.slice(0, 200));
        aiIntro.style.display = 'none';
    }

    // Toggle clear button
    clearBtn.classList.toggle('visible', query.length > 0);
}

// Clear fuse cache when standard filter changes (next search rebuilds)
filterStandard.addEventListener('change', () => {
    activeFilters.standard = filterStandard.value;
    fuseCache.clear();
    doSearch();
});

// === Quick Filter Pills ===
function renderQuickFilters(results) {
    const counts = {};
    for (const c of results) {
        counts[c.standard_name] = (counts[c.standard_name] || 0) + 1;
    }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (top.length <= 1) { quickFilters.style.display = 'none'; return; }

    const activeStd = activeFilters.standard;
    let html = '';
    if (activeStd) {
        html += `<span class="pill pill-active" data-std="">✕ ${activeStd} (${counts[activeStd] || 0})</span>`;
    }
    for (const [std, n] of top) {
        if (std === activeStd) continue;
        html += `<span class="pill" data-std="${escapeHtml(std)}">${escapeHtml(std)} <small>(${n})</small></span>`;
    }
    quickFilters.innerHTML = html;
    quickFilters.style.display = 'flex';

    quickFilters.querySelectorAll('.pill').forEach(pill => {
        pill.addEventListener('click', () => {
            const std = pill.dataset.std;
            if (std === '') {
                filterStandard.value = '';
                activeFilters.standard = '';
            } else {
                filterStandard.value = std;
                activeFilters.standard = std;
            }
            fuseCache.clear();
            selectedControls.clear();
            doSearch();
        });
    });
}

// === Export Functions ===
function exportCSV(results) {
    const rows = [['Standard', 'Control ID', 'Title', 'Family', 'Statement']];
    for (const c of results) {
        rows.push([c.standard_name, c.control_id, c.title, c.family, (c.statement || '').replace(/\n/g, ' ')]);
    }
    const csv = rows.map(r => r.map(f => '"' + f.replace(/"/g, '""') + '"').join(',')).join('\n');
    downloadFile(csv, 'security-controls.csv', 'text/csv');
}

function exportJSON(results) {
    const out = results.map(c => ({
        standard: c.standard_name,
        control_id: c.control_id,
        title: c.title,
        family: c.family,
        statement: c.statement || '',
        guidance: c.guidance || ''
    }));
    downloadFile(JSON.stringify(out, null, 2), 'security-controls.json', 'application/json');
}

function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// === Selection Logic ===
function toggleSelect(id) {
    if (selectedControls.has(id)) {
        selectedControls.delete(id);
    } else {
        selectedControls.add(id);
    }
    updateSelectionBar();
}

function updateSelectionBar() {
    if (selectedControls.size === 0) {
        selectionBar.style.display = 'none';
    } else {
        selectionBar.style.display = 'flex';
        selectionCount.textContent = `✅ ${selectedControls.size} Control${selectedControls.size !== 1 ? 's' : ''} ausgewählt`;
    }
    // Update checkboxes visually
    document.querySelectorAll('.select-checkbox').forEach(cb => {
        cb.checked = selectedControls.has(cb.dataset.id);
    });
}

function getSelectedResults() {
    return currentResults.filter(c => selectedControls.has(c.id));
}

function copySelected() {
    const sel = getSelectedResults();
    const text = sel.map(c =>
        `${c.standard_name} | ${c.control_id}: ${c.title}\n${(c.statement || '').substring(0, 300)}\n`
    ).join('\n---\n\n');
    navigator.clipboard.writeText(text).then(() => {
        const btn = document.getElementById('btn-copy-sel');
        btn.textContent = '✓ Kopiert!';
        setTimeout(() => { btn.textContent = '📋 Kopieren'; }, 2000);
    });
}

function renderResults(results) {
    currentResults = results; // Store for selection/export

    if (results.length === 0) {
        resultsList.innerHTML = '';
        emptyState.innerHTML = `<div class="empty-icon">🔍</div><h2>No Results</h2><p>Try a different search term or adjust your filters.</p>`;
        emptyState.style.display = 'block';
        resultCount.textContent = '0 results';
        resultsToolbar.style.display = 'none';
        quickFilters.style.display = 'none';
        return;
    }

    emptyState.style.display = 'none';
    resultCount.textContent = `${results.length.toLocaleString()} result${results.length !== 1 ? 's' : ''}`;
    resultsToolbar.style.display = 'flex';
    toolbarCount.textContent = `📊 ${results.length.toLocaleString()} result${results.length !== 1 ? 's' : ''}`;

    // Quick filter pills
    renderQuickFilters(results);

    const html = results.slice(0, 200).map(ctrl => {
        const checked = selectedControls.has(ctrl.id) ? 'checked' : '';
        const stdClass = ctrl.standard.replace(/\s+/g, '-').toLowerCase();
        const excerpt = ctrl.statement_short || ctrl.guidance_short || '';
        const isEnh = ctrl.is_enhancement ? ' • Enhancement' : '';
        
        return `
            <div class="result-card" data-id="${ctrl.id}" onclick="openDetail('${ctrl.id}')">
                <div class="card-select" onclick="event.stopPropagation()">
                    <input type="checkbox" class="select-checkbox" data-id="${ctrl.id}" ${checked} onchange="toggleSelect('${ctrl.id}')" title="Control auswählen">
                </div>
                <span class="card-id ${stdClass}">${ctrl.control_id}</span>
                <div class="card-body">
                    <div class="card-title">${escapeHtml(ctrl.title)}${isEnh}</div>
                    <div class="card-excerpt">${escapeHtml(excerpt)}</div>
                    <div class="card-meta">
                        <span class="card-tag">${escapeHtml(ctrl.standard_name)}</span>
                        <span class="card-tag">${escapeHtml(ctrl.family)}</span>
                    </div>
                </div>
                <span class="card-arrow">→</span>
            </div>
        `;
    }).join('');
    
    if (results.length > 200) {
        resultsList.innerHTML = html + `<div class="loading"><p>Showing 200 of ${results.length.toLocaleString()} results. Refine your search for more.</p></div>`;
    } else {
        resultsList.innerHTML = html;
    }
}

// === Detail Panel ===
function openDetail(id) {
    const ctrl = controls.find(c => c.id === id);
    if (!ctrl) return;
    selectedControl = ctrl;
    
    const stdClass = ctrl.standard.replace(/\s+/g, '-').toLowerCase();
    
    detailContent.innerHTML = `
        <span class="detail-id card-id ${stdClass}">${ctrl.control_id}</span>
        <div class="detail-standard">${escapeHtml(ctrl.standard_name)}${ctrl.is_enhancement ? ' — Enhancement' + (ctrl.parent_control ? ' of ' + ctrl.parent_control : '') : ''}</div>
        <h2 class="detail-title">${escapeHtml(ctrl.title)}</h2>
        <div class="detail-family">📂 ${escapeHtml(ctrl.family)}</div>
        
        ${ctrl.statement ? `
        <div class="detail-section">
            <h3>📋 Statement</h3>
            <button class="copy-btn" onclick="copyToClipboard('${escapeAttr(ctrl.statement)}', this)">📋 Copy</button>
            <div class="content-text">${escapeHtml(ctrl.statement)}</div>
        </div>
        ` : ''}
        
        ${ctrl.guidance ? `
        <div class="detail-section">
            <h3>💡 Guidance</h3>
            <button class="copy-btn" onclick="copyToClipboard('${escapeAttr(ctrl.guidance)}', this)">📋 Copy</button>
            <div class="content-text">${escapeHtml(ctrl.guidance)}</div>
        </div>
        ` : ''}
        
        <div class="detail-section">
            <h3>🔗 Mappings</h3>
            <div class="content-text" style="color: var(--text-muted); font-style: italic;">
                Cross-reference mappings coming soon. This control maps to equivalent controls in other standards.
            </div>
        </div>
    `;
    
    detailPanel.classList.add('open');
    backdrop.classList.add('visible');
    
    // Highlight the card
    document.querySelectorAll('.result-card').forEach(c => c.classList.remove('active'));
    const card = document.querySelector(`.result-card[data-id="${id}"]`);
    if (card) {
        card.classList.add('active');
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function closeDetailPanel() {
    detailPanel.classList.remove('open');
    backdrop.classList.remove('visible');
    selectedControl = null;
    document.querySelectorAll('.result-card').forEach(c => c.classList.remove('active'));
}

// === Copy to Clipboard ===
function copyToClipboard(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
        btn.textContent = '✓ Copied!';
        btn.classList.add('copied');
        setTimeout(() => {
            btn.textContent = '📋 Copy';
            btn.classList.remove('copied');
        }, 2000);
    });
}

// === Event Listeners ===
searchInput.addEventListener('input', debounce(doSearch, 150));

clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchInput.focus();
    aiIntro.style.display = 'none';
    doSearch();
});

filterFamily.addEventListener('change', () => {
    activeFilters.family = filterFamily.value;
    doSearch();
});

toggleEnh.addEventListener('change', doSearch);

closeDetail.addEventListener('click', closeDetailPanel);
backdrop.addEventListener('click', closeDetailPanel);

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (detailPanel.classList.contains('open')) {
            closeDetailPanel();
        } else {
            searchInput.value = '';
            searchInput.focus();
            doSearch();
        }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInput.focus();
    }
});

// Quick links
document.querySelectorAll('.quick-link').forEach(link => {
    link.addEventListener('click', () => {
        searchInput.value = link.dataset.search;
        searchInput.focus();
        doSearch();
    });
});

// === Utilities ===
function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function escapeAttr(str) {
    if (!str) return '';
    return str.replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/\n/g, '\\n');
}

function debounce(fn, delay) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

// ═══════════════════════════════════════════════════════════════
// View Switching
// ═══════════════════════════════════════════════════════════════
let currentView = 'list';

function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.view-tab').forEach(t => t.classList.toggle('active', t.dataset.view === viewName));
    document.querySelectorAll('.view-panel').forEach(p => p.style.display = 'none');
    const panel = document.getElementById('view-' + viewName);
    if (panel) panel.style.display = 'block';

    const isList = viewName === 'list';
    resultsToolbar.style.display = isList ? 'flex' : 'none';
    quickFilters.style.display = isList ? 'flex' : 'none';
    selectionBar.style.display = 'none';

    if (viewName === 'browser') initBrowser();
    if (viewName === 'matrix') initMatrix();
    if (viewName === 'compare') initCompare();
}

document.querySelectorAll('.view-tab').forEach(tab => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
});

// ═══════════════════════════════════════════════════════════════
// VIEW: Standards Browser (Tree)
// ═══════════════════════════════════════════════════════════════
let browserLoaded = false;

function initBrowser() {
    if (browserLoaded) return;
    browserLoaded = true;

    const sel = document.getElementById('browser-standard');
    const standards = [...new Set(controls.map(c => c.standard_name))].sort();
    standards.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s; opt.textContent = `${s} (${controls.filter(c => c.standard_name === s).length})`;
        sel.appendChild(opt);
    });

    sel.addEventListener('change', () => renderBrowserTree(sel.value));
    if (standards.length > 0) {
        sel.value = standards[0];
        renderBrowserTree(standards[0]);
    }
}

function renderBrowserTree(standardName) {
    const stdControls = controls.filter(c => c.standard_name === standardName && !c.is_enhancement);
    const byFamily = {};
    stdControls.forEach(c => {
        const fam = c.family || 'Other';
        if (!byFamily[fam]) byFamily[fam] = [];
        byFamily[fam].push(c);
    });

    let html = '';
    const sortedFamilies = Object.keys(byFamily).sort();
    sortedFamilies.forEach((fam, fi) => {
        const items = byFamily[fam].sort((a, b) => a.control_id.localeCompare(b.control_id));
        html += `<div class="tree-family">
            <div class="tree-family-header" onclick="toggleTreeFamily(this)" data-open="${fi === 0 ? 'true' : 'false'}">
                <span class="arrow ${fi === 0 ? 'open' : ''}">▶</span>
                ${escapeHtml(fam)} <span style="color:var(--text-muted);font-weight:400;margin-left:auto">${items.length}</span>
            </div>
            <div class="tree-controls ${fi === 0 ? 'open' : ''}">`;
        items.forEach(c => {
            html += `<span class="tree-control" data-id="${c.id}" onclick="openDetail('${c.id}');event.stopPropagation();">
                <strong>${escapeHtml(c.control_id)}</strong> ${escapeHtml(c.title)}</span>`;
        });
        html += '</div></div>';
    });

    document.getElementById('browser-tree').innerHTML = html || '<p style="color:var(--text-muted);padding:12px;">Keine Controls</p>';
}

function toggleTreeFamily(header) {
    const arrow = header.querySelector('.arrow');
    const controls = header.nextElementSibling;
    arrow.classList.toggle('open');
    controls.classList.toggle('open');
}

// ═══════════════════════════════════════════════════════════════
// VIEW: Coverage Matrix (Heatmap)
// ═══════════════════════════════════════════════════════════════
const MATRIX_TOPICS = [
    { name: 'Access Control', terms: ['access control', 'authorization', 'berechtigung', 'IAM', 'RBAC', 'least privilege', 'zugriff'] },
    { name: 'Incident Response', terms: ['incident response', 'incident management', 'vorfall', 'notfall', 'emergency', 'IR-'] },
    { name: 'Risk Management', terms: ['risk assessment', 'risk management', 'risiko', 'threat', 'RA-'] },
    { name: 'Supply Chain', terms: ['supply chain', 'lieferant', 'vendor', 'third party', 'procurement', 'SR-'] },
    { name: 'Encryption', terms: ['encryption', 'cryptography', 'verschlüsselung', 'kryptographie', 'TLS', 'PKI', 'SC-8', 'SC-12', 'SC-13'] },
    { name: 'Identity & Auth', terms: ['identity', 'authentication', 'identität', 'MFA', 'passwort', 'password', 'biometric', 'IA-'] },
    { name: 'Audit & Logging', terms: ['audit', 'logging', 'protokollierung', 'SIEM', 'monitoring', 'AU-'] },
    { name: 'BCM / Backup', terms: ['backup', 'BCM', 'BCP', 'contingency', 'disaster recovery', 'notfall', 'CP-'] },
    { name: 'Network Security', terms: ['network', 'netzwerk', 'firewall', 'segmentation', 'DMZ', 'VPN', 'SC-7'] },
    { name: 'Cloud Security', terms: ['cloud', 'SaaS', 'PaaS', 'IaaS', 'CASB', 'cloud security'] },
    { name: 'Vulnerability Mgmt', terms: ['vulnerability', 'schwachstelle', 'CVE', 'patch', 'remediation', 'SI-2'] },
    { name: 'Awareness & Training', terms: ['awareness', 'training', 'schulung', 'education', 'phishing', 'AT-'] },
    { name: 'Secure Development', terms: ['SDLC', 'secure coding', 'devsecops', 'entwicklung', 'SA-8', 'SA-11', 'SSDF'] },
    { name: 'Zero Trust', terms: ['zero trust', 'ZTA', 'ZTNA', 'microsegmentation', 'never trust'] },
    { name: 'Governance & Policy', terms: ['governance', 'policy', 'richtlinie', 'compliance', 'framework', 'PM-', 'GV.'] },
    { name: 'Data Protection', terms: ['data protection', 'datenschutz', 'DSGVO', 'GDPR', 'PII', 'privacy', 'DLP'] },
];

function initMatrix() {
    const standards = [...new Set(controls.map(c => c.standard_name))].sort();
    const topicHits = {};

    // Count controls per standard per topic
    MATRIX_TOPICS.forEach(topic => {
        topicHits[topic.name] = {};
        standards.forEach(std => {
            const hits = controls.filter(c =>
                c.standard_name === std &&
                !c.is_enhancement &&
                topic.terms.some(t => (c.search_text || '').toLowerCase().includes(t))
            );
            topicHits[topic.name][std] = hits.length;
        });
    });

    // Find max for color scaling
    let maxHits = 0;
    Object.values(topicHits).forEach(stdMap => {
        Object.values(stdMap).forEach(n => { if (n > maxHits) maxHits = n; });
    });

    function colorFor(n) {
        if (n === 0) return 'rgba(48,54,61,0.5)';
        const intensity = Math.min(n / Math.max(maxHits, 1), 1);
        const r = Math.round(13 + (88 - 13) * intensity);
        const g = Math.round(17 + (166 - 17) * intensity);
        const b = Math.round(23 + (255 - 23) * intensity);
        return `rgba(${r},${g},${b},${0.4 + intensity * 0.6})`;
    }

    // Build table
    let html = '<table class="matrix-grid"><thead><tr><th>Standard</th>';
    MATRIX_TOPICS.forEach(t => { html += `<th title="${t.terms.slice(0,3).join(', ')}">${t.name}</th>`; });
    html += '</tr></thead><tbody>';

    standards.forEach(std => {
        html += `<tr><td>${escapeHtml(std)}</td>`;
        MATRIX_TOPICS.forEach(topic => {
            const n = topicHits[topic.name][std] || 0;
            html += `<td class="matrix-cell" style="background:${colorFor(n)}"
                data-std="${escapeHtml(std)}" data-topic="${escapeHtml(topic.name)}"
                onclick="matrixCellClick('${escapeHtml(std)}', '${escapeHtml(topic.name).replace(/'/g, "\\'")}')"
                title="${escapeHtml(std)} → ${escapeHtml(topic.name)}: ${n} Controls">
                <span class="cell-count">${n || ''}</span></td>`;
        });
        html += '</tr>';
    });
    html += '</tbody></table>';

    document.getElementById('matrix-grid').innerHTML = html;
}

function matrixCellClick(standard, topic) {
    const topicDef = MATRIX_TOPICS.find(t => t.name === topic);
    if (!topicDef) return;
    // Switch to list view with filters
    filterStandard.value = standard;
    activeFilters.standard = standard;
    fuseCache.clear();
    // Use first term as search query
    searchInput.value = topicDef.terms[1] || topicDef.terms[0];
    switchView('list');
    doSearch();
}

// ═══════════════════════════════════════════════════════════════
// VIEW: Compare (Side-by-Side)
// ═══════════════════════════════════════════════════════════════
function initCompare() {
    const selectors = document.querySelectorAll('.compare-std-select');
    const standards = [...new Set(controls.map(c => c.standard_name))].sort();
    selectors.forEach(sel => {
        if (sel.options.length <= 1) {
            standards.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s; opt.textContent = s; sel.appendChild(opt);
            });
        }
    });
}

document.getElementById('compare-topic').addEventListener('input', debounce(() => {
    runCompare();
}, 300));

document.querySelectorAll('.compare-std-select').forEach(sel => {
    sel.addEventListener('change', () => runCompare());
});

function runCompare() {
    const topic = document.getElementById('compare-topic').value.trim();
    const selectedStandards = [];
    document.querySelectorAll('.compare-std-select').forEach(sel => {
        if (sel.value) selectedStandards.push(sel.value);
    });

    const body = document.getElementById('compare-body');
    if (!topic || selectedStandards.length < 2) {
        body.className = 'compare-body';
        body.innerHTML = '<p class="compare-hint">👆 Wähle 2-3 Standards und gib ein Thema ein.</p>';
        return;
    }

    // Build topic Fuse instance for fast search
    const topicFuse = new Fuse(controls.filter(c => !c.is_enhancement), {
        keys: ['search_text', 'title', 'control_id'],
        threshold: 0.35, distance: 50, includeScore: true,
        minMatchCharLength: 2
    });
    const topicResults = topicFuse.search(topic).slice(0, 60);
    const topicIds = new Set(topicResults.map(r => r.item.id));

    body.className = `compare-body cols-${selectedStandards.length}`;
    let html = '';

    selectedStandards.forEach(std => {
        const stdControls = controls.filter(c =>
            c.standard_name === std && topicIds.has(c.id) && !c.is_enhancement
        );
        // Sort by topic relevance
        const scoreMap = {};
        topicResults.forEach(r => { scoreMap[r.item.id] = r.score; });
        stdControls.sort((a, b) => (scoreMap[a.id] || 999) - (scoreMap[b.id] || 999));

        html += `<div class="compare-col">
            <div class="compare-col-header">${escapeHtml(std)} (${stdControls.length})</div>`;
        if (stdControls.length === 0) {
            html += '<div class="compare-empty">Keine passenden Controls</div>';
        } else {
            stdControls.slice(0, 20).forEach(c => {
                html += `<div class="compare-col-item" onclick="openDetail('${c.id}')">
                    <div class="cc-id">${escapeHtml(c.control_id)}</div>
                    <div class="cc-title">${escapeHtml(c.title)}</div>
                    <div class="cc-text">${escapeHtml((c.statement_short || c.statement || '').substring(0, 250))}</div>
                </div>`;
            });
        }
        html += '</div>';
    });

    body.innerHTML = html;
}

// === Toolbar & Selection Events ===
document.getElementById('btn-select-all').addEventListener('click', () => {
    const visible = currentResults.slice(0, 200);
    const allSelected = visible.every(c => selectedControls.has(c.id));
    if (allSelected) {
        visible.forEach(c => selectedControls.delete(c.id));
    } else {
        visible.forEach(c => selectedControls.add(c.id));
    }
    updateSelectionBar();
    renderResults(currentResults);
});

document.getElementById('btn-export-csv').addEventListener('click', () => {
    exportCSV(currentResults.slice(0, 200));
});

document.getElementById('btn-export-json').addEventListener('click', () => {
    exportJSON(currentResults.slice(0, 200));
});

document.getElementById('btn-copy-sel').addEventListener('click', copySelected);
document.getElementById('btn-export-sel').addEventListener('click', () => {
    const sel = getSelectedResults();
    if (sel.length === 0) return;
    exportJSON(sel);
});
document.getElementById('btn-clear-sel').addEventListener('click', () => {
    selectedControls.clear();
    updateSelectionBar();
    renderResults(currentResults);
});

// === Init ===
loadData();
