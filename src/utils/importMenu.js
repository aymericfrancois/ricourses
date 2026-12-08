// Import d'un menu de la semaine + liste de courses collés en texte libre.
// Fonctions pures (pas de React, pas de Supabase) : testables isolément.

export const JOURS_SEMAINE = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const CLES_JOURS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']

export function normaliserTexte(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

function retirerPuce(ligne) {
  return ligne
    .replace(/^[-*]\s*\[[ xX]?\]\s*/, '')
    .replace(/^[-*•#>]+\s*/, '')
    .trim()
}

const UNITES_CANON = { kg: 'kg', g: 'g', l: 'L', cl: 'cL', ml: 'mL' }

// Une ligne de courses → { nom, quantite, unite }. Reconnaît "4 kg de riz",
// "2 citrons", "Skyr 850 g", "Œufs x30", "Lait demi-écrémé 1 L x2" (→ 2 L).
// Une ligne à plusieurs variantes ("riz : thaï / basmati") n'est pas scindée.
export function parserLigneListe(ligne) {
  let s = retirerPuce(ligne)
  if (!s) return null

  let multiplicateur = 1
  const mX = s.match(/^(.*?)\s*[x×]\s*(\d+)\s*$/i)
  if (mX && mX[1].trim()) {
    multiplicateur = parseInt(mX[2], 10)
    s = mX[1].trim()
  }

  let m = s.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|cl|ml)\b\.?\s*(?:de\s+|d['’])?(.*)$/i)
  if (m && m[3].trim()) {
    return { nom: m[3].trim(), quantite: parseFloat(m[1].replace(',', '.')) * multiplicateur, unite: UNITES_CANON[m[2].toLowerCase()] }
  }

  m = s.match(/^(.*\S)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|l|cl|ml)\.?$/i)
  if (m && /[a-zA-ZÀ-ÿ]/.test(m[1])) {
    return { nom: m[1].trim(), quantite: parseFloat(m[2].replace(',', '.')) * multiplicateur, unite: UNITES_CANON[m[3].toLowerCase()] }
  }

  m = s.match(/^(\d+)\s+(.*)$/)
  if (m && m[2].trim()) {
    return { nom: m[2].trim(), quantite: parseInt(m[1], 10) * multiplicateur, unite: 'pièce' }
  }

  return { nom: s, quantite: multiplicateur, unite: 'pièce' }
}

// "dahl, 135 g lentilles corail + …" → "Dahl" ; "riz complet 230 g + lentilles
// vertes 150 g (congelés, …), thon" → "Riz complet + lentilles vertes" ;
// "Lyon. Backup : …" → "Lyon". Le reste de la description n'est pas conservé.
export function nomPlatDepuisDescription(description) {
  let s = description.replace(/\([^)]*\)/g, ' ')
  s = s.split(/,|;|\.\s|\.$|\s:\s|:/)[0]
  s = s
    .replace(/~?\d+(?:[.,]\d+)?\s*(?:kg|g|cl|ml|l)\b/gi, ' ')
    .replace(/\b\d+\/\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s+]+|[\s+]+$/g, '')
    .replace(/\s*\+\s*/g, ' + ')
    .trim()
  if (!s) s = description.trim().slice(0, 40)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function jourDepuisMot(mot) {
  const idx = CLES_JOURS.indexOf(mot.slice(0, 3))
  return idx >= 0 ? idx : null
}

const MOTS_JOURS = '(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lun|mar|mer|jeu|ven|sam|dim)'
const MOTS_REPAS = '(midi|soir|dejeuner|diner|dej)'
const RE_ENTETE_JOUR = new RegExp(`^${MOTS_JOURS}\\.?(?:\\s+\\d{1,2}(?:\\s+[a-z]{3,9}\\.?)?)?\\s*:?$`)
const RE_REPAS = new RegExp(`^${MOTS_REPAS}\\s*:\\s*(.+)$`)
const RE_JOUR_ET_REPAS = new RegExp(`^${MOTS_JOURS}\\.?(?:\\s+\\d{1,2})?\\s+${MOTS_REPAS}\\s*:\\s*(.+)$`)
const RE_ENTETE_COURSES = /^(liste de courses|courses|a acheter|achats)\b/

function repasDepuisMot(mot) {
  return mot === 'soir' || mot === 'diner' ? 'soir' : 'midi'
}

// Analyse le texte collé.
// → { repas: [{ jourIdx, repas: 'midi'|'soir', nom, description }],
//     courses: [{ nom, quantite, unite }], ignorees: [ligne] }
// Une ligne de jour ("Mar 8") ouvre un jour ; "Midi : …" / "Soir : …" le
// remplit ; "Lundi midi : …" marche aussi sur une seule ligne. Après une ligne
// "COURSES …", chaque ligne est un article. Sans aucun repas trouvé, tout le
// texte est traité comme une liste de courses.
export function analyserMenu(texte) {
  const repas = []
  const courses = []
  const ignorees = []
  let jourCourant = null
  let modeCourses = false

  for (const brute of texte.split('\n')) {
    const ligne = retirerPuce(brute)
    if (!ligne) continue
    const norm = normaliserTexte(ligne)

    if (RE_ENTETE_COURSES.test(norm)) { modeCourses = true; continue }

    if (modeCourses) {
      const article = parserLigneListe(ligne)
      if (article) courses.push(article)
      continue
    }

    let m = norm.match(RE_JOUR_ET_REPAS)
    if (m) {
      const jourIdx = jourDepuisMot(m[1])
      const description = ligne.slice(ligne.indexOf(':') + 1).trim()
      repas.push({ jourIdx, repas: repasDepuisMot(m[2]), nom: nomPlatDepuisDescription(description), description })
      jourCourant = jourIdx
      continue
    }

    m = norm.match(RE_ENTETE_JOUR)
    if (m) { jourCourant = jourDepuisMot(m[1]); continue }

    m = norm.match(RE_REPAS)
    if (m && jourCourant != null) {
      const description = ligne.slice(ligne.indexOf(':') + 1).trim()
      repas.push({ jourIdx: jourCourant, repas: repasDepuisMot(m[1]), nom: nomPlatDepuisDescription(description), description })
      continue
    }

    ignorees.push(ligne)
  }

  if (repas.length === 0 && courses.length === 0) {
    for (const ligne of ignorees) {
      const article = parserLigneListe(ligne)
      if (article) courses.push(article)
    }
    return { repas, courses, ignorees: [] }
  }

  return { repas, courses, ignorees }
}
