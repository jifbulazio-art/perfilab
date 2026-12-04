import { Component, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { undo } from '../state/history';

/**
 * Si algo falla al dibujar, en vez de dejar la página en negro muestra el
 * error con salidas: deshacer el último cambio, volver a lo guardado o
 * reintentar. (Con un estado roto guardado, recargar no alcanzaba.)
 */
export default class ErrorBoundary extends Component<{ children: ReactNode; area?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('PerfiLab:', error);
  }
  reset = () => this.setState({ error: null });
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const st = useStore.getState();
    const p = st.current();
    return (
      <div style={{ padding: 24, color: '#e6e9ef', background: '#14171d', height: '100%', overflow: 'auto', fontFamily: 'system-ui, sans-serif' }}>
        <h3 style={{ marginTop: 0, color: '#ff8a8a' }}>Algo falló al mostrar {this.props.area ?? 'la aplicación'}</h3>
        <p className="small" style={{ color: '#aab2c0' }}>Tu trabajo no se perdió. Probá una de estas opciones:</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
          <button className="btn primary" onClick={() => (undo(), this.reset())}>
            Deshacer el último cambio
          </button>
          {p.saved && (
            <button className="btn" onClick={() => (st.discardChanges(), this.reset())}>
              Volver a la última versión guardada
            </button>
          )}
          <button className="btn" onClick={() => (st.select(null), st.setTool('seleccionar'), this.reset())}>
            Reintentar
          </button>
        </div>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 11, color: '#7d8696', background: '#0f1115', padding: 10, borderRadius: 4 }}>{String(e.stack ?? e.message).slice(0, 1500)}</pre>
      </div>
    );
  }
}
