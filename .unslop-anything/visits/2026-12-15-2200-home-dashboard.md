# Visit: home + dashboard (treat, light)
Detector: 32 hits.
Fixed: command palette search input had no label and no focus indicator (added aria-label + brass focus underline); removed unused .grad-text class.
Accepted exceptions: status dots (live/heartbeat/legend, meaningful); pulse-ring/breathe (live + running node, reduced-motion fallback present); count-ups (real values); 1-4px hover lifts on clickable cards; brand wordmark tracking; brief-mandated footer em dash; Positions <tr> keyboard row (already tabIndex + Enter; role=button would break table semantics).
Wiring: 16/16 links, 80/80 handlers, 58/58 files kept.
Not checked: real-GPU frame rate, screen reader pass, 200% zoom on live site.
