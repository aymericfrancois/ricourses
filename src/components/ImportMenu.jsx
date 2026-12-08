import { useState } from 'react'
import { ClipboardPaste, Loader2, Check, X } from 'lucide-react'
import { usePlanningContext } from '../context/PlanningContext'
import { analyserMenu, normaliserTexte, JOURS_SEMAINE } from '../utils/importMenu'

const inputBase =
  'rounded-xl border border-white/70 bg-white/60 px-3 py-1.5 text-sm ink placeholder:text-[color:var(--ink-3)] focus:outline-none focus:ring-2 focus:ring-[color:var(--accent)]/40'

// Coller un menu de la semaine + une liste de courses en une fois.
// Les repas vont dans la grille (plat existant de même nom, sinon nouveau plat
// vide) ; les courses vont dans "Achats Ponctuels". Aperçu obligatoire avant
// d'écrire, l'analyse du texte étant heuristique.
function ImportMenu({ plats, ajouterPlats }) {
  const { semaine, espacesLibres, appliquerRepas, ajouterIngredientsLibres, viderBloc } = usePlanningContext()
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState('')
  const [analyse, setAnalyse] = useState(null)
  const [viderReste, setViderReste] = useState(false)
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState('')

  const parNom = new Map(plats.map(p => [normaliserTexte(p.nom), p]))
  const platDe = nom => parNom.get(normaliserTexte(nom))
  const nomPlat = id => plats.find(p => p.id === id)?.nom

  // Un même créneau cité deux fois : la dernière ligne gagne.
  const repasUniques = analyse
    ? [...new Map(analyse.repas.map(r => [`${r.jourIdx}-${r.repas}`, r])).values()]
    : []
  const creneauxCites = new Set(repasUniques.map(r => `${r.jourIdx}-${r.repas}`))
  const creneauxAVider = semaine.flatMap((j, jourIdx) =>
    ['midi', 'soir']
      .filter(repas => j[repas] && !creneauxCites.has(`${jourIdx}-${repas}`))
      .map(repas => ({ jourIdx, repas }))
  )
  const nbAchatsActuels = espacesLibres.achatsPonctuels.length
  const recettesNeutralisees = analyse && analyse.courses.length > 0
    ? [...new Set(repasUniques.map(r => platDe(r.nom)).filter(p => p?.ingredients?.length).map(p => p.nom))]
    : []

  function fermer() {
    setOuvert(false)
    setTexte('')
    setAnalyse(null)
    setViderReste(false)
  }

  async function importer() {
    setEnCours(true)
    const aCreer = []
    for (const r of repasUniques) {
      if (!platDe(r.nom) && !aCreer.some(n => normaliserTexte(n) === normaliserTexte(r.nom))) aCreer.push(r.nom)
    }
    const crees = await ajouterPlats(aCreer)
    const index = new Map(parNom)
    for (const c of crees) index.set(normaliserTexte(c.nom), { ...c, ingredients: [] })

    // Avec une liste de courses collée, c'est elle qui fait foi : on exclut les
    // ingrédients des recettes existantes pour ne pas les compter en double.
    const exclure = analyse.courses.length > 0
    const affectations = repasUniques.map(r => {
      const plat = index.get(normaliserTexte(r.nom))
      return { jourIdx: r.jourIdx, repas: r.repas, platId: plat.id, excluded: exclure ? plat.ingredients.map(i => i.id) : [] }
    })
    if (viderReste) {
      for (const c of creneauxAVider) affectations.push({ ...c, platId: null, excluded: [] })
      await viderBloc('achatsPonctuels')
    }
    await appliquerRepas(affectations)
    await ajouterIngredientsLibres('achatsPonctuels', analyse.courses)

    setEnCours(false)
    setResultat(`${repasUniques.length} repas et ${analyse.courses.length} article${analyse.courses.length > 1 ? 's' : ''} importés${crees.length ? ` (${crees.length} nouveau${crees.length > 1 ? 'x' : ''} plat${crees.length > 1 ? 's' : ''})` : ''}.`)
    fermer()
    setTimeout(() => setResultat(''), 5000)
  }

  if (!ouvert) {
    return (
      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => { setOuvert(true); setResultat('') }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm font-semibold border border-white/70 bg-white/50 ink-2 hover:bg-white/80 hover:ink transition-colors"
        >
          <ClipboardPaste size={14} />Importer menu + courses
        </button>
        {resultat && (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-green-700">
            <Check size={13} />{resultat}
          </span>
        )}
      </div>
    )
  }

  return (
    <div className="glass sheen px-4 py-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold ink">Importer menu + courses</h2>
        <button type="button" onClick={fermer} className="ink-4 hover:ink transition-colors" title="Fermer">
          <X size={16} />
        </button>
      </div>

      {!analyse ? (
        <>
          <textarea
            autoFocus
            value={texte}
            onChange={e => setTexte(e.target.value)}
            rows={10}
            placeholder={'Mar 8\n- Midi : poêlée 450 g\n- Soir : dahl, riz thaï 150 g\n\nCOURSES\nSkyr 850 g\nŒufs x30'}
            className={`w-full ${inputBase} resize-y mono text-xs`}
          />
          <p className="text-xs ink-3">
            Un jour par ligne (« Mar 8 », « Lundi »…) suivi de « Midi : … » / « Soir : … », ou « Lundi midi : … » sur une ligne.
            Après une ligne « COURSES », une ligne = un article.
          </p>
          <button
            type="button"
            onClick={() => setAnalyse(analyserMenu(texte))}
            disabled={!texte.trim()}
            className="flex items-center gap-1.5 accent-bg rounded-xl px-4 py-2 text-sm font-semibold hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Analyser
          </button>
        </>
      ) : (
        <>
          <section>
            <h3 className="text-[11px] font-bold ink-3 uppercase tracking-widest mb-1.5">Repas ({repasUniques.length})</h3>
            {repasUniques.length === 0 ? (
              <p className="text-xs ink-3 italic">Aucun repas reconnu.</p>
            ) : (
              <ul className="text-sm divide-y divide-white/40 glass-sm">
                {repasUniques.map(r => {
                  const existant = platDe(r.nom)
                  const actuel = semaine[r.jourIdx][r.repas]
                  const remplace = actuel && actuel !== existant?.id ? nomPlat(actuel) : null
                  return (
                    <li key={`${r.jourIdx}-${r.repas}`} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="w-28 shrink-0 text-xs ink-3">{JOURS_SEMAINE[r.jourIdx]} {r.repas}</span>
                      <span className="flex-1 min-w-0 font-semibold ink truncate" title={r.description}>{r.nom}</span>
                      {remplace && <span className="text-[10px] ink-4 truncate max-w-28" title={`Remplace ${remplace}`}>remplace {remplace}</span>}
                      <span className={`text-[10px] font-bold uppercase tracking-wide shrink-0 ${existant ? 'accent-text' : 'text-amber-600'}`}>
                        {existant ? 'plat existant' : 'nouveau plat'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-[11px] font-bold ink-3 uppercase tracking-widest mb-1.5">Courses → Achats Ponctuels ({analyse.courses.length})</h3>
            {analyse.courses.length === 0 ? (
              <p className="text-xs ink-3 italic">Aucun article (ajoute une ligne « COURSES » avant ta liste).</p>
            ) : (
              <ul className="text-xs glass-sm px-3 py-2 columns-1 sm:columns-2 gap-6">
                {analyse.courses.map((c, i) => (
                  <li key={i} className="flex gap-2 py-0.5 break-inside-avoid">
                    <span className="ink-3 tabular-nums mono w-16 shrink-0 text-right">{c.quantite} {c.unite}</span>
                    <span className="ink-2">{c.nom}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {analyse.ignorees.length > 0 && (
            <section>
              <h3 className="text-[11px] font-bold ink-4 uppercase tracking-widest mb-1">Lignes ignorées ({analyse.ignorees.length})</h3>
              <ul className="text-[11px] ink-4 space-y-0.5">
                {analyse.ignorees.map((l, i) => <li key={i} className="truncate">{l}</li>)}
              </ul>
            </section>
          )}

          {recettesNeutralisees.length > 0 && (
            <p className="text-xs ink-3">
              Les ingrédients des recettes existantes ({recettesNeutralisees.join(', ')}) ne seront pas ajoutés à la liste : ta liste collée fait foi.
            </p>
          )}

          {(creneauxAVider.length > 0 || nbAchatsActuels > 0) && (
            <label className="flex items-start gap-2 text-xs ink-2 cursor-pointer">
              <input type="checkbox" checked={viderReste} onChange={e => setViderReste(e.target.checked)} className="mt-0.5" />
              <span>
                Repartir de zéro : vider aussi {creneauxAVider.length > 0 && `${creneauxAVider.length} créneau${creneauxAVider.length > 1 ? 'x' : ''} non mentionné${creneauxAVider.length > 1 ? 's' : ''}`}
                {creneauxAVider.length > 0 && nbAchatsActuels > 0 && ' et '}
                {nbAchatsActuels > 0 && `les ${nbAchatsActuels} article${nbAchatsActuels > 1 ? 's' : ''} actuels des Achats Ponctuels`}
              </span>
            </label>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={importer}
              disabled={enCours || (repasUniques.length === 0 && analyse.courses.length === 0)}
              className="flex items-center gap-1.5 accent-bg rounded-xl px-4 py-2 text-sm font-semibold hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {enCours ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              Importer
            </button>
            <button type="button" onClick={() => setAnalyse(null)} disabled={enCours} className="text-xs ink-3 hover:ink transition-colors">
              Modifier le texte
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default ImportMenu
