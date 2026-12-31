// *********************************************************************
// shareImage.js – crta "kartice" komponenti na sliku (Podeli)
// Sve se radi u pregledaču, ništa se ne šalje na internet.
// Slika je uvek svetla (fotografije delova imaju belu pozadinu).
// *********************************************************************

export const PER_SHEET = 10;

const W = 1200, PAD = 36, GAP = 20, INNER = 18, PHOTO = 150;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const C = { text: '#1c2430', muted: '#5b6675', line: '#d5dbe3', accent: '#0f766e', bg: '#ffffff', empty: '#f1f4f7' };
const font = (size, weight = 400) => `${weight} ${size}px ${FONT}`;

// Opis u programu je u više redova (100 V / 80 A / …) – na kartici ide jedan za drugim
export const shortDescription = c => (c.description || '').split(/\r?\n/).map(s => s.trim().replace(/[,;]$/, '')).filter(Boolean).join(', ');

const photos = new Map();
function loadPhoto(src) {
    if (!src) return Promise.resolve(null);
    if (!photos.has(src)) photos.set(src, new Promise(resolve => {
        const img = new Image();
        // slika sa tuđeg sajta sme na crtež samo ako taj sajt to dozvoli; inače kartica ostaje bez slike
        img.crossOrigin = 'anonymous';
        const timer = setTimeout(() => done(null), 8000);
        const done = v => { clearTimeout(timer); if (!v) photos.delete(src); resolve(v); };
        img.onload = () => done(img.naturalWidth ? img : null);
        img.onerror = () => done(null);
        img.src = src;
    }));
    return photos.get(src);
}

// Prelom teksta u najviše max redova; dugačka oznaka bez razmaka se seče po slovima
function wrap(ctx, text, width, max) {
    const lines = [];
    let line = '';
    const fits = s => ctx.measureText(s).width <= width;
    for (let word of text.split(/\s+/).filter(Boolean)) {
        if (line && !fits(`${line} ${word}`)) { lines.push(line); line = ''; }
        while (!fits(word) && word.length > 1) {
            let n = word.length - 1;
            while (n > 1 && !fits(word.slice(0, n))) n--;
            lines.push(word.slice(0, n));
            word = word.slice(n);
        }
        line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
    if (lines.length <= max) return lines;
    const last = lines.slice(0, max);
    let end = last[max - 1];
    while (end && !fits(`${end}…`)) end = end.slice(0, -1);
    last[max - 1] = `${end.replace(/[\s,]+$/, '')}…`;
    return last;
}

// Redovi teksta jedne kartice: [tekst, font, boja, visina reda]
function cardLines(ctx, card, width) {
    const out = [];
    const add = (text, size, weight, color, max) => {
        if (!text) return;
        ctx.font = font(size, weight);
        for (const l of wrap(ctx, text, width, max)) out.push([l, ctx.font, color, Math.round(size * 1.35)]);
    };
    add(card.category, 17, 600, C.accent, 1);
    add(card.title, 24, 700, C.text, 2);
    add(card.meta, 18, 400, C.muted, 2);
    add(card.description, 20, 400, C.text, 4);
    return out;
}

// cards: [{ src, title, category, meta, description, quantity, price }] → PNG
export async function drawSheet({ cards, title, footer, page }) {
    const images = await Promise.all(cards.map(c => loadPhoto(c.src)));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const cols = cards.length === 1 ? 1 : 2;
    const cardW = cols === 1 ? 760 : (W - 2 * PAD - GAP) / 2;
    const width = cols === 1 ? cardW + 2 * PAD : W;
    const textW = cardW - PHOTO - 3 * INNER;

    const laid = cards.map(card => {
        const lines = cardLines(ctx, card, textW);
        const bottom = card.quantity || card.price ? 40 : 0;
        const h = lines.reduce((s, l) => s + l[3], 0) + bottom;
        return { card, lines, h: Math.max(PHOTO, h) + 2 * INNER };
    });
    const rowsH = [];
    laid.forEach((l, i) => { const r = Math.floor(i / cols); rowsH[r] = Math.max(rowsH[r] || 0, l.h); });

    ctx.font = font(34, 700);
    const heading = title ? wrap(ctx, title, width - 2 * PAD - (page ? 80 : 0), 2) : [];
    const headH = heading.length ? heading.length * 44 + 16 : page ? 36 : 0;
    const footH = footer ? 34 : 0;
    canvas.width = width;
    canvas.height = PAD + headH + rowsH.reduce((s, h) => s + h, 0) + GAP * (rowsH.length - 1) + footH + PAD;

    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.text;
    ctx.font = font(34, 700);
    heading.forEach((l, i) => ctx.fillText(l, PAD, PAD + i * 44 + 20));
    if (page) {
        ctx.font = font(20); ctx.fillStyle = C.muted; ctx.textAlign = 'right';
        ctx.fillText(page, width - PAD, PAD + 20);
        ctx.textAlign = 'left';
    }

    let y = PAD + headH;
    laid.forEach(({ card, lines }, i) => {
        const col = i % cols, row = Math.floor(i / cols), h = rowsH[row];
        const x = PAD + col * (cardW + GAP);
        ctx.strokeStyle = C.line; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x, y, cardW, h, 12); ctx.stroke();

        const img = images[i], px = x + INNER, py = y + INNER;
        if (img) {
            const k = Math.min(PHOTO / img.naturalWidth, PHOTO / img.naturalHeight);
            const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, px + (PHOTO - iw) / 2, py + (PHOTO - ih) / 2, iw, ih);
        } else {
            ctx.fillStyle = C.empty;
            ctx.beginPath(); ctx.roundRect(px, py, PHOTO, PHOTO, 8); ctx.fill();
        }

        const tx = px + PHOTO + INNER;
        let ty = py;
        for (const [text, f, color, lh] of lines) {
            ctx.font = f; ctx.fillStyle = color;
            ctx.fillText(text, tx, ty + lh / 2);
            ty += lh;
        }
        // količina i cena su uvek na dnu kartice, pa stoje u istoj liniji u celom redu
        const by = y + h - INNER - 12;
        // duži tekst (npr. "2,32 € · 10+ 1,39 €") se smanji da količina i cena ne naiđu jedna na drugu
        let size = 22;
        const both = () => (ctx.font = font(size, 700), ctx.measureText(card.quantity).width + ctx.measureText(card.price).width + 16);
        while (size > 13 && both() > textW) size--;
        ctx.fillStyle = C.text;
        if (card.quantity) ctx.fillText(card.quantity, tx, by);
        if (card.price) {
            ctx.textAlign = 'right'; ctx.fillStyle = C.accent;
            ctx.fillText(card.price, x + cardW - INNER, by);
            ctx.textAlign = 'left';
        }
        if (col === cols - 1 || i === laid.length - 1) y += h + GAP;
    });
    if (footer) {
        ctx.font = font(17); ctx.fillStyle = C.muted;
        ctx.fillText(footer, PAD, canvas.height - PAD - 4);
    }
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('PNG');
    return blob;
}

