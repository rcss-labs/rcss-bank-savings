import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export function App() {
  return <main />;
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
