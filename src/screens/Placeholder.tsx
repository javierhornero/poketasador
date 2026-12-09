import TopBar from '../components/TopBar';

// Pantalla provisional para las secciones que se construyen en fases posteriores.
export default function Placeholder({ title, phase }: { title: string; phase: string }) {
  return (
    <main className="screen">
      <TopBar title={title} />
      <p className="muted center">Esta pantalla llega en {phase}.</p>
    </main>
  );
}
