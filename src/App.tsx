import { Navigate, Route, Routes } from 'react-router';
import ScrollTopButton from './components/ScrollTopButton';
import UpdatePrompt from './components/UpdatePrompt';
import CardScreen from './screens/CardScreen';
import ConfirmScreen from './screens/ConfirmScreen';
import HistoryScreen from './screens/HistoryScreen';
import Home from './screens/Home';
import LiveScreen from './screens/LiveScreen';
import ListScreen from './screens/ListScreen';
import ResultScreen from './screens/ResultScreen';
import SavedBatchScreen from './screens/SavedBatchScreen';
import ScanScreen from './screens/ScanScreen';
import SearchScreen from './screens/SearchScreen';
import SettingsScreen from './screens/SettingsScreen';
import SummaryScreen from './screens/SummaryScreen';
import CalculatorScreen from './screens/CalculatorScreen';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/en-vivo" element={<LiveScreen />} />
        <Route path="/escanear" element={<ScanScreen />} />
        <Route path="/confirmar/:lang/:id" element={<ConfirmScreen />} />
        <Route path="/resultado" element={<ResultScreen />} />
        <Route path="/lista" element={<ListScreen />} />
        <Route path="/resumen" element={<SummaryScreen />} />
        <Route path="/buscar" element={<SearchScreen />} />
        <Route path="/ficha/:lang/:id" element={<CardScreen />} />
        <Route path="/calculadora" element={<CalculatorScreen />} />
        <Route path="/historial" element={<HistoryScreen />} />
        <Route path="/historial/:id" element={<SavedBatchScreen />} />
        <Route path="/ajustes" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ScrollTopButton />
      <UpdatePrompt />
    </>
  );
}
