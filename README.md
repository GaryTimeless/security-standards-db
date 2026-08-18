# 🛡️ Security Standards Database

Durchsuchbare, intelligente Referenz-Datenbank für Cybersecurity-Standards.  
Vergleiche Formulierungen aus 32 Standards — direkt im Browser.

## Warum?

Bei der Erstellung von Kundenrichtlinien muss man wissen: **„Wie formuliert Standard X das Thema Y?"**
Statt mehrere PDFs zu durchsuchen, suchst du einmal und bekommst die Original-Formulierungen
aller importierten Standards.

## Features

- **Fuzzy-Suche** — Fuse.js über 13.952 Einträge aus 32 Standards
- **Filter** — Nach Standard, Family/Baustein, Enhancement-Level
- **Detail-Panel** — Vollständiges Statement + Guidance pro Control
- **Copy-to-Clipboard** — Ein Klick, Formulierung kopiert
- **Dark Theme** — Optimiert für langes Arbeiten
- **Tastatur** — Cmd+K für Suche, Esc für Reset
- **Zero Dependencies** — Reines HTML/CSS/JS, kein Build-Schritt

## Architektur (tatsächlich gebaut)

```
Static Site (Vanilla JS + Fuse.js CDN)
  └── python3 -m http.server :8765
        └── data/web-data.json (23.2 MB, 13.952 items)
              ├── NIST OSCAL JSON  → SP 800-53, CSF, 800-171, 800-172, SSDF, 53B
              ├── BSI DocBook XML  → IT-Grundschutz 2023
              ├── BSI C5 YAML      → C5:2026 (Machine-Readable)
              ├── MITRE D3FEND     → JSON Ontology
              ├── OWASP ASVS 5.0   → GitHub Markdown
              ├── PCI DSS v4.0.1   → PDF (pdfplumber)
              ├── CIS Controls 8.1 → PDF (pdfplumber)
              ├── Manual JSON      → OWASP Top 10, SOC 2 TSC, ITIL 4, DORA, NIS2
              └── NIST Guidance    → PDF Extraktion (SP 800-30,34,37,39,61,63,82,88,207)
```

## Verfügbare Standards (32)

| # | Standard | Items | Quelle | Typ |
|---|----------|-------|--------|-----|
| 1 | BSI IT-Grundschutz 2023 | 7.391 | BSI DocBook XML | Controls |
| 2 | MITRE D3FEND | 2.681 | MITRE JSON | Techniken |
| 3 | NIST SP 800-53 Rev 5 | 1.196 | NIST OSCAL | Controls |
| 4 | BSI C5:2026 | 623 | BSI YAML | Kriterien |
| 5 | NIST SP 800-53B Baselines | 423 | NIST OSCAL | Baselines |
| 6 | OWASP ASVS 5.0 | 295 | OWASP GitHub | Requirements |
| 7 | PCI DSS v4.0.1 | 231 | PCI SSC PDF | Requirements |
| 8 | NIST CSF 2.0 | 219 | NIST OSCAL | Controls |
| 9 | CIS Controls v8.1 | 153 | CIS PDF | Safeguards |
| 10 | NIST SP 800-171 Rev 3 | 130 | NIST OSCAL | Controls |
| 11 | NIST SP 800-172 Rev 3 | 115 | NIST OSCAL | Controls |
| 12 | ISO/IEC 27001:2022 | 93 | PDF (Claude API) | Requirements |
| 13 | CISA Zero Trust Maturity Model v2 | 80 | JSON | Capabilities |
| 14 | NIST SP 800-218 SSDF Rev 1 | 61 | NIST OSCAL | Practices |
| 15 | OWASP SAMM v2 | 42 | JSON | Practices |
| 16 | ITIL 4 | 34 | Public Knowledge | Practices |
| 17 | SOC 2 TSC 2017 | 33 | Public Knowledge | Criteria |
| 18 | BaFin VAIT | 29 | JSON | Requirements |
| 19 | Microsoft Zero Trust Assessment | 29 | JSON | Requirements |
| 20 | EU DORA | 24 | EU Eur-Lex PDF | Requirements |
| 21 | EU NIS2 | 19 | EU Eur-Lex PDF | Requirements |
| 22 | gematik SiGu | 17 | JSON | Requirements |
| 23 | BaFin BAIT | 16 | JSON | Requirements |
| 24 | OWASP Top 10 2021 | 10 | Public Knowledge | Categories |
| 25 | NIST SP 800 Guidance (30, 34, 37, 61, 63, 82, 88, 207) | 8 | NIST PDFs | Guidance |

Die acht NIST-SP-800-Guidance-PDFs sind als eine Zeile zusammengefasst — einzeln gezählt
ergeben sich 32 Quellen. Summe: 13.952 Einträge.

## Quick Start

```bash
cd ~/Dev/security-standards-db
python3 -m http.server 8765
# Öffne http://localhost:8765
```

## Projektstruktur

```
security-standards-db/
├── index.html              # Main app (Vanilla JS + Fuse.js)
├── css/style.css           # Dark theme styles
├── js/app.js               # Search logic, filters, detail panel
├── data/
│   ├── web-data.json       # 🎯 Live merged data (23.2 MB)
│   ├── raw/                # Downloaded source files
│   │   ├── nist-cprt/      # OSCAL JSON catalogs
│   │   ├── bsi/            # BSI DocBook XML
│   │   ├── mitre/          # D3FEND JSON
│   │   ├── nist-pdfs/      # SP 800 guidance PDFs
│   │   └── dora/nis2/      # EU regulation PDFs
│   ├── *-controls.json     # Parsed per-standard JSONs
│   └── sources.json        # Standard metadata
├── scripts/                # Future: Python parsing scripts
├── README.md               # This file
└── .hermes/plans/          # Project plans
```

## Daten aktualisieren

```bash
# Nachdem neue PDFs/XMLs in data/raw/ abgelegt wurden:
python3 scripts/merge_all.py   # (TODO: erstellen)
# Web-App lädt automatisch die neue web-data.json
```

## Rechtlicher Hinweis

Diese Anwendung ist für den **persönlichen Beratungsgebrauch** konzipiert.
NIST-Standards sind Public Domain (US-Regierung).
BSI IT-Grundschutz ist CC-BY-SA lizenziert.
CIS Controls sind CC BY-NC-ND 4.0.
C5:2026 ist CC BY-ND 4.0.
PCI DSS, SOC 2, ITIL sind urheberrechtlich geschützt — nur lokal verwenden.

> ⚠️ **Vor einem öffentlichen Deployment prüfen:** `data/web-data.json` enthält die
> lizenzierten Inhalte von PCI DSS, SOC 2 und ITIL. Soll die Seite öffentlich bleiben,
> diese Standards aus dem öffentlich ausgelieferten Export ausschließen.

## Lizenz

MIT
