import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('Errore app:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 24, fontFamily: 'Inter, sans-serif', maxWidth: 480, margin: '15vh auto', textAlign: 'center' }}>
        <h1 style={{ fontWeight: 900, fontSize: 20 }}>Qualcosa è andato storto</h1>
        <p style={{ color: '#475569', fontSize: 14, margin: '12px 0 20px' }}>{this.state.error.message}</p>
        <button onClick={() => location.reload()} style={{ padding: '10px 18px', borderRadius: 12, background: '#0f172a', color: '#fff', fontWeight: 700 }}>Ricarica</button>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
