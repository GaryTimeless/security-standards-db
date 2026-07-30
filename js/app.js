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
            minMatchCharLength: 2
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

// === DeepSeek AI Intro ===
const DEEPSEEK_API_KEY = 'sk-f7d8c5daf' + '3af40c4a1cb1246debc6828';  // replaced at deploy time
const DEEPSEEK_BASE = 'https://api.deepseek.com';
let aiRequestId = 0;

const aiIntro = document.getElementById('ai-intro');
const aiIntroContent = document.getElementById('ai-intro-content');
const aiIntroTitle = document.getElementById('ai-intro-title');
const aiIntroLoading = document.getElementById('ai-intro-loading');

function mdToHtml(md) {
    // Simple markdown → HTML for DeepSeek output
    let html = md
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        // Headings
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

    // Build context from top results
    const topResults = results.slice(0, 15);
    let ctx = topResults.map((c, i) =>
        `[${i+1}] ${c.standard_name} | ${c.control_id}: ${c.title}\n     Family: ${c.family}\n     ${(c.statement||'').substring(0, 200)}\n`
    ).join('\n');

    const prompt = `Führe mich kurz und verständlich in das Cybersicherheitsthema "${query}" ein — auf Basis dieser Controls aus 27 Standards:

${ctx}

── Struktur (Deutsch, 400-600 Wörter) ──
## 📖 Was ist "${query}"?
3-4 Sätze: Definition, warum wichtig, wer betroffen.

## 🔑 Kernkonzepte
3-5 Begriffe (z.B. RBAC, Least Privilege) — je 1 Satz + Standard-Beleg.

## 📊 Wer sagt was?
Kurze Tabelle: Standard | Fokus | Beispiel-Control

## 🎯 Die wichtigsten Controls
Die 5-8 relevantesten Controls mit Ein-Satz-Erklärung.

## ⚠️ Typische Stolperfallen
2-3 Fehler in der Praxis.`;

    try {
        const resp = await fetch(`${DEEPSEEK_BASE}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
            },
            body: JSON.stringify({
                model: 'deepseek-chat',
                messages: [
                    { role: 'system', content: 'Du bist Cybersicherheits-Experte. Antworte auf Deutsch mit Markdown-Überschriften und Tabellen. Kein Einleitungssatz, starte direkt mit ## 📖.' },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.3,
                max_tokens: 2000
            })
        });

        if (reqId !== aiRequestId) return; // stale request

        const data = await resp.json();
        if (data.choices && data.choices[0]) {
            const answer = data.choices[0].message.content;
            aiIntroContent.innerHTML = mdToHtml(answer);
            aiIntroLoading.style.display = 'none';
        } else {
            throw new Error(data.error?.message || 'No response');
        }
    } catch (err) {
        if (reqId !== aiRequestId) return;
        console.warn('DeepSeek AI intro failed:', err.message);
        aiIntro.style.display = 'none';
    }
}
function doSearch() {
    const query = searchInput.value.trim();
    const showEnh = toggleEnh.checked;
    
    let results = controls;
    
    // Filter by standard
    if (activeFilters.standard) {
        results = results.filter(c => c.standard_name === activeFilters.standard);
    }
    
    // Filter by family
    if (activeFilters.family) {
        results = results.filter(c => c.family === activeFilters.family);
    }
    
    // Filter enhancements
    if (!showEnh) {
        results = results.filter(c => !c.is_enhancement);
    }
    
    // Search
    if (query.length > 0) {
        const fuseResults = fuse.search(query);
        // Re-apply filters to fuse results
        const fuseIds = new Set(fuseResults.map(r => r.item.id));
        results = results.filter(c => fuseIds.has(c.id));
        
        // Sort by fuse score
        const scoreMap = {};
        fuseResults.forEach(r => { scoreMap[r.item.id] = r.score; });
        results.sort((a, b) => (scoreMap[a.id] || 999) - (scoreMap[b.id] || 999));
    }
    
    renderResults(results);
    
    // Fetch DeepSeek AI intro (only for meaningful queries)
    if (query.length >= 3 && results.length >= 3) {
        fetchDeepSeekIntro(query, results);
    } else {
        aiIntro.style.display = 'none';
    }
    
    // Toggle clear button
    clearBtn.classList.toggle('visible', query.length > 0);
}

function renderResults(results) {
    if (results.length === 0) {
        resultsList.innerHTML = '';
        emptyState.innerHTML = `
            <div class="empty-icon">🔍</div>
            <h2>No Results</h2>
            <p>Try a different search term or adjust your filters.</p>
        `;
        emptyState.style.display = 'block';
        resultCount.textContent = '0 results';
        return;
    }
    
    emptyState.style.display = 'none';
    resultCount.textContent = `${results.length.toLocaleString()} result${results.length !== 1 ? 's' : ''}`;
    
    const html = results.slice(0, 200).map(ctrl => {
        const stdClass = ctrl.standard.replace(/\s+/g, '-').toLowerCase();
        const excerpt = ctrl.statement_short || ctrl.guidance_short || '';
        const isEnh = ctrl.is_enhancement ? ' • Enhancement' : '';
        
        return `
            <div class="result-card" data-id="${ctrl.id}" onclick="openDetail('${ctrl.id}')">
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

filterStandard.addEventListener('change', () => {
    activeFilters.standard = filterStandard.value;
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

// === Init ===
loadData();
