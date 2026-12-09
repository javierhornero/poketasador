import { Navigate, Route, Routes } from 'react-router';
import UpdatePrompt from './components/UpdatePrompt';
import CardScreen from './screens/CardScreen';
import ConfirmScreen from './screens/ConfirmScreen';
import Home from './screens/Home';
import ListScreen from './screens/ListScreen';
import Placeholder from './screens/Placeholder';
import ResultScreen from './screens/ResultScreen';
import ScanScreen from './screens/ScanScreen';
import SearchScreen from './screens/SearchScreen';
import SettingsScreen from './screens/SettingsScreen';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/escanear" element={<ScanScreen />} />
        <Route path="/confirmar/:lang/:id" element={<ConfirmScreen />} />
        <Route path="/resultado" element={<ResultScreen />} />
        <Route path="/lista" element={<ListScreen />} />
        <Route path="/resumen" element={<Placeholder title="Resumen" phase="la fase 5" />} />
        <Route path="/buscar" element={<SearchScreen />} />
        <Route path="/ficha/:lang/:id" element={<CardScreen />} />
        <Route path="/historial" element={<Placeholder title="Historial" phase="la fase 5" />} />
        <Route path="/ajustes" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <UpdatePrompt />
    </>
  );
}
