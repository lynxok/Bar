import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { LoggerService } from '../../lib/LoggerService';
import { Button } from './Button';
import { Card } from './Card';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/** Captura errores de render para evitar pantalla en blanco y permitir reintentar. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  // El proyecto no incluye @types/react; declaramos la interfaz heredada de React.Component sin emitir JS
  declare readonly props: Readonly<ErrorBoundaryProps>;
  declare setState: (state: Partial<ErrorBoundaryState>) => void;
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Error inesperado' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void LoggerService.error(`UI ErrorBoundary: ${error?.message || error}`, info.componentStack || undefined).catch(() => {});
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <Card className="w-full max-w-md p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-danger mx-auto flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">Algo falló en esta pantalla</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 break-words">{this.state.message}</p>
          </div>
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" onClick={this.handleReset}>
              <RotateCcw className="w-4 h-4" /> Reintentar
            </Button>
            <Button size="sm" onClick={() => { window.location.hash = '#/'; this.handleReset(); }}>
              Ir al inicio
            </Button>
          </div>
        </Card>
      </div>
    );
  }
}
