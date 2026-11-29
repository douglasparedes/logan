import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App.tsx';
import './styles/index.css';

const showDevGallery =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('gallery') === '1';

const PrimitivesGallery = lazy(() =>
  import('./components/dev/PrimitivesGallery.tsx').then((m) => ({
    default: m.PrimitivesGallery,
  }))
);

createRoot(document.getElementById('root')!).render(
  showDevGallery ? (
    <Suspense fallback={null}>
      <PrimitivesGallery />
    </Suspense>
  ) : (
    <App />
  )
);
