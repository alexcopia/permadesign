import { Route, Routes } from 'react-router-dom'

import { HomePage } from './components/HomePage'
import { ScenarioPage } from './components/ScenarioPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/scenarios/:scenarioId" element={<ScenarioPage />} />
    </Routes>
  )
}
