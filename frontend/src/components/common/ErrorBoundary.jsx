import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Uncaught render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="grid min-h-[100dvh] place-items-center bg-canvas p-3">
          <div className="rise w-full max-w-md rounded-sheet bg-white p-9 text-center">
            <span className="mx-auto mb-5 grid h-12 w-12 place-items-center rounded-full bg-[#FEF3F2] text-[#B42318]">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <h1 className="font-wide text-[26px]">Something went wrong</h1>
            <p className="mb-6 mt-2 text-sm text-gray-500">
              An unexpected error occurred. Reloading the page usually fixes this.
            </p>
            {this.state.error?.message && (
              <p className="mb-6 break-all rounded-xl bg-tile p-3 text-left font-mono text-xs text-gray-500">
                {this.state.error.message}
              </p>
            )}
            <button onClick={() => window.location.reload()} className="btn btn-primary btn-lg w-full">
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
