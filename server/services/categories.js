// *********************************************************************
// Kategorije – dva nivoa: kategorija › potkategorija ("MOSFET › Power")
// Jedino mesto gde se računa putanja i proverava pravilo o dva nivoa;
// koriste ga rute, lista komponenti, uvoz i kanta.
// *********************************************************************
import { db } from '../db/index.js';
import { HttpError } from './components.js';

export const SEP = ' › ';

// Putanja kategorije komponente u SQL-u (lista i jedna komponenta): "MOSFET › Power" ili "MOSFET"
export const CATEGORY_PATH_SQL = `CASE WHEN catp.id IS NULL THEN cat.name ELSE catp.name || '${SEP}' || cat.name END`;
export const CATEGORY_JOIN_SQL = 'LEFT JOIN categories cat ON cat.id = c.category_id LEFT JOIN categories catp ON catp.id = cat.parent_id';

/** Sve kategorije sa putanjom, nivoom i brojem komponenti (sopstvenih i sa potkategorijama) */
export function allCategories() {
    const rows = db.prepare(`
        SELECT c.*, (SELECT COUNT(*) FROM components x WHERE x.category_id = c.id) AS component_count
        FROM categories c`).all();
    const byId = new Map(rows.map(r => [r.id, r]));
    return rows
        .map(r => {
            const parent = byId.get(r.parent_id);
            const children = rows.filter(x => x.parent_id === r.id);
            return {
                ...r,
                path: parent ? `${parent.name}${SEP}${r.name}` : r.name,
                depth: parent ? 1 : 0,
                child_count: children.length,
                total_count: r.component_count + children.reduce((s, x) => s + x.component_count, 0)
            };
        })
        .sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' }));
}

export const categoryById = id => allCategories().find(c => c.id === Number(id));

/**
 * Pravilo o dva nivoa: nadređena mora biti glavna kategorija, a kategorija koja
 * ima svoje potkategorije ne može postati potkategorija.
 */
export function checkParent(id, parentId) {
    if (parentId == null) return null;
    parentId = Number(parentId);
    const parent = db.prepare('SELECT * FROM categories WHERE id = ?').get(parentId);
    if (!parent) throw new HttpError(400, 'Parent category not found');
    if (parent.parent_id != null) throw new HttpError(400, 'Only two levels: the parent must be a main category');
    if (id != null) {
        if (Number(id) === parentId) throw new HttpError(400, 'A category cannot be its own parent');
        const hasChildren = db.prepare('SELECT 1 FROM categories WHERE parent_id = ?').get(id);
        if (hasChildren) throw new HttpError(400, 'A category with subcategories cannot become a subcategory');
    }
    return parentId;
}

const find = (parentId, name) =>
    db.prepare('SELECT id FROM categories WHERE IFNULL(parent_id, 0) = ? AND name = ? COLLATE NOCASE').get(parentId ?? 0, name);

/**
 * Pronađi ili napravi kategoriju po putanji: "MOSFET › Power" (ili "MOSFET > Power").
 * Kosa crta NIJE razdvajač – ima je u pravim nazivima ("AC/DC Converters").
 * Treći i dalji delovi putanje ostaju deo naziva potkategorije (dva nivoa).
 */
export function ensureCategoryPath(text) {
    const parts = String(text).split(/\s*[›>]\s*/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    const names = parts.length > 2 ? [parts[0], parts.slice(1).join(' ')] : parts;
    let parentId = null;
    for (const name of names) {
        const found = find(parentId, name);
        parentId = found ? found.id
            : Number(db.prepare('INSERT INTO categories (name, parent_id) VALUES (?, ?)').run(name, parentId).lastInsertRowid);
    }
    return parentId;
}
