import { Navigate, Route, Routes } from 'react-router';
import UpdatePrompt from './components/UpdatePrompt';
import CardScreen from './screens/CardScreen';
import Home from './screens/Home';
import Placeholder from './screens/Placeholder';
import SearchScreen from './screens/SearchScreen';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/carta" element={<Placeholder title="Modo carta" phase="la fase 3" />} />
        <Route path="/lote" element={<Placeholder title="Modo lote" phase="la fase 4" />} />
        <Route path="/buscar" element={<SearchScreen />} />
        <Route path="/ficha/:lang/:id" element={<CardScreen />} />
        <Route path="/historial" element={<Placeholder title="Historial" phase="la fase 5" />} />
        <Route path="/ajustes" element={<Placeholder title="Ajustes" phase="la fase 5" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <UpdatePrompt />
    </>
  );
}
