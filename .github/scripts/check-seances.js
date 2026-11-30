// Vérifie seances.md avant fusion automatique.
// Utilise le parseur de index.html (le même que l'app) puis contrôle le format ligne à ligne.
// Usage : node .github/scripts/check-seances.js [seances.md] [ancien-seances.md]
// Code de sortie 1 si une erreur bloque la fusion. Les avertissements ne bloquent pas.

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "..");
const file = process.argv[2] || path.join(root, "seances.md");
const baseFile = process.argv[3];
const errors = [], warnings = [];

// 1. Parseur de l'app, extrait de index.html pour rester synchronisé
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const a = html.indexOf("function parseRest"), b = html.indexOf("const allEx");
if (a < 0 || b < 0) { console.error("ERREUR : parseur introuvable dans index.html"); process.exit(1); }
const parse = new Function(html.slice(a, b) + "\nreturn parse;")();

const md = fs.readFileSync(file, "utf8");
const plan = parse(md);

// 2. Contrôles ligne à ligne
const REPS = /^\d+\s*x\s*\S/i;                 // "3 x 10", "3 x 20-30 s / côté", "1 x 12 min"
const REST = /^(-|\d+'(\d{1,2})?|\d+")$/;      // "-", "1'30", "1'", "45""
let session = null, ids = new Set();
md.split(/\r?\n/).forEach((raw, i) => {
  const l = raw.trim(), n = "ligne " + (i + 1);
  if (!l) return;
  if (/^#\s/.test(l)) {
    const p = l.slice(1).split("|").map(x => x.trim());
    if (!/^S[ée]ance\s+\S+/i.test(p[0])) errors.push(`${n} : un titre de séance doit commencer par "# Séance X"`);
    if (p.length < 4) warnings.push(`${n} : titre attendu "# Séance X | Jour | Sous-titre | Durée"`);
    session = p[0]; ids = new Set();
    return;
  }
  if (/^##\s/.test(l) || /^>/.test(l)) return;
  if (/^-/.test(l)) {
    if (!session) { errors.push(`${n} : exercice placé avant le premier titre de séance`); return; }
    const m = l.match(/^-\s*\[([^\]]*)\]\s*(.*)$/);
    if (!m) { errors.push(`${n} : exercice sans [id] : "${l}"`); return; }
    const id = m[1].trim(), f = m[2].split("|").map(x => x.trim());
    if (!/^[a-z0-9-]+$/.test(id)) errors.push(`${n} : id "${id}" invalide (minuscules, chiffres, tirets)`);
    if (ids.has(id)) errors.push(`${n} : id "${id}" en double dans ${session}`);
    ids.add(id);
    if (!f[0]) errors.push(`${n} : nom d'exercice vide`);
    if (!REPS.test(f[1] || "")) errors.push(`${n} : séries attendues au format "3 x 10", trouvé "${f[1] || ""}"`);
    if (!REST.test(f[2] || "")) errors.push(`${n} : repos attendu "1'30", "1'", "45\\"" ou "-", trouvé "${f[2] || ""}"`);
    if (f.length > 5) warnings.push(`${n} : plus de 5 champs, un "|" de trop dans la consigne ?`);
    return;
  }
  warnings.push(`${n} : ligne ignorée par l'app : "${l.slice(0, 60)}"`);
});

// 3. Contrôles globaux sur le résultat du parseur
const keys = plan.sessions.map(s => s.key);
if (!plan.sessions.length) errors.push("aucune séance trouvée");
for (const k of ["A", "B"]) if (!keys.includes(k)) errors.push(`séance ${k} absente`);
new Set(keys).size !== keys.length && errors.push("deux séances ont la même lettre");
for (const s of plan.sessions) {
  const ex = s.groups.flatMap(g => g.ex);
  if (!ex.length) errors.push(`${s.title} : aucun exercice`);
}

// 4. Ids disparus (l'historique de charges de ces exercices ne sera plus affiché)
if (baseFile && fs.existsSync(baseFile)) {
  const before = new Set(parse(fs.readFileSync(baseFile, "utf8")).sessions.flatMap(s => s.groups.flatMap(g => g.ex.map(e => e.id))));
  const now = new Set(plan.sessions.flatMap(s => s.groups.flatMap(g => g.ex.map(e => e.id))));
  const gone = [...before].filter(id => !now.has(id));
  if (gone.length) warnings.push(`exercices retirés (historique conservé sur le téléphone) : ${gone.join(", ")}`);
}

// Résumé
for (const s of plan.sessions) {
  const ex = s.groups.flatMap(g => g.ex);
  console.log(`${s.title} | ${s.day} | ${s.dur} : ${ex.length} exercices`);
}
const gh = !!process.env.GITHUB_ACTIONS;
warnings.forEach(w => console.log(gh ? `::warning::${w}` : `AVERTISSEMENT : ${w}`));
errors.forEach(e => console.log(gh ? `::error::${e}` : `ERREUR : ${e}`));
console.log(errors.length ? `\n${errors.length} erreur(s) : fusion bloquée.` : "\nseances.md valide.");
process.exit(errors.length ? 1 : 0);
