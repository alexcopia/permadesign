import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useApercuEvaluation, useScenario } from '../api/hooks'
import { IsoCanvas } from '../canvas/IsoCanvas'
import { useUIStore } from '../state/uiStore'
import { ElementPanel } from './ElementPanel'
import { Toolbar } from './Toolbar'

export function ScenarioPage() {
  const { scenarioId } = useParams()
  const id = Number(scenarioId)
  const { data: scenario, isLoading, error } = useScenario(id)
  const { data: evaluation } = useApercuEvaluation(id)

  const setSelection = useUIStore((s) => s.setSelection)
  const desarmerOutil = useUIStore((s) => s.desarmerOutil)
  const resetCamera = useUIStore((s) => s.resetCamera)

  useEffect(() => {
    setSelection(null)
    desarmerOutil()
    resetCamera()
  }, [id, setSelection, desarmerOutil, resetCamera])

  if (isLoading) return <p className="page-message">Chargement…</p>
  if (error || !scenario) return <p className="page-message">Scénario introuvable.</p>

  return (
    <div className="scenario-layout">
      <header className="scenario-header">
        <Link to="/">← Terrains</Link>
        <h1>{scenario.nom}</h1>
        {evaluation && (
          <span className="evaluation-badge" title="Aperçu d'évaluation (mock)">
            {evaluation.financier} € · éco {evaluation.ecologique} · autonomie{' '}
            {Math.round(evaluation.autonomie * 100)} %
          </span>
        )}
      </header>
      <div className="scenario-body">
        <Toolbar />
        <IsoCanvas scenario={scenario} />
        <ElementPanel scenario={scenario} />
      </div>
    </div>
  )
}
